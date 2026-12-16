import test from 'node:test'
import assert from 'node:assert/strict'
import {BuiltinAI,models} from '../dist/index.js'
test('real measured routing uses the verified small model within weight budget',{skip:process.env.BUILTIN_AI_ROUTING_TEST!=='1',timeout:180000},async t=>{
 const plans=[]
 const ai=new BuiltinAI({routing:'measured',maxModelBytes:models.small.approximateBytes,cacheDir:process.env.BUILTIN_AI_TEST_CACHE,offline:true,onRoute:p=>plans.push(p)})
 t.after(()=>ai.close())
 const plan=await ai.planGeneration();assert.equal(plan.modelId,models.small.id);assert.equal(plan.reason,'measured')
 assert.match(await ai.generate('What is the capital of France? Reply with just the city name.',{temperature:0,maxTokens:12}),/Paris/i)
 const schema={type:'object',properties:{quantity:{type:'integer'},color:{type:'string'}},required:['quantity','color'],additionalProperties:false}
 assert.deepEqual(await ai.extract('The order includes 3 blue shirts.',schema,{temperature:0,maxTokens:40}),{quantity:3,color:'blue'})
 assert.deepEqual(plans.map(p=>p.task),['generate','extract'])
 assert.ok(plans.every(p=>p.modelId===models.small.id))
})
test('real accuracy routing switches between generation and extraction models',{skip:process.env.BUILTIN_AI_ROUTING_BOTH!=='1',timeout:180000},async t=>{
 const plans=[]
 const ai=new BuiltinAI({routing:'measured',routingGoal:'accuracy',offline:true,cacheDir:process.env.BUILTIN_AI_TEST_CACHE,onRoute:p=>plans.push(p)})
 t.after(()=>ai.close())
 assert.equal((await ai.planGeneration('generate')).modelId,models.small.id)
 assert.equal((await ai.planGeneration('extract')).modelId,models.medium.id)
 assert.equal(await ai.generate('What is the capital of France? Reply with just the city name.',{temperature:0,maxTokens:12}),'Paris')
 const schema={type:'object',properties:{quantity:{type:'integer'},color:{type:'string'}},required:['quantity','color'],additionalProperties:false}
 assert.deepEqual(await ai.extract('The order includes 3 blue shirts.',schema,{temperature:0,maxTokens:40}),{quantity:3,color:'blue'})
 assert.deepEqual(plans.map(p=>p.modelId),[models.small.id,models.medium.id])
})
