// Isolates exact-vector search/persistence from actual embedding-model inference.
import {SemanticIndex} from '../dist/index.js'
import {createHash} from 'node:crypto'
import {mkdtemp,stat,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const dimension=384
const vector=text=>{
 let seed=createHash('sha256').update(text).digest().readUInt32LE(0)||1
 return Array.from({length:dimension},()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/2**31-1})
}
const embed=async texts=>texts.map(vector)
const tmp=await mkdtemp(join(tmpdir(),'local-ai-scale-'));const results=[]
try{
 for(const count of [100,1000,5000]){
  const idx=new SemanticIndex(embed,{embeddingId:'synthetic-xorshift-384-v1',batchSize:64})
  const docs=Array.from({length:count},(_,i)=>({id:'doc-'+i,text:'Synthetic chunk belonging to document '+i}))
  const t0=performance.now();await idx.upsert(docs);const indexMs=performance.now()-t0
  const path=join(tmp,'index.json'),t1=performance.now();await idx.save(path);const saveMs=performance.now()-t1
  const bytes=(await stat(path)).size,t2=performance.now();const restored=await SemanticIndex.load(path,embed,{embeddingId:idx.embeddingId});const loadMs=performance.now()-t2
  const times=[];let exact=0
  for(let i=0;i<20;i++){
   const doc=docs[(i*541)%count],t=performance.now(),hit=(await restored.search(doc.text,{limit:1}))[0]
   times.push(performance.now()-t);if(hit.documentId===doc.id)exact++
  }
  assert.equal(exact,20)
  times.sort((a,b)=>a-b)
  const result={chunks:count,dimension,indexMs,saveMs,loadMs,bytes,p50Ms:times[Math.floor(times.length/2)],p95Ms:times[Math.ceil(times.length*.95)-1],selfMatches:exact}
  results.push(result);console.log(result)
 }
 await writeFile(new URL('retrieval-scale-results.json',import.meta.url),JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,note:'Synthetic vectors isolate exact search and JSON storage. Self-match is correctness, not semantic relevance. No model inference or ANN backend.',results},null,2)+'\n')
}finally{await rm(tmp,{recursive:true,force:true})}
