// Explicit online public dataset preparation, never sends user data.
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {protocol,totalRows,source,sourceHash,digest,indices,prepare,verify} from './gsm8k-core.mjs'
const cache=resolve(process.env.BUILTIN_AI_TEST_CACHE??'.integration-cache')
const manifestPath=new URL('./gsm8k-manifest.json',import.meta.url)
const old=await readFile(manifestPath,'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return null;throw e})
const r=await fetch(source,{signal:AbortSignal.timeout(30000)})
if(!r.ok)throw Error('Dataset HTTP '+r.status)
const raw=Buffer.from(await r.arrayBuffer())
if(digest(raw)!==sourceHash)throw Error('Pinned dataset hash mismatch')
const all=raw.toString('utf8').trim().split('\n').map(JSON.parse)
if(all.length!==totalRows)throw Error('Unexpected row count')
const cases=indices().map(index=>prepare(index,all[index]))
const manifest={protocol,source,sourceHash,totalRows,rows:verify(cases,old)}
await mkdir(cache,{recursive:true})
await writeFile(join(cache,'gsm8k-input.json'),JSON.stringify(cases,null,2)+'\n')
if(!old)await writeFile(manifestPath,JSON.stringify(manifest,null,2)+'\n',{flag:'wx'})
console.log('Verified pinned dataset and frozen sample of '+cases.length)
