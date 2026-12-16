// Synthetic exact-vector timing versus a separately compiled v0.25.0 reference.
// Pass path to the reference dist/semantic.js from local-ai-v0.25.0.zip.
import {SemanticIndex as Current} from '../dist/semantic.js'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const {SemanticIndex:Previous}=await import(pathToFileURL(resolve(process.argv[2])).href)
const dimension=384
function vector(text){
 let n=createHash('sha256').update(text).digest().readUInt32LE(0)||1
 return Array.from({length:dimension},()=>{n^=n<<13;n^=n>>>17;n^=n<<5;return (n>>>0)/2**31-1})
}
const vectors=new Map(),embed=async texts=>texts.map(text=>vectors.get(text))
const query=Array.from({length:60},(_,i)=>'query '+i)
for(const q of query)vectors.set(q,vector(q))
const results=[]
for(const count of [100,1000,5000,10000]){
 const docs=Array.from({length:count},(_,i)=>({id:'doc-'+i,text:'Synthetic document '+i}))
 for(const d of docs)vectors.set(d.text,vector(d.text))
 const options={embeddingId:'synthetic-xorshift-384',batchSize:64}
 const old=new Previous(embed,options),next=new Current(embed,options)
 await old.upsert(docs);await next.upsert(docs)
 for(const limit of [1,5,100]){
  // Alternate order within pairs and use same inputs. Warm-up is unmeasured.
  for(const q of query.slice(0,10)){await old.search(q,{limit});await next.search(q,{limit})}
  const oldMs=[],newMs=[]
  for(const [i,q] of query.entries()){
   let a,b
   for(const isNew of (i%2?[true,false]:[false,true])){
    const start=performance.now()
    const hits=await (isNew?next:old).search(q,{limit})
    const elapsed=performance.now()-start
    if(isNew){newMs.push(elapsed);b=hits}else{oldMs.push(elapsed);a=hits}
   }
   assert.deepEqual(b,a)
  }
  const mean=xs=>xs.reduce((s,x)=>s+x,0)/xs.length
  const median=xs=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)]
  const result={count,dimension,limit,queries:query.length,exactParity:query.length,oldMs,newMs,oldMeanMs:mean(oldMs),newMeanMs:mean(newMs),oldMedianMs:median(oldMs),newMedianMs:median(newMs)}
  results.push(result);console.log(Object.fromEntries(Object.entries(result).filter(([k])=>!['oldMs','newMs'].includes(k))))
 }
 for(const d of docs)vectors.delete(d.text)
}
await writeFile(new URL('search-heap-results.json',import.meta.url),JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,reference:'v0.25.0',results},null,2)+'\n',{flag:'wx'})
