import {test} from 'node:test'
import assert from 'node:assert/strict'
import {BuiltinAI} from '../dist/task-profile.js'
test('task-only API uses specialized translation and summary, never LLM fallback',async()=>{
 const calls=[]
 const ai=new BuiltinAI({taskBackend:{async run(task,input,parameters,options){calls.push({task,input,parameters,options});return task==='summarize'?[{summary_text:'summary'}]:[{translation_text:'bonjour'}]},async close(){}}})
 try{
  assert.equal(typeof ai.generate,'undefined')
  assert.equal(await ai.summarize('a long text'),'summary')
  assert.equal(await ai.translate('hello',{from:'en',to:'fr'}),'bonjour')
  assert.equal(calls[0].task,'summarize');assert.equal(calls[1].options.model,'Xenova/opus-mt-en-fr')
  await assert.rejects(ai.translate('hello',{to:'fr'}),/Source language/)
 }finally{await ai.close()}
})
