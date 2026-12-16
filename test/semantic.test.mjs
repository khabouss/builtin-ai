import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile,rm,readdir,truncate} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {SemanticIndex,chunkDocument,BuiltinAI,defaultEmbeddingId} from '../dist/index.js'
const doc=(id,text,title)=>({id,text,title})
const embed=async texts=>texts.map(text=>/dog|canine/i.test(text)?[1,0,0]:/cat|feline/i.test(text)?[0,1,0]:[0,0,1])
const make=(fn=embed,opts={})=>new SemanticIndex(fn,{embeddingId:'test:1',...opts})
async function fixture(t){const p=await mkdtemp(join(tmpdir(),'builtin-ai-index-'));t.after(()=>rm(p,{recursive:true,force:true}));return p}
test('chunk offsets preserve source and do not split Unicode surrogate pairs',()=>{
 const d=doc('one',('word 😀 another thing ').repeat(15))
 const chunks=chunkDocument(d,39,8)
 assert.ok(chunks.length>1)
 for(const c of chunks){assert.equal(c.text,d.text.slice(c.start,c.end));assert.ok(c.text.length<=39);assert.ok(!/^[\udc00-\udfff]|[\ud800-\udbff]$/.test(c.text))}
 assert.equal(chunks[0].start,0);assert.equal(chunks.at(-1).end,d.text.length)
 for(let i=1;i<chunks.length;i++)assert.ok(chunks[i].start<=chunks[i-1].end&&chunks[i].start>chunks[i-1].start)
})
test('cosine retrieval, deterministic ties, thresholds, source titles and offsets',async()=>{
 const index=make()
 await index.upsert([doc('b','dog outside','title B'),doc('a','dog inside','title A'),doc('cat','cat sleeps')])
 const hits=await index.search('canine',{limit:2,minScore:.9})
 assert.deepEqual(hits.map(h=>h.documentId),['a','b'])
 assert.equal(hits[0].title,'title A');assert.equal(hits[0].start,0);assert.equal(hits[0].end,10);assert.equal(hits[0].score,1)
 assert.deepEqual((await index.search('feline',{limit:1})).map(x=>x.documentId),['cat'])
 assert.deepEqual(index.stats,{documents:3,chunks:3,dimension:3,embeddingId:'test:1'})
 await assert.rejects(index.search('dog',{limit:0}),/limit/)
 await assert.rejects(index.search('dog',{minScore:2}),/minScore/)
})
test('update replaces all old chunks, delete by document, empty index needs no embedder',async()=>{
 const index=make()
 await index.upsert([doc('a','dog'),doc('b','cat')])
 await index.upsert([doc('a','garden')])
 assert.deepEqual(await index.search('dog',{minScore:.9}),[])
 assert.equal((await index.search('garden',{limit:1}))[0].documentId,'a')
 assert.equal(await index.remove(['b','missing','b']),1);assert.equal(await index.remove(['a']),1)
 assert.equal(index.stats.dimension,null);assert.deepEqual(await index.search('cat'),[])
})
test('persistence round trip, mismatched embedding identity and chunk config rejected',async t=>{
 const path=join(await fixture(t),'index.json'),index=make(embed,{chunkSize:100,overlap:20})
 await index.upsert([doc('a','dog','dog title'),doc('b','cat')])
 const before=await index.search('cat');await index.save(path)
 const restored=await SemanticIndex.load(path,embed,{embeddingId:'test:1'})
 assert.deepEqual(restored.stats,index.stats);assert.deepEqual(await restored.search('cat'),before)
 assert.equal(restored.chunkSize,100);assert.equal(restored.overlap,20)
 await assert.rejects(SemanticIndex.load(path,embed,{embeddingId:'other'}),/identity mismatch/)
 await assert.rejects(SemanticIndex.load(path,embed,{embeddingId:'test:1',chunkSize:200}),/settings mismatch/)
 assert.deepEqual(await readdir(join(path,'..')),['index.json'])
})
test('corrupt index rejects malformed dimensions, offsets, duplicate entries, unsupported version',async t=>{
 const path=join(await fixture(t),'index.json'),index=make()
 await index.upsert([doc('a','dog')]);await index.save(path);const json=JSON.parse(await readFile(path,'utf8'))
 for(const mutate of [
  x=>x.version=2,x=>x.dimension=9999,x=>x.entries[0].vector=Buffer.alloc(12).toString('base64'),x=>x.entries[0].vector='not base64',x=>x.vectorEncoding='unknown',x=>x.entries[0].end=999,x=>x.entries.push(x.entries[0]),x=>delete x.chunkSize,x=>x.entries[0].index=3,
 ]){
  const damaged=structuredClone(json);mutate(damaged);await writeFile(path,JSON.stringify(damaged))
  await assert.rejects(SemanticIndex.load(path,embed,{embeddingId:'test:1'}))
 }
})
test('invalid or failed embeddings cannot mutate existing index',async()=>{
 let fail=false
 const index=make(async texts=>fail?texts.map(()=>[0,0,0]):embed(texts))
 await index.upsert([doc('a','dog')]);const before=index.stats;fail=true
 await assert.rejects(index.upsert([doc('a','cat')]),/norm/)
 assert.deepEqual(index.stats,before);fail=false
 assert.equal((await index.search('dog',{limit:1}))[0].text,'dog')
 await assert.rejects(index.upsert([doc('a','dog'),doc('a','cat')]),/Duplicate/)
 await assert.rejects(index.upsert([doc('a','   ')]),/document text/)
})
test('upsert commits atomically across batches and queued mutation order; abort discards changes',async()=>{
 let unblock,started
 const gate=new Promise(r=>unblock=r),ready=new Promise(r=>started=r)
 let pause=false
 const index=make(async texts=>{if(pause){started();await gate}return embed(texts)},{batchSize:1})
 await index.upsert([doc('a','dog')]);pause=true
 const control=new AbortController(),pending=index.upsert([doc('a','cat'),doc('b','garden')],control.signal)
 await ready;assert.equal(index.stats.documents,1)
 const removal=index.remove(['a']);control.abort(new Error('cancelled'))
 unblock();await assert.rejects(pending,/cancelled/);assert.equal(await removal,1);assert.equal(index.stats.documents,0)
 pause=false;await index.upsert([doc('c','cat')]);assert.equal(index.stats.documents,1)
})
test('capacity checks and pathological overlap fail before model calls',async()=>{
 let calls=0
 const index=make(async texts=>{calls++;return embed(texts)},{maxChunks:1})
 await assert.rejects(index.upsert([doc('a','dog'),doc('b','cat')]),/capacity/);assert.equal(calls,0)
 assert.throws(()=>chunkDocument(doc('a','a'.repeat(100000)),4000,3999),/capacity/)
 assert.throws(()=>make(embed,{chunkSize:20}),/chunkSize/)
})
test('SDK built-in identity and explicit custom task embedding identity',async()=>{
 const builtin=new BuiltinAI();assert.equal(builtin.createIndex().embeddingId,defaultEmbeddingId);await builtin.close()
 const custom=new BuiltinAI({taskBackend:{async run(task,input){assert.equal(task,'embed');return {tolist:()=>[[1,0]]}},async close(){}}})
 try{assert.throws(()=>custom.createIndex(),/explicit embeddingId/);const idx=custom.createIndex({embeddingId:'custom:1'});await idx.upsert([doc('id','text')]);assert.equal(idx.stats.dimension,2)}finally{await custom.close()}
})

