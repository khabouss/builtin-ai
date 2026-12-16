import {mkdir,readFile,writeFile,appendFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {performance} from 'node:perf_hooks'
import {cpus,totalmem} from 'node:os'
import assert from 'node:assert/strict'
import {BuiltinAI,ModelStore,models,calculate,createCalculatorTool} from '../dist/index.js'
import {cases} from './calculator-fixtures.mjs'

const cache=resolve(process.env.BUILTIN_AI_TEST_CACHE??'.integration-cache')
const output=resolve(process.env.BUILTIN_AI_CALCULATOR_OUTPUT??'bench/calculator-run')
const mode=process.argv[2]
const profile=process.argv[3]
export const normalizeDirect=response=>{
 if(typeof response!=='string')return null
 const text=response.trim()
 if(!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:\s*\/\s*[+-]?\d+)?$/.test(text))return null
 try{return calculate(text).exact}catch{return null}
}
const summarize=records=>({total:records.length,correct:records.filter(r=>r.pass).length,invalid:records.filter(r=>r.normalized===null).length,errors:records.filter(r=>r.error!==null).length,meanMs:records.reduce((s,r)=>s+r.ms,0)/records.length,groups:Object.fromEntries(['expression','word'].map(group=>[group,{total:records.filter(r=>r.group===group).length,correct:records.filter(r=>r.group===group&&r.pass).length}]))})
await mkdir(output,{recursive:true})
for(const c of cases)assert.equal(calculate(c.expression).exact,c.expected,'Frozen reference mismatch: '+c.id)
if(mode){
 if(!['direct','tool'].includes(mode)||!['fast','quality'].includes(profile))throw Error('Unknown benchmark mode/profile')
 const ai=new BuiltinAI({performance:profile,offline:true,gpu:false,cacheDir:cache,contextSize:2048})
 const file=join(output,profile+'-'+mode+'.jsonl')
 await writeFile(file,'',{flag:'wx'})
 const records=[]
 try{
  if(!await ai.store.cached(ai.model))throw Error('Verified model missing '+ai.model.id)
  const start=performance.now()
  await ai.prepare()
  await ai.generate('Reply with only OK.',{maxTokens:8,temperature:0})
  const warmupMs=performance.now()-start
  for(const c of cases){
   let response=null,expression=null,normalized=null,error=null,metadata=null
   const at=performance.now()
   try{
    if(mode==='direct'){
     response=await ai.generate(c.prompt,{system:'Calculate the answer. Reply with only the number, as an integer, decimal or fraction. No explanation or unit.',temperature:0,maxTokens:32,onComplete:m=>{metadata=m}})
     normalized=normalizeDirect(response)
    }else{
     const tool=createCalculatorTool()
     const result=await ai.call(c.prompt,{...tool,execute:args=>{expression=args.expression;return tool.execute(args)}},{temperature:0,maxTokens:48,onComplete:m=>{metadata=m}})
     normalized=result.result.exact
    }
   }catch(e){error=String(e.message)}
   const row={id:c.id,group:c.group,expected:c.expected,response,expression,normalized,error,metadata,pass:error===null&&normalized===c.expected,ms:performance.now()-at}
   records.push(row);await appendFile(file,JSON.stringify(row)+'\n')
   console.error(profile,mode,c.id,row.pass,JSON.stringify({response,expression,normalized,error}))
  }
  const report={profile,mode,model:ai.model.id,sha256:ai.model.sha256,weightBytes:ai.model.approximateBytes,warmupMs,elapsedMs:performance.now()-start,peakRssBytes:process.resourceUsage().maxRSS*1024,summary:summarize(records),records}
  await writeFile(join(output,profile+'-'+mode+'.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'})
 }finally{await ai.close()}
}else{
 const store=new ModelStore(cache,true)
 for(const model of [models.small,models.medium])if(!await store.cached(model))throw Error('Verified model missing '+model.id)
 const results=[]
 for(const profile of ['fast','quality'])for(const mode of ['direct','tool']){
  const r=spawnSync(process.execPath,['--import',fileURLToPath(new URL('../test/offline-guard.mjs',import.meta.url)),fileURLToPath(import.meta.url),mode,profile],{env:process.env,timeout:180000,stdio:'inherit'})
  if(r.status!==0)throw Error('Child failed '+profile+' '+mode+'; partial logs preserved')
  results.push(JSON.parse(await readFile(join(output,profile+'-'+mode+'.json'),'utf8')))
 }
 const report={protocol:'calculator-synthetic-v1',node:process.version,platform:process.platform,arch:process.arch,cpu:cpus()[0]?.model,logicalCpus:cpus().length,totalMem:totalmem(),contextSize:2048,temperature:0,directMaxTokens:32,toolMaxTokens:48,note:'Synthetic frozen diagnostic, not GSM8K or a representative natural-language benchmark. Caller explicitly selects tool. Direct and tool prompts/output budgets differ; no automatic routing claim. Separate processes and JS offline guard. Correctness compares exact rational values, not explanation. RSS whole process.',cases,results}
 await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'})
 console.log(JSON.stringify(results.map(r=>({model:r.model,mode:r.mode,peakRssBytes:r.peakRssBytes,...r.summary})),null,2))
}
