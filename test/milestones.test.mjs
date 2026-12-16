import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {BuiltinAI,encodeWav,decodeWav,routes} from '../dist/index.js'
import {serve} from '../dist/server.js'
async function fixture(t, overrides={}){
  const dir=await mkdtemp(join(tmpdir(),'builtin-ai-test-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  const modelPath=join(dir,'test.gguf');await writeFile(modelPath,'GGUF-fixture')
  const calls=[]
  const ai=new BuiltinAI({modelPath,offline:true,backend:{async generate(_,prompt,options){calls.push(['llama',prompt,options]);options.onText?.('answer');return options.schema?'{"count":1}':'answer'},async close(){}},taskBackend:{async run(task,input,parameters,options){calls.push([task,input,parameters,options]);switch(task){case'embed':return {tolist:()=>input.map(()=>[0.6,0.8])};case'classify':return{labels:['a','b'],scores:[.9,.1]};case'translate':return[{translation_text:'bonjour'}];case'summarize':return[{summary_text:'summary'}];case'describe':return[{generated_text:'image'}];case'transcribe':return{text:'speech'};case'speak':return{audio:new Float32Array([.1,.2]),sampling_rate:16000}}},async close(){}},...overrides})
  t.after(()=>ai.close());return {ai,calls}
}
test('routes all specialized tasks and preserves SDK return shapes',async t=>{
  const {ai,calls}=await fixture(t)
  assert.equal(Object.keys(routes).length,8)
  assert.deepEqual(await ai.embed('hello'),[.6,.8])
  assert.deepEqual(await ai.embedBatch(['a','b']),[[.6,.8],[.6,.8]])
  assert.deepEqual(await ai.classify('text',['a','b']),[{label:'a',score:.9},{label:'b',score:.1}])
  assert.equal(await ai.translate('hello',{from:'en',to:'fr'}),'bonjour')
  assert.equal(await ai.summarize('text',{strategy:'specialized'}),'summary')
  assert.equal(await ai.describe(new Uint8Array([1])),'image')
  assert.equal(await ai.transcribe(new Float32Array([.1])),'speech')
  assert.equal((await ai.speak('text',{speakerEmbeddings:new Float32Array(512)})).sampleRate,16000)
  assert.equal(calls.find(x=>x[0]==='translate')[2].tgt_lang,'fr')
  assert.equal(calls.find(x=>x[0]==='translate')[3].model,'Xenova/opus-mt-en-fr')
  assert.equal(await ai.translate('unchanged',{from:'FR',to:'French'}),'unchanged')
  await assert.rejects(ai.speak('text',{speakerEmbeddings:new Float32Array(1)}),/512/)
  await assert.rejects(ai.embed(''),/must not be empty/)
  await assert.rejects(ai.classify('x',['a','a']),/distinct/)
})
test('structured extraction, explicit tool invocation, invalid schema result rejected',async t=>{
  const {ai}=await fixture(t)
  const schema={type:'object',properties:{count:{type:'integer'}},required:['count'],additionalProperties:false}
  assert.deepEqual(await ai.extract('one',schema),{count:1})
  let called=0
  const out=await ai.call('count one',{name:'double',description:'Double count',schema,execute:args=>{called++;return args.count*2}})
  assert.equal(called,1);assert.equal(out.result,2)
  await assert.rejects(ai.extract('x',{type:'object',properties:{other:{type:'string'}},required:['other']}),/schema validation/)
  await assert.rejects(ai.call('x',{name:'no',description:'test',schema:{type:'string'},execute:()=>{called++;}}),/schema validation/)
  assert.equal(called,1)
})
test('chat history, plugin registration and runtime switching',async t=>{
  const {ai,calls}=await fixture(t)
  await ai.chat([{role:'system',content:'system'},{role:'user',content:'earlier'},{role:'assistant',content:'reply'},{role:'user',content:'latest'}])
  assert.deepEqual(calls[0][2].history,[{type:'system',text:'system'},{type:'user',text:'earlier'},{type:'model',response:['reply']}])
  ai.register('search',async (input,engine)=>({input,vector:await engine.embed(input)}))
  assert.deepEqual(await ai.run('search','query'),{input:'query',vector:[.6,.8]})
  assert.throws(()=>ai.register('search',()=>null),/duplicate/)
  await assert.rejects(ai.run('not-found',''),/Unknown plugin/)
})
test('WAV encode/decode and resampling',()=>{
  const input=new Float32Array([-.5,0,.5])
  const wav=encodeWav(input,16000)
  assert.equal(wav.toString('ascii',0,4),'RIFF')
  const result=decodeWav(wav)
  assert.ok(result.every((v,i)=>Math.abs(v-input[i])<.0001))
  assert.equal(decodeWav(encodeWav(new Float32Array(8),32000)).length,4)
  assert.throws(()=>decodeWav(Buffer.alloc(44)),/Expected WAV/)
})
test('loopback OpenAI subset: auth, embeddings, chat, SSE, unsupported requests',async t=>{
  const {ai}=await fixture(t)
  const server=await serve({engine:ai,port:0,token:'test-token'})
  t.after(()=>server.close())
  assert.match(server.url,/^http:\/\/127\.0\.0\.1:/)
  assert.equal((await fetch(server.url+'/v1/models')).status,401)
  const headers={authorization:'Bearer test-token','content-type':'application/json'}
  const post=(path,data)=>fetch(server.url+path,{method:'POST',headers,body:JSON.stringify(data)})
  const models=await fetch(server.url+'/v1/models',{headers});assert.equal((await models.json()).data.length,2)
  const embed=await post('/v1/embeddings',{input:['a','b'],model:'local-embedding'});assert.equal(embed.status,200);assert.deepEqual((await embed.json()).data[0].embedding,[.6,.8])
  const messages=[{role:'user',content:'hi'}]
  assert.equal((await (await post('/v1/chat/completions',{messages})).json()).choices[0].message.content,'answer')
  const stream=await post('/v1/chat/completions',{messages,stream:true})
  assert.match(await stream.text(),/data: \[DONE\]/)
  assert.equal((await post('/v1/chat/completions',{messages,tools:[{type:'function'}]})).status,400)
})