test('atomic replacement can persist a second committed snapshot and an empty snapshot',async t=>{
 const path=join(await fixture(t),'index.json'),idx=make()
 await idx.upsert([doc('a','dog')]);await idx.save(path)
 await idx.upsert([doc('a','cat')]);await idx.save(path)
 let restored=await SemanticIndex.load(path,embed,{embeddingId:'test:1'})
 assert.equal((await restored.search('cat',{limit:1}))[0].text,'cat')
 await restored.remove(['a']);await restored.save(path)
 restored=await SemanticIndex.load(path,embed,{embeddingId:'test:1'})
 assert.equal(restored.stats.dimension,null);assert.deepEqual(await restored.search('cat'),[])
 assert.deepEqual(await readdir(join(path,'..')),['index.json'])
})
test('oversize snapshot is rejected before parse or embedding',async t=>{
 const path=join(await fixture(t),'index.json')
 await writeFile(path,'{}');await truncate(path,128*1024*1024+1)
 await assert.rejects(SemanticIndex.load(path,async()=>{throw Error('MUST NOT EMBED')},{embeddingId:'test:1'}),/size limit/)
})
test('search rejects mismatched embedding dimension and cancellation',async()=>{
 let dimension=2
 const idx=make(async texts=>texts.map(()=>Array(dimension).fill(1)))
 await idx.upsert([doc('a','text')]);dimension=3
 await assert.rejects(idx.search('query'),/dimensions/)
 const c=new AbortController();c.abort(new Error('stop search'))
 await assert.rejects(idx.search('query',{signal:c.signal}),/stop search/)
})

