// Offline derivation of the exploratory prompt/hash manifest from frozen cases.
import {readFile,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {verify} from './gsm8k-core.mjs'
import {structuredCases,protocol,system,schema,maxTokens} from './gsm8k-structured-core.mjs'
const cache=resolve(process.env.BUILTIN_AI_TEST_CACHE??'.integration-cache')
const cases=JSON.parse(await readFile(join(cache,'gsm8k-input.json'),'utf8'))
const original=JSON.parse(await readFile(new URL('./gsm8k-manifest.json',import.meta.url),'utf8'))
verify(cases,original)
const manifest={protocol,system,schema,maxTokens,rows:structuredCases(cases).map(({index,rowHash,promptHash,expected})=>({index,rowHash,promptHash,expected}))}
const url=new URL('./gsm8k-structured-manifest.json',import.meta.url)
const prior=await readFile(url,'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return null;throw e})
if(prior&&JSON.stringify(prior)!==JSON.stringify(manifest))throw Error('Frozen exploratory manifest changed')
if(!prior)await writeFile(url,JSON.stringify(manifest,null,2)+'\n',{flag:'wx'})
console.log('Verified frozen exploratory prompt manifest of '+manifest.rows.length)
