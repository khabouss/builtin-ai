import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BuiltinAI, visionModels } from '../dist/index.js'
test('real CPU embedding, normalized and cached', {timeout:180000},async t=>{
  const ai=new BuiltinAI({cacheDir:process.env.BUILTIN_AI_TEST_CACHE,offline:process.env.BUILTIN_AI_TEST_OFFLINE==='1'})
  t.after(()=>ai.close())
  const vectors=await ai.embedBatch(['A dog plays in the park','A cat sleeps'])
  assert.equal(vectors.length,2);assert.equal(vectors[0].length,384)
  assert.ok(Math.abs(Math.hypot(...vectors[0])-1)<.001)
  assert.notDeepEqual(vectors[0],vectors[1])
})
test('native JSON grammar and chat', {timeout:180000,skip:!process.env.BUILTIN_AI_TEST_MODEL},async t=>{
  const ai=new BuiltinAI({modelPath:process.env.BUILTIN_AI_TEST_MODEL,offline:true,contextSize:512})
  t.after(()=>ai.close())
  const result=await ai.extract('Return 1',{type:'object',properties:{count:{enum:[1]}},required:['count'],additionalProperties:false},{maxTokens:40})
  assert.deepEqual(result,{count:1})
  assert.ok((await ai.chat([{role:'system',content:'Tell a story'},{role:'user',content:'Once upon a time'}],{maxTokens:12})).trim().length)
})

test('real zero-shot classification', {timeout:180000},async t=>{
  const ai=new BuiltinAI({cacheDir:process.env.BUILTIN_AI_TEST_CACHE,offline:process.env.BUILTIN_AI_TEST_OFFLINE==='1'})
  t.after(()=>ai.close())
  const labels=await ai.classify('The football team won its match',['sports','cooking'])
  assert.equal(labels[0].label,'sports')
  assert.ok(labels[0].score>labels[1].score)
})
test('optional multimodal real-model smoke tests', {timeout:600000,skip:process.env.BUILTIN_AI_FULL_TEST!=='1'},async t=>{
  const ai=new BuiltinAI({cacheDir:process.env.BUILTIN_AI_TEST_CACHE,offline:process.env.BUILTIN_AI_TEST_OFFLINE==='1'})
  t.after(()=>ai.close())
  const translation=await ai.translate('Good morning',{from:'en',to:'fr'})
  assert.ok(translation.trim().length)
  const summary=await ai.summarize('A park opened Monday. Residents celebrated with a picnic.',{strategy:'specialized',maxTokens:48})
  assert.ok(summary.trim().length)
  const {fileURLToPath}=await import('node:url')
  assert.ok((await ai.describe(fileURLToPath(new URL('./fixtures/red.png',import.meta.url)))).trim().length)
  if(process.env.BUILTIN_AI_VISION_TEST==='1')assert.ok((await ai.describe(fileURLToPath(new URL('./fixtures/red.png',import.meta.url)),{model:visionModels.detailed})).trim().length)
  const transcript=await ai.transcribe(fileURLToPath(new URL('./fixtures/speech.wav',import.meta.url)),{language:'en'})
  assert.match(transcript,/hello world/i)
  const speech=await ai.speak('Hello world.')
  assert.equal(speech.sampleRate,16000);assert.ok(speech.audio.length>1000)
  assert.ok(speech.audio.some(x=>Math.abs(x)>.001))
})
