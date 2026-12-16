import {test} from 'node:test'
import assert from 'node:assert/strict'
import {BuiltinAI} from '../dist/index.js'
test('classification templates are opt-in, validated and preserve explicit model selection',async()=>{
 const calls=[]
 const ai=new BuiltinAI({offline:true,taskBackend:{async run(...args){calls.push(args);return {labels:['a','b'],scores:[.8,.2]}},async close(){}}})
 try{
  await ai.classify('text',['a','b'])
  assert.deepEqual(calls[0][2],{labels:['a','b']})
  const options={model:'caller-model',hypothesisTemplate:'This article concerns {}.'}
  await ai.classify('text',['a','b'],options)
  assert.deepEqual(calls[1][2],{labels:['a','b'],hypothesis_template:options.hypothesisTemplate})
  assert.equal(calls[1][3].model,'caller-model')
  for(const bad of ['','no placeholder','{}','{} {}','x'.repeat(511)+'{}',null,4])await assert.rejects(ai.classify('text',['a','b'],{hypothesisTemplate:bad}),/hypothesisTemplate/)
  assert.equal(calls.length,2)
 }finally{await ai.close()}
})

test('curated classification alternatives keep compact default and explicit larger override',async t=>{
 const {classificationModels,routes,manifests,OnnxBackend}=await import('../dist/index.js')
 const profile=await import('../dist/task-profile.js')
 const {mkdtemp,rm}=await import('node:fs/promises')
 const {tmpdir}=await import('node:os')
 const {join}=await import('node:path')
 assert.equal(classificationModels.compact,routes.classify.model)
 assert.equal(classificationModels.larger,'Xenova/nli-deberta-v3-small')
 assert.equal(profile.classificationModels,classificationModels)
 assert.ok(Object.isFrozen(classificationModels))
 for(const model of Object.values(classificationModels)){
  const m=manifests[model];assert.match(m.revision,/^[0-9a-f]{40}$/)
  assert.equal(m.assets.find(a=>a.path==='onnx/model_quantized.onnx').algorithm,'sha256')
 }
 const dir=await mkdtemp(join(tmpdir(),'builtin-ai-classify-'));t.after(()=>rm(dir,{recursive:true,force:true}))
 const backend=new OnnxBackend(dir,true)
 await assert.rejects(backend.prepare('classify',{model:classificationModels.larger}),/not cached.*offline mode forbids downloading/)
 await assert.rejects(backend.prepare('classify',{model:classificationModels.larger,dtype:'fp32'}),/allowUnverifiedModel/)
 const calls=[]
 const ai=new profile.BuiltinAI({offline:true,taskBackend:{async run(...args){calls.push(args);return {labels:['a','b'],scores:[.8,.2]}},async close(){}}})
 try{
  await ai.classify('example',['a','b'],{model:classificationModels.larger})
  assert.equal(calls[0][3].model,classificationModels.larger)
 }finally{await ai.close()}
})
