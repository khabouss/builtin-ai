import test from 'node:test'
import assert from 'node:assert/strict'
import {BuiltinAI,models,rankMeasuredModels} from '../dist/index.js'
import {routingEvidence} from '../dist/routing-evidence.js'
const GB=1024**3
const fakeBackend={async generate(){return '{}'},async close(){}}
const aiWithRam=options=>{const ai=new BuiltinAI({...options,backend:fakeBackend});Object.defineProperty(ai,'routingRam',{value:8*GB});return ai}
test('ranked routing uses only calibration evidence and respects resource limits',()=>{
 for(const task of ['generate','extract']){
  const candidates=rankMeasuredModels(task,8*GB)
  assert.equal(candidates.length,2)
  const score=m=>routingEvidence.find(r=>r.modelId===m.id&&r.task===task)
  assert.ok(score(candidates[0]).correct/score(candidates[0]).total>=score(candidates[1]).correct/score(candidates[1]).total)
  assert.deepEqual(rankMeasuredModels(task,2*GB),[models.small])
  assert.deepEqual(rankMeasuredModels(task,8*GB,models.small.approximateBytes),[models.small])
  assert.deepEqual(rankMeasuredModels(task,1),[])
  const speed=rankMeasuredModels(task,8*GB,Infinity,'latency')
  assert.ok(score(speed[0]).meanMs<=score(speed[1]).meanMs)
  const memory=rankMeasuredModels(task,8*GB,Infinity,'memory')
  assert.ok(score(memory[0]).peakRssBytes<=score(memory[1]).peakRssBytes)
  assert.ok(rankMeasuredModels(task,8*GB,Infinity,'accuracy',1).every(m=>score(m).correct===score(m).total))
 }
 assert.throws(()=>rankMeasuredModels('bad',8*GB),/Unknown/)
 assert.throws(()=>rankMeasuredModels('generate',8*GB,Infinity,'speed'),/Invalid/)
})
test('legacy and explicit profile/path overrides remain intact',async()=>{
 for(const [options,reason,id] of [[{performance:'fast',routing:'measured'},'explicit-profile',models.small.id],[{performance:'quality',routing:'measured'},'explicit-profile',models.medium.id],[{modelPath:'/custom.gguf',routing:'measured'},'explicit-path','custom'],[{},'legacy-profile',null]]){
  const ai=aiWithRam(options)
  try{const plan=await ai.planGeneration('extract');assert.equal(plan.reason,reason);if(id)assert.equal(plan.modelId,id)}finally{await ai.close()}
 }
})
test('offline measured selects next verified eligible model, not a download',async()=>{
 const ai=aiWithRam({offline:true,routing:'measured'})
 const ranked=rankMeasuredModels('generate',8*GB)
 const checked=[]
 ai.store.cached=async model=>{checked.push(model.id);return model.id===ranked[1].id}
 ai.store.get=async()=>{throw Error('plan must not fetch')}
 try{
  const result=await ai.planGeneration();assert.equal(result.modelId,ranked[1].id);assert.equal(result.reason,'offline-fallback')
  assert.deepEqual(checked,ranked.map(x=>x.id))
  ai.store.cached=async()=>false;await assert.rejects(ai.planGeneration(),/offline/)
  await assert.rejects(ai.planGeneration('generate',AbortSignal.abort()),{name:'AbortError'})
 }finally{await ai.close()}
})
test('measured generation and extract dispatch selected model, route hook cannot alter internal plan',async()=>{
 const plans=[],actual=[]
 const ai=aiWithRam({routing:'measured',onRoute:plan=>{plans.push({...plan});plan.modelId='tampered';if(plan.evidence)plan.evidence.correct=999}})
 ai.store.get=async model=>{actual.push(model.id);return '/fake/model.gguf'}
 try{
  await ai.generate('hello');await ai.extract('data',{type:'object'})
  assert.deepEqual(actual,['generate','extract'].map(task=>rankMeasuredModels(task,8*GB)[0].id))
  assert.deepEqual(plans.map(p=>p.task),['generate','extract'])
  assert.ok((await ai.planGeneration()).evidence.correct<=8)
 }finally{await ai.close()}
})
test('invalid policy, goals and impossible size/quality budgets fail clearly',async()=>{
 for(const options of [{routing:'bad'},{maxModelBytes:100},{routing:'measured',performance:'fast',maxModelBytes:100},{routing:'measured',maxModelBytes:-1},{routing:'measured',minCalibrationAccuracy:2},{routing:'measured',routingGoal:'bad'},{routingGoal:'memory'}])assert.throws(()=>new BuiltinAI(options))
 const ai=aiWithRam({routing:'measured',maxModelBytes:100})
 try{await assert.rejects(ai.planGeneration(),/No measured model fits/)}finally{await ai.close()}
 await assert.rejects(ai.planGeneration(),/closed/)
})
test('close drains already accepted generation jobs with measured routing',async()=>{
 const ai=aiWithRam({routing:'measured'})
 ai.store.get=async()=>'/fake/model.gguf'
 const first=ai.generate('first'),second=ai.generate('second')
 const close=ai.close()
 assert.deepEqual(await Promise.all([first,second]),['{}','{}'])
 await close
 await assert.rejects(ai.generate('third'),/closed/)
})
test('bundled calibration exactly matches raw benchmark records, excluding holdout',async()=>{
 const {readFile}=await import('node:fs/promises')
 const report=JSON.parse(await readFile(new URL('../bench/routing-quality-results.json',import.meta.url),'utf8'))
 assert.equal(routingEvidence.length,4)
 for(const row of routingEvidence){
  const run=report.results.find(r=>r.model===row.modelId)
  const records=run.records.filter(r=>r.task===row.task&&r.split==='calibration')
  assert.equal(row.total,8);assert.equal(row.total,records.length)
  assert.equal(row.correct,records.filter(r=>r.pass).length)
  assert.equal(row.meanMs,Math.round(records.reduce((s,r)=>s+r.ms,0)/records.length*100)/100)
  assert.equal(row.peakRssBytes,run.peakRssBytes)
 }
})
test('legacy offline auto reuses a verified smaller cache without downloading; explicit profiles stay fixed',async()=>{
 for(const profile of [undefined,'auto','balanced','quality']){
  const ai=new BuiltinAI({offline:true,performance:profile,backend:fakeBackend})
  // Inject a deterministic legacy RAM selection regardless of CI host.
  Object.defineProperty(ai,'model',{value:models.medium})
  const checked=[]
  ai.store.cached=async model=>{checked.push(model.id);return model.id===models.small.id}
  ai.store.get=async model=>{if(model.id!==models.small.id)throw Error('offline medium missing');return '/fake/small.gguf'}
  try{
   const plan=await ai.planGeneration()
   if(profile===undefined||profile==='auto'){
    assert.equal(plan.modelId,models.small.id);assert.equal(plan.reason,'offline-fallback')
    assert.deepEqual(checked,[models.medium.id,models.small.id])
    assert.equal(await ai.generate('test'),'{}')
   }else{
    assert.equal(plan.modelId,models.medium.id);assert.equal(plan.reason,'explicit-profile');assert.deepEqual(checked,[])
    await assert.rejects(ai.generate('test'),/offline medium missing/)
   }
  }finally{await ai.close()}
 }
})
test('legacy offline auto retains verified medium and never falls upward from small',async()=>{
 const ai=new BuiltinAI({offline:true,backend:fakeBackend})
 try{
  Object.defineProperty(ai,'model',{value:models.medium,configurable:true})
  ai.store.cached=async model=>model.id===models.medium.id
  assert.equal((await ai.planGeneration()).modelId,models.medium.id)
  Object.defineProperty(ai,'model',{value:models.small,configurable:true})
  ai.store.cached=async()=>{throw Error('must not check medium')}
  assert.equal((await ai.planGeneration()).modelId,models.small.id)
 }finally{await ai.close()}
})