test('multilingual index identity is pinned, distinct and rejects mismatched stores before inference',async t=>{
 const {BuiltinAI,embeddingModels,defaultEmbeddingId,multilingualEmbeddingId,manifests,OnnxBackend}=await import('../dist/index.js')
 const {BuiltinAI:TasksAI,embeddingModels:taskModels,multilingualEmbeddingId:taskId}=await import('../dist/task-profile.js')
 const {mkdtemp,rm}=await import('node:fs/promises')
 const {tmpdir}=await import('node:os')
 const {join}=await import('node:path')
 const dir=await mkdtemp(join(tmpdir(),'builtin-ai-multi-'));t.after(()=>rm(dir,{recursive:true,force:true}))
 const ai=new BuiltinAI({offline:true,cacheDir:dir})
 const tasks=new TasksAI({offline:true,cacheDir:dir})
 try{
  assert.equal(taskId,multilingualEmbeddingId);assert.equal(taskModels,embeddingModels)
  assert.notEqual(defaultEmbeddingId,multilingualEmbeddingId)
  assert.ok(multilingualEmbeddingId.includes(manifests[embeddingModels.multilingual].revision))
  assert.equal(ai.createIndex().embeddingId,defaultEmbeddingId)
  const index=tasks.createIndex({embeddingId:multilingualEmbeddingId})
  const path=join(dir,'index.json');await index.save(path)
  await assert.rejects(ai.openIndex(path),/identity mismatch/)
  assert.equal((await ai.openIndex(path,{embeddingId:multilingualEmbeddingId})).embeddingId,multilingualEmbeddingId)
  assert.throws(()=>ai.createIndex({embeddingId:'bogus'}),/pinned embedding identity/)
  await assert.rejects(index.upsert([{id:'doc',text:'bonjour'}]),/paraphrase-multilingual.*not cached.*offline mode/)
  const backend=new OnnxBackend(dir,true)
  await assert.rejects(backend.prepare('classify',{model:embeddingModels.multilingual}),/only supported for embed/)
  await assert.rejects(backend.prepare('embed',{model:embeddingModels.multilingual,dtype:'fp32'}),/allowUnverifiedModel/)
 }finally{await ai.close();await tasks.close()}
})

