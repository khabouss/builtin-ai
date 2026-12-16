import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {request} from 'node:http'
import {setTimeout as sleep} from 'node:timers/promises'
import {BuiltinAI,QueueFullError} from '../dist/index.js'
import {serve} from '../dist/server.js'
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}}
async function engine(t,generate,options={}){
 const dir=await mkdtemp(join(tmpdir(),'builtin-ai-reliability-'));const modelPath=join(dir,'model.gguf');await writeFile(modelPath,'GGUF-fixture')
 const ai=new BuiltinAI({modelPath,offline:true,backend:{generate,async close(){}},...options})
 t.after(async()=>{await ai.close();await rm(dir,{recursive:true,force:true})});return ai
}
const messages=[{role:'user',content:'hello'}]
const post=(server,data={messages},headers={})=>fetch(server.url+'/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(data)})
function raw(server,{headers={},chunks=[]}={}){
 return new Promise((resolve,reject)=>{
   const req=request(server.url+'/v1/chat/completions',{method:'POST',headers:{'content-type':'application/json',...headers}},res=>{let data='';res.on('data',x=>data+=x);res.on('end',()=>resolve({status:res.statusCode,data}))})
   req.on('error',reject);for(const chunk of chunks)req.write(chunk);req.end()
 })
}
test('queue bounded, queued cancellation resolves before active job, FIFO and close drain', {timeout:5000},async t=>{
 const gate=deferred(),started=deferred(),calls=[]
 const ai=await engine(t,async(_,prompt)=>{calls.push(prompt);if(prompt==='first'){started.resolve();await gate.promise}return prompt},{maxPending:2})
 try{
   const first=ai.generate('first');await started.promise
   const controller=new AbortController(),cancelled=ai.generate('cancel',{signal:controller.signal}),third=ai.generate('third')
   assert.deepEqual(ai.queueStats,{active:1,pending:2,maxPending:2})
   await assert.rejects(ai.generate('overflow'),QueueFullError)
   controller.abort(new Error('cancelled'));await assert.rejects(cancelled,/cancelled/)
   assert.equal(ai.queueStats.pending,1);assert.deepEqual(calls,['first'])
   const fourth=ai.generate('fourth');const closing=ai.close()
   await assert.rejects(ai.generate('late'),/closed/);gate.resolve()
   assert.deepEqual(await Promise.all([first,third,fourth]),['first','third','fourth'])
   await closing;assert.deepEqual(calls,['first','third','fourth']);assert.equal(ai.queueStats.active,0)
 }finally{gate.resolve()}
})
test('zero-wait queue can be reused immediately after success or failure',async t=>{
 const ai=await engine(t,async(_,p)=>{if(p==='fail')throw Error('fail');return p},{maxPending:0})
 assert.equal(await ai.generate('first'),'first');await assert.rejects(ai.generate('fail'),/fail/);assert.equal(await ai.generate('again'),'again')
 const c=new AbortController();c.abort();await assert.rejects(ai.generate('cancelled',{signal:c.signal}),{name:'AbortError'});assert.equal(ai.queueStats.active,0)
 assert.throws(()=>new BuiltinAI({maxPending:-1}),/maxPending/)
})
test('HTTP rejects unsafe host, browser origin, content type, bad JSON, oversized fixed/chunked body', {timeout:5000},async t=>{
 const ai=await engine(t,async()=> 'ok'),server=await serve({engine:ai,port:0,maxBodyBytes:128})
 t.after(()=>server.close())
 assert.equal((await raw(server,{headers:{host:'attacker.example'},chunks:['{}']})).status,403)
 assert.equal((await post(server,{messages},{origin:'https://attacker.example'})).status,403)
 assert.equal((await post(server,{messages},{'content-type':'text/plain'})).status,415)
 assert.equal((await raw(server,{chunks:['{invalid']})).status,400)
 assert.equal((await raw(server,{headers:{'content-length':512},chunks:['x'.repeat(512)]})).status,413)
 assert.equal((await raw(server,{chunks:['x'.repeat(80),'y'.repeat(80)]})).status,413)
 assert.equal((await post(server,{messages})).status,200)
 await assert.rejects(serve({port:0,maxConcurrentRequests:0}),/maxConcurrentRequests/)
})
test('HTTP returns overload promptly and deadline even for non-cooperative backend; recovers', {timeout:5000},async t=>{
 const started=deferred(),gate=deferred();let calls=0
 const ai=await engine(t,async()=>{if(++calls===1){started.resolve();await gate.promise}return 'ok'})
 const server=await serve({engine:ai,port:0,maxConcurrentRequests:1,requestTimeoutMs:150});t.after(()=>server.close())
 try{
   const first=post(server);await started.promise
   const busy=await post(server);assert.equal(busy.status,503);assert.equal(busy.headers.get('retry-after'),'1')
   const timed=await first;assert.equal(timed.status,504);assert.match(await timed.text(),/deadline/)
   // The non-cooperative backend still occupies a slot: don't run more requests against it.
   assert.equal((await post(server)).status,503)
   gate.resolve();while(ai.queueStats.active)await sleep(5)
   assert.equal((await post(server)).status,200)
 }finally{gate.resolve()}
})
test('HTTP forwards true finish reason and usage; stream reports length, close idempotent',async t=>{
 const ai=await engine(t,async(_,__,options)=>{options.onText?.('word');options.onComplete?.({finishReason:'length',evaluatedInputTokens:20,evaluatedOutputTokens:1});return 'word'})
 const server=await serve({engine:ai,port:0});t.after(()=>server.close())
 const result=await (await post(server)).json();assert.equal(result.choices[0].finish_reason,'length');assert.deepEqual(result.usage,{prompt_tokens:20,completion_tokens:1,total_tokens:21})
 const stream=await (await post(server,{messages,stream:true})).text();assert.match(stream,/"finish_reason":"length"/);assert.match(stream,/data: \[DONE\]/)
 const a=server.close(),b=server.close();assert.equal(a,b);await a
})
test('HTTP disconnect aborts active request', {timeout:5000},async t=>{
 const started=deferred(),cancelled=deferred()
 const ai=await engine(t,async(_,__,options)=>{started.resolve();return new Promise((resolve,reject)=>{options.signal.addEventListener('abort',()=>{cancelled.resolve();reject(options.signal.reason)},{once:true})})})
 const server=await serve({engine:ai,port:0,requestTimeoutMs:3000});t.after(()=>server.close())
 const pending=post(server,{messages}) // independent request below uses low-level socket
 await started.promise
 // Close the live connection and verify cancellation propagates to the backend.
 server.server.closeAllConnections();await assert.rejects(pending);await cancelled.promise
})
test('active non-cooperative SDK backend discards results after cancellation', {timeout:5000}, async t=>{
 const gate=deferred(),started=deferred()
 const ai=await engine(t,async()=>{started.resolve();await gate.promise;return 'stale response'})
 const c=new AbortController();const pending=ai.generate('first',{signal:c.signal});await started.promise
 c.abort(new Error('discard'));gate.resolve();await assert.rejects(pending,/discard/);assert.equal(ai.queueStats.active,0)
})
test('slow HTTP streaming client cannot accumulate unlimited pending writes', {timeout:5000}, async t=>{
 const aborted=deferred()
 const ai=await engine(t,async(_,__,options)=>{
   try{options.onText?.('x'.repeat(5*1024*1024));options.signal.throwIfAborted();return 'unexpected'}
   finally{aborted.resolve(options.signal.aborted)}
 })
 const server=await serve({engine:ai,port:0});t.after(()=>server.close())
 const result=post(server,{messages,stream:true}).then(r=>r.text()).catch(()=>undefined)
 assert.equal(await aborted.promise,true);await result
})
test('Florence-2 is explicit, pinned q4 only and not routed to unrelated tasks',async()=>{
 const {OnnxBackend,visionModels,manifests,routes}=await import('../dist/index.js')
 assert.equal(routes.describe.model,visionModels.fast)
 assert.ok(manifests[visionModels.detailed].assets.some(a=>a.path==='onnx/vision_encoder_q4.onnx'))
 const backend=new OnnxBackend('/unused',true)
 await assert.rejects(backend.prepare('embed',{model:visionModels.detailed}),/only supported for describe/)
 await assert.rejects(backend.prepare('describe',{model:visionModels.detailed,dtype:'fp32'}),/No verified manifest/)
})
