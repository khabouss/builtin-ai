import {BuiltinAI,embeddingModels,defaultEmbeddingId,multilingualEmbeddingId} from '../dist/index.js'
import {createHash} from 'node:crypto'
import {readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const mode=process.argv[2]
assert.ok(['compact','multilingual'].includes(mode))
const root=new URL('./',import.meta.url),manifest=JSON.parse(await readFile(new URL('multilingual-manifest.json',root),'utf8'))
const ai=new BuiltinAI({offline:true,threads:2})
const embeddingId=mode==='compact'?defaultEmbeddingId:multilingualEmbeddingId
const output=[],reports=[]
try{
 await ai.embed('warm up',{model:embeddingModels[mode]})
 for(const [config,spec] of Object.entries(manifest)){
  const raw=await readFile(new URL('../.integration-cache/opus-'+config+'.json',root))
  assert.equal(createHash('sha256').update(raw).digest('hex'),spec.rawSha256)
  const source=JSON.parse(raw).rows
  const pairs=spec.rows.map(({id,sha256})=>{
   const tr=source[id].row.translation
   for(const [l,hash] of Object.entries(sha256))assert.equal(createHash('sha256').update(tr[l]).digest('hex'),hash)
   return {id:String(id),tr}
  })
  for(const queryLang of config.split('-')){
   const targetLang=config.split('-').find(l=>l!==queryLang),index=ai.createIndex({embeddingId,chunkSize:600,batchSize:8})
   await index.upsert(pairs.map(p=>({id:p.id,text:p.tr[targetLang]})))
   let singleMs=0,batchMs=0,singleCorrect=0,batchCorrect=0,top1Agree=0,top5Agree=0,maxCommonScoreDiff=0
   await index.searchBatch(pairs.slice(0,8).map(p=>p.tr[queryLang]),{limit:5})
   for(let offset=0;offset<pairs.length;offset+=8){
    const group=pairs.slice(offset,offset+8),queries=group.map(p=>p.tr[queryLang])
    let single,batch
    for(const isBatch of ((offset/8)%2?[true,false]:[false,true])){
     const start=performance.now()
     if(isBatch){batch=await index.searchBatch(queries,{limit:5});batchMs+=performance.now()-start}
     else{single=[];for(const q of queries)single.push(await index.search(q,{limit:5}));singleMs+=performance.now()-start}
    }
    for(const [i,p] of group.entries()){
     const a=single[i],b=batch[i]
     assert.equal(a.length,5);assert.equal(b.length,5)
     const map=h=>h.map(x=>({id:x.documentId,score:x.score}))
     const row={config,queryLang,targetLang,id:p.id,single:map(a),batch:map(b)}
     output.push(row)
     singleCorrect+=Number(a[0].documentId===p.id);batchCorrect+=Number(b[0].documentId===p.id)
     top1Agree+=Number(a[0].documentId===b[0].documentId)
     top5Agree+=Number(a.every((x,j)=>x.documentId===b[j].documentId))
     for(const x of a){const other=b.find(y=>y.documentId===x.documentId);if(other)maxCommonScoreDiff=Math.max(maxCommonScoreDiff,Math.abs(x.score-other.score))}
    }
   }
   const report={config,queryLang,targetLang,count:pairs.length,singleCorrect,batchCorrect,top1Agree,top5Agree,maxCommonScoreDiff,singleMs,batchMs}
   reports.push(report);console.log(report)
  }
 }
 await writeFile(new URL('search-batch-real-'+mode+'.jsonl',root),output.map(r=>JSON.stringify(r)).join('\n')+'\n',{flag:'wx'})
 await writeFile(new URL('search-batch-real-'+mode+'.json',root),JSON.stringify({mode,embeddingId,node:process.version,arch:process.arch,platform:process.platform,threads:2,batchSize:8,reports},null,2)+'\n',{flag:'wx'})
}finally{await ai.close()}
