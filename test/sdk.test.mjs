import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, writeFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {BuiltinAI, models, ModelStore, selectModel} from '../dist/index.js'
const GB = 1024**3
const fakeModel={...models.small,expectedBytes:undefined,sha256:undefined}
test('CPU-oriented model selection', () => {
  assert.equal(selectModel('auto', 2*GB), models.small)
  assert.equal(selectModel('auto', 8*GB), models.small)
  assert.equal(selectModel('balanced', 8*GB), models.medium)
  assert.equal(selectModel('balanced', 2*GB), models.small)
  assert.equal(selectModel('fast', 8*GB), models.small)
  assert.equal(selectModel('quality', 2*GB), models.medium)
  assert.throws(()=>selectModel('invalid'), /Invalid/)
})
test('offline cache never downloads', async t => {
  const directory = await mkdtemp(join(tmpdir(),'builtin-ai-'))
  t.after(()=>rm(directory,{recursive:true,force:true}))
  const store = new ModelStore(directory,true)
  await assert.rejects(store.get(fakeModel), /offline/)
  await writeFile(store.path(fakeModel),'broken')
  assert.equal(await store.cached(fakeModel),false)
  await writeFile(store.path(fakeModel),'GGUF-test-fixture')
  assert.equal(await store.get(fakeModel),store.path(fakeModel))
})
test('SDK passes requests to the backend and streams chunks', async t => {
  const dir = await mkdtemp(join(tmpdir(),'builtin-ai-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const path = join(dir,'test.gguf')
  await writeFile(path,'GGUF-test-fixture')
  const prompts = []
  let closed = 0
  const backend = { async generate(modelPath,prompt,options) {assert.equal(modelPath,path);prompts.push({prompt,system:options.system});options.onText?.('hello');options.onText?.(' world');return 'hello world'}, async close(){closed++} }
  const ai = new BuiltinAI({modelPath:path,offline:true,backend})
  assert.equal(await ai.generate('test'),'hello world')
  const chunks=[]
  for await(const token of ai.stream('stream')) chunks.push(token)
  assert.deepEqual(chunks,['hello',' world'])
  await ai.summarize('some text')
  await ai.translate('hello',{to:'French'})
  assert.match(prompts[2].system,/Summarize/)
  assert.match(prompts[3].system,/French/)
  await assert.rejects(ai.generate(' '), /Prompt/)
  await assert.rejects(ai.generate('hi',{maxTokens:0}), /maxTokens/)
  await ai.close()
  await ai.close()
  assert.equal(closed,1)
  await assert.rejects(ai.generate('closed'),/closed/)
})
test('concurrent requests are serialized; failure does not poison the queue', async t => {
  const dir = await mkdtemp(join(tmpdir(),'builtin-ai-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const path=join(dir,'model.gguf');await writeFile(path,'GGUF-fixture')
  let active=0,max=0
  const ai=new BuiltinAI({modelPath:path,backend:{async generate(_,prompt){active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,10));active--;if(prompt==='fail')throw new Error('fail');return prompt},async close(){}}})
  const results=await Promise.allSettled([ai.generate('first'),ai.generate('fail'),ai.generate('third')])
  assert.equal(max,1);assert.equal(results[0].value,'first');assert.equal(results[1].status,'rejected');assert.equal(results[2].value,'third')
  await ai.close()
})
test('stream propagates backend failure',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'builtin-ai-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  const path=join(dir,'model.gguf');await writeFile(path,'GGUF-fixture')
  const ai=new BuiltinAI({modelPath:path,backend:{async generate(){throw new Error('backend error')},async close(){}}})
  await assert.rejects(async()=>{for await(const _ of ai.stream('test')){}},/backend error/)
  await ai.close()
})
test('model download caches atomically and deduplicates', async t => {
  const dir=await mkdtemp(join(tmpdir(),'builtin-ai-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original})
  let calls=0;const payload='GGUF-fixture'
  globalThis.fetch=async ()=>{calls++;return new Response(payload,{headers:{'content-length':String(payload.length)}})}
  const store=new ModelStore(dir)
  const paths=await Promise.all([store.get(fakeModel),store.get(fakeModel)])
  assert.equal(paths[0],paths[1]);assert.equal(calls,1);assert.equal(await store.cached(fakeModel),true)
  assert.equal(await store.get(fakeModel),paths[0]);assert.equal(calls,1)
})

test('pinned model SHA-256 rejects altered downloads and cached files',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'builtin-ai-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original})
  const {createHash}=await import('node:crypto')
  const payload='GGUF-fixture'
  const model={...fakeModel,expectedBytes:payload.length,sha256:createHash('sha256').update(payload).digest('hex')}
  globalThis.fetch=async()=>new Response('GGUF-corrupt')
  const store=new ModelStore(dir)
  await assert.rejects(store.get(model),/SHA-256/)
  globalThis.fetch=async()=>new Response(payload)
  const path=await store.get(model)
  assert.equal(await store.cached(model),true)
  await writeFile(path,'GGUF-corrupt')
  assert.equal(await store.cached(model),false)
})
