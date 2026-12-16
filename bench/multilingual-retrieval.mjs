import {BuiltinAI,embeddingModels,defaultEmbeddingId,multilingualEmbeddingId,manifests} from '../dist/index.js'
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {performance} from 'node:perf_hooks'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const root=new URL('./',import.meta.url)
const manifest=JSON.parse(await readFile(new URL('multilingual-manifest.json',root),'utf8'))
const mode=process.argv[2]
assert.ok(['compact','multilingual'].includes(mode))
const model=embeddingModels[mode],embeddingId=mode==='compact'?defaultEmbeddingId:multilingualEmbeddingId
const ai=new BuiltinAI({offline:true,threads:2})
const tmp=await mkdtemp(join(tmpdir(),'local-ai-multilingual-'))
const results=[],runs=[]
let sampledRss=0
try{
 const start=performance.now()
 const warm=await ai.embed('warm up',{model})
 const warmupMs=performance.now()-start
 assert.equal(warm.length,384)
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
   const targetLang=config.split('-').find(l=>l!==queryLang)
   const index=ai.createIndex({embeddingId,chunkSize:600,batchSize:8})
   const t=performance.now()
   await index.upsert(pairs.map(p=>({id:p.id,text:p.tr[targetLang]})))
   const buildMs=performance.now()-t
   assert.equal(index.stats.chunks,pairs.length)
   assert.equal(index.stats.dimension,384)
   const path=join(tmp,'index.json')
   await index.save(path)
   const loaded=await ai.openIndex(path,{embeddingId,chunkSize:600,batchSize:8})
   assert.deepEqual(loaded.stats,index.stats)
   await assert.rejects(ai.openIndex(path,{embeddingId:mode==='compact'?multilingualEmbeddingId:defaultEmbeddingId}),/identity mismatch/)
   const rows=[]
   for(const p of pairs){
    const now=performance.now()
    const hits=await loaded.search(p.tr[queryLang],{limit:pairs.length})
    const elapsed=performance.now()-now
    assert.equal(hits.length,pairs.length)
    const row={config,queryLang,targetLang,id:p.id,ranking:hits.map(x=>x.documentId),ms:elapsed}
    rows.push(row);results.push(row)
    sampledRss=Math.max(sampledRss,process.memoryUsage().rss)
   }
   const ranks=rows.map(r=>r.ranking.indexOf(r.id)+1)
   assert.ok(ranks.every(r=>r>0))
   const report={config,queryLang,targetLang,count:rows.length,buildMs,meanQueryMs:rows.reduce((sum,r)=>sum+r.ms,0)/rows.length,recall1:ranks.filter(r=>r===1).length,recall5:ranks.filter(r=>r<=5).length,mrr:ranks.reduce((sum,r)=>sum+1/r,0)/rows.length}
   runs.push(report);console.log(report)
  }
 }
 const report={mode,model,embeddingId,revision:manifests[model].revision,assetBytes:manifests[model].assets.reduce((s,a)=>s+a.bytes,0),warmupMs,sampledRss,node:process.version,platform:process.platform,arch:process.arch,threads:2,runs}
 await writeFile(new URL('multilingual-'+mode+'.jsonl',root),results.map(r=>JSON.stringify(r)).join('\n')+'\n',{flag:'wx'})
 await writeFile(new URL('multilingual-'+mode+'.json',root),JSON.stringify(report,null,2)+'\n',{flag:'wx'})
}finally{await ai.close();await rm(tmp,{recursive:true,force:true})}