test('batch search exact top-k agrees with independent exhaustive score ordering',async()=>{
 const rows=Array.from({length:140},(_,i)=>({id:'d'+String(139-i).padStart(3,'0'),text:'vector '+i}))
 const vector=text=>{const i=Number(text.split(' ').at(-1));return [i%7-3,i%5-2,1]}
 const index=make(async texts=>texts.map(vector))
 await index.upsert(rows)
 const queries=['query 0','query 5','query 7','query 23']
 function normalized(x){const n=Math.hypot(...x);return Float32Array.from(x,v=>v/n)}
 for(const limit of [1,2,5,37,100])for(const minScore of [-1,0,.5,1]){
  const result=await index.searchBatch(queries,{limit,minScore})
  for(const [i,query] of queries.entries()){
   const q=normalized(vector(query))
   const expected=rows.map(d=>{const x=normalized(vector(d.text));const score=Math.max(-1,Math.min(1,x.reduce((s,n,k)=>s+n*q[k],0)));return {documentId:d.id,score}}).filter(x=>x.score>=minScore).sort((a,b)=>b.score-a.score||(a.documentId<b.documentId?-1:1)).slice(0,limit)
   assert.deepEqual(result[i].map(({documentId,score})=>({documentId,score})),expected)
   assert.deepEqual(await index.search(query,{limit,minScore}),result[i])
  }
 }
})

test('batch search snapshots queries, options and committed index before asynchronous embedding',async()=>{
 let resume,started,hold=false
 const gate=new Promise(r=>resume=r),ready=new Promise(r=>started=r)
 const calls=[]
 const index=make(async texts=>{calls.push([...texts]);if(hold){hold=false;started();await gate}return embed(texts)})
 await index.upsert([doc('b','dog'),doc('a','cat')]);hold=true
 const queries=['dog','cat'],opts={limit:1,minScore:.9}
 const pending=index.searchBatch(queries,opts);await ready
 queries[0]='garden';opts.limit=100;opts.minScore=-1
 await index.remove(['b','a']);await index.upsert([doc('c','garden')])
 resume()
 const results=await pending
 assert.deepEqual(results.map(r=>r.map(x=>x.documentId)),[['b'],['a']])
 assert.deepEqual(calls[1],['dog','cat'])
 assert.deepEqual(await index.searchBatch(['dog','garden'],{minScore:.9}),[[],[{documentId:'c',title:undefined,text:'garden',index:0,start:0,end:6,score:1}]])
})

test('batch validation, cancellation and invalid embeddings fail closed',async()=>{
 let calls=0,mode='normal'
 const c=new AbortController()
 const index=make(async texts=>{calls++;if(mode==='abort')c.abort(Error('cancel batch'));return mode==='count'?[]:mode==='sparse'?texts.map(()=>Array(3)):mode==='dimension'?texts.map(()=>[1,0]):embed(texts)})
 for(const bad of [null,[],Array(17).fill('dog'),['dog',''],Array(2),['x'.repeat(4001)]])await assert.rejects(index.searchBatch(bad),/quer/i)
 assert.deepEqual(await index.searchBatch(['dog','cat']),[[],[]]);assert.equal(calls,0)
 await index.upsert([doc('a','dog')])
 const before=calls
 await assert.rejects(index.searchBatch(['dog'],{limit:101}),/limit/)
 await assert.rejects(index.searchBatch(['dog'],{minScore:NaN}),/minScore/)
 assert.equal(calls,before)
 for(const bad of ['count','sparse','dimension']){mode=bad;await assert.rejects(index.searchBatch(['dog','cat']),/Embedding|embedding/)}
 mode='abort';await assert.rejects(index.searchBatch(['dog','cat'],{signal:c.signal}),/cancel batch/)
 await assert.rejects(index.searchBatch(['dog'],{signal:c.signal}),/cancel batch/)
})

test('heap tie-breaking preserves chunk ordinal within a shared document ID',async()=>{
 const index=make(async texts=>texts.map(()=>[1,0]),{chunkSize:32,overlap:0})
 const long='x'.repeat(96)
 await index.upsert([doc('z',long),doc('a',long)])
 const [hits]=await index.searchBatch(['query'],{limit:4,minScore:1})
 assert.deepEqual(hits.map(h=>[h.documentId,h.index,h.start,h.end]),[['a',0,0,32],['a',1,32,64],['a',2,64,96],['z',0,0,32]])
})
