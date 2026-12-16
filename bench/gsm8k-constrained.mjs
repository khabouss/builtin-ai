import {mkdir,readFile,writeFile,appendFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {performance} from 'node:perf_hooks'
import {cpus,totalmem} from 'node:os'
import assert from 'node:assert/strict'
import {BuiltinAI,ModelStore,models,createCalculatorTool} from '../dist/index.js'
import {prepare,manifest,numeric,summarize,paired,settings,toolDescription,toolSchema} from './gsm8k-constrained-core.mjs'
const cache=resolve(process.env.BUILTIN_AI_TEST_CACHE??'.integration-cache')
const output=resolve(process.env.BUILTIN_AI_GSM8K_CONSTRAINED_OUTPUT??'bench/gsm8k-constrained-run')
const cases=prepare(await readFile(join(cache,'gsm8k-source.jsonl')))
const frozen=JSON.parse(await readFile(new URL('./gsm8k-constrained-manifest.json',import.meta.url),'utf8'))
assert.deepEqual(manifest(cases),frozen)
const [mode,profile]=process.argv.slice(2)
const tool=createCalculatorTool({constrained:mode==='constrained'})
assert.equal(tool.description,toolDescription);assert.deepEqual(tool.schema,toolSchema)
await mkdir(output,{recursive:true})
if(mode){
 if(!['legacy','constrained'].includes(mode)||!['fast','quality'].includes(profile))throw Error('Unknown mode/profile')
 const ai=new BuiltinAI({performance:profile,offline:true,gpu:false,cacheDir:cache,contextSize:settings.contextSize})
 const file=join(output,profile+'-'+mode+'.jsonl'),records=[]
 await writeFile(file,'',{flag:'wx'})
 try{
  if(!await ai.store.cached(ai.model))throw Error('Verified model missing '+ai.model.id)
  const start=performance.now()
  await ai.prepare();await ai.generate('Reply with only OK.',{maxTokens:8,temperature:0})
  const warmupMs=performance.now()-start
  for(const c of cases){
   let response=null,expression=null,result=null,normalized=null,error=null,metadata=null
   const at=performance.now()
   try{
    const onComplete=m=>{metadata=m}
    const call=await ai.call(c.prompt,{...tool,execute:args=>{expression=args.expression;return tool.execute(args)}},{temperature:settings.temperature,maxTokens:settings.toolMaxTokens,onComplete})
    result=call.result;normalized=numeric(result.exact)
   }catch(e){error=String(e.message)}
   const row={index:c.index,expected:c.expected,response,expression,result,normalized,error,metadata,pass:error===null&&normalized===c.expected,ms:performance.now()-at}
   records.push(row);await appendFile(file,JSON.stringify(row)+'\n')
   console.error(profile,mode,c.index,row.pass,JSON.stringify({response,expression,normalized,error}))
  }
  const report={profile,mode,model:ai.model.id,sha256:ai.model.sha256,weightBytes:ai.model.approximateBytes,warmupMs,elapsedMs:performance.now()-start,peakRssBytes:process.resourceUsage().maxRSS*1024,summary:summarize(records,frozen.rows),records}
  await writeFile(join(output,profile+'-'+mode+'.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'})
 }finally{await ai.close()}
}else{
 const store=new ModelStore(cache,true)
 for(const model of [models.small,models.medium])if(!await store.cached(model))throw Error('Verified model missing '+model.id)
 const results=[]
 for(const profile of ['fast','quality'])for(const mode of ['legacy','constrained']){
  const r=spawnSync(process.execPath,['--import',fileURLToPath(new URL('../test/offline-guard.mjs',import.meta.url)),fileURLToPath(import.meta.url),mode,profile],{env:process.env,timeout:240000,stdio:'inherit'})
  if(r.status!==0)throw Error('Child failed '+profile+' '+mode+'; partial logs preserved: '+String(r.error??r.signal??r.status))
  results.push(JSON.parse(await readFile(join(output,profile+'-'+mode+'.json'),'utf8')))
 }
 const pair=(a,b)=>{const x=paired(a,b,frozen.rows);return {bothCorrect:x.bothCorrect,legacyOnly:x.directOnly,constrainedOnly:x.toolOnly,neither:x.neither}}
 const report={manifest:frozen,node:process.version,platform:process.platform,arch:process.arch,cpu:cpus()[0]?.model,logicalCpus:cpus().length,totalMem:totalmem(),note:'Independent disjoint public-test sample; explicit caller-selected tool, identical prompts, schema and output budget; native grammar is the experimental difference, JS offline guard, not automatic routing or a full GSM8K score.',results,paired:{fast:pair(results[0].records,results[1].records),quality:pair(results[2].records,results[3].records)}}
 await writeFile(join(output,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'})
 console.log(JSON.stringify({results:results.map(r=>({model:r.model,mode:r.mode,peakRssBytes:r.peakRssBytes,...r.summary})),paired:report.paired},null,2))
}
