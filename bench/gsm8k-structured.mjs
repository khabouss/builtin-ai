import {readFile,writeFile,appendFile,mkdir} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {performance} from 'node:perf_hooks'
import {cpus,totalmem} from 'node:os'
import {BuiltinAI,ModelStore,models} from '../dist/index.js'
import {verify} from './gsm8k-core.mjs'
import {structuredCases,normalize,summarize,paired,protocol,maxTokens,schema,system} from './gsm8k-structured-core.mjs'
import {parseStructured} from '../dist/structured.js'
const cache=resolve(process.env.BUILTIN_AI_TEST_CACHE??'.integration-cache')
const original=JSON.parse(await readFile(join(cache,'gsm8k-input.json'),'utf8'))
const manifest=JSON.parse(await readFile(new URL('./gsm8k-manifest.json',import.meta.url),'utf8'))
verify(original,manifest)
const cases=structuredCases(original)
const frozen=JSON.parse(await readFile(new URL('./gsm8k-structured-manifest.json',import.meta.url),'utf8'))
const observed={protocol,system,schema,maxTokens,rows:cases.map(({index,rowHash,promptHash,expected})=>({index,rowHash,promptHash,expected}))}
if(JSON.stringify(frozen)!==JSON.stringify(observed))throw Error('Frozen exploratory manifest changed')
const output=resolve(process.env.BUILTIN_AI_GSM8K_STRUCTURED_OUTPUT??'bench/gsm8k-structured-run')
await mkdir(output,{recursive:true})
const profile=process.argv[2]
if(profile){
 if(!['fast','quality'].includes(profile))throw Error('Unknown profile')
 const log=join(output,profile+'.jsonl')
 await writeFile(log,'',{flag:'wx'})
 const ai=new BuiltinAI({performance:profile,offline:true,gpu:false,cacheDir:cache,contextSize:2048})
 const records=[]
 try{
  if(!await ai.store.cached(ai.model))throw Error('Verified model missing '+ai.model.id)
  const start=performance.now()
  await ai.prepare()
  await ai.generate('Reply with only OK.',{maxTokens:8,temperature:0})
  const warmupMs=performance.now()-start
  for(const c of cases){
   const at=performance.now()
   let response=null,error=null,metadata=null
   try{response=await ai.generate(c.prompt,{maxTokens,schema,system,temperature:0,onComplete:m=>{metadata=m}});parseStructured(response,schema)}catch(e){error=String(e.message)}
   const normalized=normalize(response)
   const row={index:c.index,promptHash:c.promptHash,expected:c.expected,normalized,response,error,metadata,pass:error===null&&normalized===c.expected,ms:performance.now()-at}
   records.push(row)
   await appendFile(log,JSON.stringify(row)+'\n')
   console.error(profile,c.index,row.pass,JSON.stringify(response),error??'')
  }
  const result={profile,model:ai.model.id,weightBytes:ai.model.approximateBytes,sha256:ai.model.sha256,warmupMs,peakRssBytes:process.resourceUsage().maxRSS*1024,elapsedMs:performance.now()-start,summary:summarize(records),records}
  await writeFile(join(output,profile+'.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'})
 }finally{await ai.close()}
}else{
 const store=new ModelStore(cache,true)
 for(const model of [models.small,models.medium])if(!await store.cached(model))throw Error('Verified model missing '+model.id+'; prefetch both models before evaluation')
 const results=[]
 for(const p of ['fast','quality']){
  const r=spawnSync(process.execPath,['--import',fileURLToPath(new URL('../test/offline-guard.mjs',import.meta.url)),fileURLToPath(import.meta.url),p],{env:process.env,timeout:600000,stdio:'inherit'})
  if(r.status!==0)throw Error('Benchmark child failed '+p+' '+(r.error??r.signal??r.status)+'; partial JSONL retained')
  results.push(JSON.parse(await readFile(join(output,p+'.json'),'utf8')))
 }
 const comparison=paired(results[0].records,results[1].records)
 const report={protocol,platform:process.platform,arch:process.arch,node:process.version,cpu:cpus()[0]?.model,logicalCpus:cpus().length,totalMem:totalmem(),contextSize:2048,temperature:0,maxTokens,system,schema,note:'Small deterministic public test sample; not a full benchmark or contamination-free. Separate processes, one warmup, SDK overhead included, whole-process peak RSS, JS offline guard. Exploratory structured-answer protocol chosen after observing free-text budget failures; same sample, not independent holdout. Native grammar and Ajv validation. No routing promotion.',results,paired:comparison}
 await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'})
 console.log(JSON.stringify({summary:results.map(r=>({model:r.model,peakRssBytes:r.peakRssBytes,...r.summary})),paired:comparison},null,2))
}
