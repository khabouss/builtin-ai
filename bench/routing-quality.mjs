import {BuiltinAI,models} from '../dist/index.js'
import {cases} from './routing-fixtures.mjs'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {writeFile} from 'node:fs/promises'
import {performance} from 'node:perf_hooks'
const profile=process.argv[2]
const norm=s=>s.toLowerCase().trim().replace(/[.!?]$/,'').replace(/\s/g,'')
if(profile){
 const ai=new BuiltinAI({performance:profile,offline:true,cacheDir:process.env.BUILTIN_AI_TEST_CACHE})
 const records=[],start=performance.now()
 try{
  await ai.prepare()
  const cold=performance.now()
  await ai.generate('Reply with only OK.',{temperature:0,maxTokens:8})
  const coldMs=performance.now()-cold
  for(const c of cases){
   const at=performance.now();let output,error
   try{output=c.task==='generate'?await ai.generate(c.input,{maxTokens:24,temperature:0}):await ai.extract(c.input,c.schema,{maxTokens:80,temperature:0})}catch(e){error=e.message}
   const pass=c.task==='generate'?typeof output==='string'&&norm(output)===norm(c.expected):!!output&&Object.keys(c.expected).every(k=>output[k]===c.expected[k])
   records.push({...c,output,error,pass,ms:performance.now()-at})
   console.error(profile,c.task,c.split,pass,JSON.stringify(output))
  }
  console.log(JSON.stringify({profile,model:ai.model.id,weightBytes:ai.model.approximateBytes,coldMs,elapsedMs:performance.now()-start,peakRssBytes:process.resourceUsage().maxRSS*1024,records}))
 }finally{await ai.close()}
}else{
 const results=[]
 for(const p of ['fast','quality']){
  const r=spawnSync(process.execPath,['--import',fileURLToPath(new URL('../test/offline-guard.mjs',import.meta.url)),fileURLToPath(import.meta.url),p],{encoding:'utf8',env:process.env,timeout:240000,stdio:['ignore','pipe','inherit']})
  if(r.status!==0)throw Error('Benchmark child failed '+p+' '+r.error)
  results.push(JSON.parse(r.stdout.trim().split('\n').at(-1)))
 }
 const summary=results.map(r=>({model:r.model,weightBytes:r.weightBytes,peakRssBytes:r.peakRssBytes,coldMs:r.coldMs,groups:['generate','extract'].flatMap(task=>['calibration','holdout'].map(split=>{
  const rows=r.records.filter(x=>x.task===task&&x.split===split)
  return {task,split,correct:rows.filter(x=>x.pass).length,total:rows.length,meanMs:rows.reduce((a,x)=>a+x.ms,0)/rows.length}
 }))}))
 const report={node:process.version,platform:process.platform,arch:process.arch,note:'Predeclared synthetic English prompts. Separate processes for each model, one warmup; exact normalized generation strings and exact schema field values. Peak RSS is whole child process, not model-only memory; single host. Holdout not used in selection.',summary,results}
 await writeFile(new URL('./routing-quality-results.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify(summary,null,2))
}
