import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import assert from 'node:assert/strict'
import {source,prepare,manifest} from './gsm8k-constrained-core.mjs'
const cache=resolve(process.env.BUILTIN_AI_TEST_CACHE??'.integration-cache')
const input=join(cache,'gsm8k-source.jsonl')
let raw=await readFile(input).catch(e=>{if(e.code==='ENOENT')return null;throw e})
if(!raw){
 const r=await fetch(source,{signal:AbortSignal.timeout(30000)})
 if(!r.ok)throw Error('Dataset HTTP '+r.status)
 raw=Buffer.from(await r.arrayBuffer())
}
const cases=prepare(raw),frozen=manifest(cases)
const path=new URL('./gsm8k-constrained-manifest.json',import.meta.url)
const old=await readFile(path,'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return null;throw e})
if(old)assert.deepEqual(frozen,old)
else await writeFile(path,JSON.stringify(frozen,null,2)+'\n',{flag:'wx'})
await mkdir(cache,{recursive:true})
await writeFile(input,raw)
console.log('Pinned source and disjoint frozen sample verified:',cases.map(c=>c.index).join(', '))
