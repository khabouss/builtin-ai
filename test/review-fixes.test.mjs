import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,readFile,rm,readdir,utimes} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createHash} from 'node:crypto'
import {BuiltinAI,ModelStore,VerifiedStore,models,InvalidInputError,ModelNotCachedError,ContextOverflowError} from '../dist/index.js'
import {serve} from '../dist/server.js'
import {downloadResumable,partialPath} from '../dist/download.js'
import {cacheDirectory} from '../dist/models.js'
import {sessionHistory} from '../dist/backend.js'

async function folder(t){const dir=await mkdtemp(join(tmpdir(),'builtin-ai-fix-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir}
async function engine(t,generate=async()=>'ok',options={}){
 const dir=await folder(t),modelPath=join(dir,'m.gguf');await writeFile(modelPath,'GGUF-fixture')
 const calls=[]
 const taskBackend={async run(task,input){calls.push(task);if(task==='embed')return {tolist:()=>input.map(()=>[0.6,0.8])};return [{summary_text:'s',generated_text:'g',translation_text:'t'}]},async close(){}}
 const ai=new BuiltinAI({modelPath,offline:true,backend:{generate,async close(){}},taskBackend,...options})
 t.after(()=>ai.close());return {ai,calls}
}

test('inputs are validated before any model work, with actionable messages',async t=>{
 const {ai,calls}=await engine(t)
 await assert.rejects(ai.summarize('',{strategy:'specialized'}),InvalidInputError)
 await assert.rejects(ai.summarize('   '),/must not be empty/)
 await assert.rejects(ai.translate('hello'),/requires options with a target language/)
 await assert.rejects(ai.translate('hello',{target:'fr'}),/did you mean "to"/)
 await assert.rejects(ai.translate('Hello',{from:'en',to:'Klingon'}),/Unsupported language "Klingon"/)
 await assert.rejects(ai.translate('Hello',{to:'es',strategy:'specialized'}),/requires a source language/)
 await assert.rejects(ai.classify(42,['a','b']),/Text must be a string, got number/)
 await assert.rejects(ai.classify('x','a,b'),/labels must be an array/)
 await assert.rejects(ai.generate('hi',{max_tokens:5}),/did you mean "maxTokens"/)
 await assert.rejects(ai.describe('https://example.com/cat.jpg'),/URLs are never downloaded/)
 await assert.rejects(ai.describe('./definitely-missing.jpg'),/Image not found/)
 await assert.rejects(ai.transcribe('./definitely-missing.wav'),/Audio file not found/)
 await assert.rejects(ai.chat([{role:'system',content:'a'},{role:'user',content:'b'}],{system:'c'}),/not both/)
 await assert.rejects(ai.summarize('x',{strategy:'fast'}),/strategy must be/)
 assert.deepEqual(calls,[])
 assert.throws(()=>new BuiltinAI({contextSize:1_000_000}),/between 256 and 131072/)
 assert.throws(()=>new BuiltinAI({routingGoal:'latency'}),/requires routing: "measured"/)
 assert.throws(()=>new BuiltinAI({performance:'turbo'}),/use auto, fast, balanced or quality/)
})

test('language names and regional tags map to translation codes',async t=>{
 const {ai,calls}=await engine(t)
 const {translationModel}=await import('../dist/index.js')
 assert.equal(translationModel('English','Japanese'),'Xenova/m2m100_418M')
 await ai.translate('Hello',{from:'en-US',to:'Japanese'})
 assert.deepEqual(calls,['translate'])
})

test('auto profile uses the small model and the default engine is created lazily',async()=>{
 assert.equal(new BuiltinAI({backend:{async generate(){return ''},async close(){}}}).model.id,models.small.id)
 const index=await import('../dist/index.js?lazy')
 assert.equal(typeof index.ai.generate,'function')
})

test('default cache directory is dedicated and honours XDG_CACHE_HOME',()=>{
 const saved={...process.env};delete process.env.BUILTIN_AI_CACHE_DIR
 try{
  process.env.XDG_CACHE_HOME=join(tmpdir(),'xdg-test')
  assert.equal(cacheDirectory(),join(tmpdir(),'xdg-test','builtin-ai'))
 }finally{process.env=saved}
})

test('low-memory mode unloads the other runtime; default keeps both loaded',async t=>{
 for(const lowMemory of [false,true]){
  let closed=0
  const {ai}=await engine(t,async()=>'ok',{lowMemory,backend:{async generate(){return 'ok'},async close(){closed++}}})
  await ai.generate('a');await ai.embed('b');await ai.generate('c')
  assert.equal(closed,lowMemory?1:0)
 }
})

test('interrupted downloads resume with an HTTP Range request',async t=>{
 const dir=await folder(t),target=join(dir,'file.bin'),data=Buffer.from('0123456789abcdef')
 await writeFile(partialPath(target),data.subarray(0,6))
 let range
 const fetcher=async(_url,init)=>{range=init.headers?.range;return new Response(data.subarray(6),{status:206,headers:{'content-range':'bytes 6-15/16','content-length':'10'}})}
 const {path:partial,resumed}=await downloadResumable({url:'https://example.com/file.bin',target,maxBytes:data.length,fetcher});assert.equal(resumed,true)
 assert.equal(range,'bytes=6-');assert.deepEqual(await readFile(partial),data)
 // A server that ignores Range restarts from zero instead of corrupting the file.
 await writeFile(partialPath(target),Buffer.from('xxxxxx'))
 await downloadResumable({url:'https://example.com/file.bin',target,maxBytes:data.length,fetcher:async()=>new Response(data)})
 assert.deepEqual(await readFile(partialPath(target)),data)
})

test('stalled downloads time out, keep progress, and stale legacy partials are swept',async t=>{
 const dir=await folder(t),target=join(dir,'file.bin')
 const legacy=join(dir,'old.gguf.123e4567-e89b-12d3-a456-426614174000.partial');await writeFile(legacy,'x')
 const old=new Date(Date.now()-2*3600_000);await utimes(legacy,old,old)
 const fetcher=async(_url,init)=>new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array([1,2,3]))},pull(){return new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(init.signal.reason)))}}))
 await assert.rejects(downloadResumable({url:'https://example.com/f',target,maxBytes:100,fetcher,idleMs:50}),/stalled/)
 assert.deepEqual(await readFile(partialPath(target)),Buffer.from([1,2,3]))
 assert.ok(!(await readdir(dir)).includes('old.gguf.123e4567-e89b-12d3-a456-426614174000.partial'))
})

test('GGUF store resumes a partial download and still verifies the full hash',async t=>{
 const dir=await folder(t),data=Buffer.from('GGUF-resumable-fixture')
 const model={...models.small,expectedBytes:data.length,sha256:createHash('sha256').update(data).digest('hex')}
 const store=new ModelStore(dir);await writeFile(partialPath(store.path(model)),data.subarray(0,8))
 const original=fetch;t.after(()=>{globalThis.fetch=original})
 globalThis.fetch=async(_url,init)=>{assert.equal(init.headers.range,'bytes=8-');return new Response(data.subarray(8),{status:206,headers:{'content-range':`bytes 8-${data.length-1}/${data.length}`}})}
 assert.equal(await store.get(model),store.path(model))
 assert.deepEqual(await readdir(dir),[model.filename])
 const offline=new ModelStore(join(dir,'empty'),true)
 await assert.rejects(offline.get(model),ModelNotCachedError)
})

test('verified assets download through the resumable path and clean up corrupt bytes',async t=>{
 const dir=await folder(t),weights=Buffer.from('weights'),repo='test/model',revision='b'.repeat(40)
 const catalog={[repo]:{revision,assets:[{path:'model.onnx',bytes:weights.length,hash:createHash('sha256').update(weights).digest('hex'),algorithm:'sha256'}]}}
 const bad=new VerifiedStore(dir,false,undefined,async()=>new Response(Buffer.alloc(weights.length)),catalog)
 await assert.rejects(bad.prepare(repo),/integrity mismatch/)
 assert.deepEqual(await readdir(join(dir,'verified',repo,revision)),[])
 const good=new VerifiedStore(dir,false,undefined,async()=>new Response(weights),catalog)
 assert.deepEqual(await readFile(join(await good.prepare(repo),'model.onnx')),weights)
})

const post=(server,path,data,headers={})=>fetch(server.url+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(data)})
const messages=[{role:'user',content:'hi'}]
test('server accepts OpenAI model names, response_format and include_usage',async t=>{
 const seen=[]
 const {ai}=await engine(t,async(_p,_prompt,options)=>{seen.push(options);options.onComplete?.({finishReason:'stop',evaluatedInputTokens:3,evaluatedOutputTokens:2});options.onText?.('{"a":1}');return '{"a":1}'})
 const server=await serve({engine:ai,port:0});t.after(()=>server.close())
 const chat=await post(server,'/v1/chat/completions',{model:'gpt-4o-mini',messages,response_format:{type:'json_object'}})
 assert.equal(chat.status,200);const body=await chat.json();assert.equal(body.model,'gpt-4o-mini');assert.equal(seen[0].json,true)
 const schema={type:'object',properties:{a:{type:'integer'}},required:['a']}
 assert.equal((await post(server,'/v1/chat/completions',{messages,response_format:{type:'json_schema',json_schema:{name:'x',schema}}})).status,200)
 assert.deepEqual(seen[1].schema,schema)
 const stream=await (await post(server,'/v1/chat/completions',{messages,stream:true,stream_options:{include_usage:true}})).text()
 assert.match(stream,/"usage":\{"prompt_tokens":3,"completion_tokens":2,"total_tokens":5\}/)
 const emb=await post(server,'/v1/embeddings',{model:'text-embedding-3-small',input:'x'});assert.equal(emb.status,200);assert.equal((await emb.json()).model,'text-embedding-3-small')
 assert.equal((await post(server,'/v1/chat/completions',{messages,response_format:{type:'xml'}})).status,400)
})

test('server CORS is opt-in per origin; preflight is answered for allowed origins only',async t=>{
 const {ai}=await engine(t)
 const server=await serve({engine:ai,port:0,allowedOrigins:['http://localhost:5173']});t.after(()=>server.close())
 const ok=await post(server,'/v1/chat/completions',{messages},{origin:'http://localhost:5173','sec-fetch-site':'cross-site'})
 assert.equal(ok.status,200);assert.equal(ok.headers.get('access-control-allow-origin'),'http://localhost:5173')
 const pre=await fetch(server.url+'/v1/chat/completions',{method:'OPTIONS',headers:{origin:'http://localhost:5173'}});assert.equal(pre.status,204)
 const denied=await post(server,'/v1/chat/completions',{messages},{origin:'http://evil.example'});assert.equal(denied.status,403);assert.match((await denied.json()).error.message,/--allow-origin/)
 await assert.rejects(serve({engine:ai,port:0,allowedOrigins:['localhost:5173']}),/allowedOrigins/)
})

test('server exposes actionable errors and logs unexpected ones',async t=>{
 const logged=[]
 let mode='overflow'
 const {ai}=await engine(t,async()=>{if(mode==='overflow')throw new ContextOverflowError(3000,256,2048);throw new Error('secret internal detail')})
 const server=await serve({engine:ai,port:0,onError:e=>logged.push(e)});t.after(()=>server.close())
 const overflow=await post(server,'/v1/chat/completions',{messages});assert.equal(overflow.status,400);assert.match((await overflow.json()).error.message,/contextSize is 2048/)
 mode='crash'
 const crash=await post(server,'/v1/chat/completions',{messages});assert.equal(crash.status,500)
 const text=JSON.stringify(await crash.json());assert.doesNotMatch(text,/secret/);assert.match(text,/server logs/)
 assert.equal(logged.length,1);assert.match(logged[0].message,/secret internal detail/)
})

test('server downloads models at startup; a request deadline returns 503 without cancelling the download',async t=>{
 let release,started=0,cancelled=false
 const gate=new Promise(r=>release=r)
 const fake={capabilities:{generation:true,tasks:false},
  async prefetch(kind,signal){if(kind!=='generate')return;started++;signal.addEventListener('abort',()=>{cancelled=true});await gate},
  async chat(){return 'ready'},async close(){}}
 const server=await serve({engine:fake,port:0,requestTimeoutMs:100});t.after(()=>server.close())
 const early=await post(server,'/v1/chat/completions',{messages})
 assert.equal(early.status,503);assert.equal(early.headers.get('retry-after'),'10');assert.match((await early.json()).error.message,/still downloading/)
 assert.equal(cancelled,false);assert.equal(started,1)
 release();await new Promise(r=>setTimeout(r,10))
 assert.equal((await post(server,'/v1/chat/completions',{messages})).status,200);assert.equal(started,1)
})

const cli=(args,env={})=>promisify(execFile)(process.execPath,['dist/cli.js',...args],{env:{...process.env,BUILTIN_AI_OFFLINE:'1',...env}}).then(r=>({code:0,...r}),e=>({code:e.code,stdout:e.stdout,stderr:e.stderr}))
test('CLI: version, typo suggestions and missing-input guidance',async()=>{
 const version=JSON.parse(await readFile('package.json','utf8')).version
 assert.equal((await cli(['--version'])).stdout.trim(),version)
 assert.match((await cli(['generate','--max-token','5','hi'])).stderr,/did you mean --max-tokens\?/)
 assert.match((await cli(['summarise','x'])).stderr,/did you mean summarize\?/)
 assert.match((await cli(['generate'])).stderr,/No input text/)
 assert.match((await cli(['calculate','-2.5','*','4'])).stderr,/Negative numbers must follow "--"/)
 assert.match((await cli(['generate','--max-tokens','abc','hi'])).stderr,/--max-tokens must be a number/)
})

test('long speech input is split into complete chunks instead of being truncated',async t=>{
 const {speechChunks}=await import('../dist/index.js')
 const text='This is a long sentence that keeps going. '.repeat(40).trim()
 const chunks=speechChunks(text);assert.ok(chunks.length>1);assert.ok(chunks.every(c=>c.length<=400));assert.equal(chunks.join(' '),text)
 const seen=[]
 const {ai}=await engine(t,undefined,{taskBackend:{async run(task,input){seen.push(input);return {audio:new Float32Array(10).fill(0.1),sampling_rate:100}},async close(){}}})
 const speech=await ai.speak(text)
 assert.equal(seen.length,chunks.length);assert.equal(speech.audio.length,10*chunks.length+15*(chunks.length-1))
})

test('second review: unbroken speech text is never dropped',async()=>{
 const {speechChunks}=await import('../dist/index.js')
 const long='x'.repeat(1000)
 assert.equal(speechChunks(long).join(''),long)
 const mixed='See https://example.com/'+'a'.repeat(500)+' ok.'
 assert.equal(speechChunks(mixed).join('').replace(/\s/g,''),mixed.replace(/\s/g,''))
})

test('second review: download lock serializes holders in one process and survives stale locks',async t=>{
 const {withDownloadLock}=await import('../dist/download.js')
 const dir=await folder(t),target=join(dir,'f.bin')
 let active=0,max=0
 const job=()=>withDownloadLock(target,undefined,async()=>{active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,20));active--})
 await Promise.all([job(),job(),job()])
 assert.equal(max,1)
 // A lock file nobody refreshed for minutes (crashed process, recycled pid) is reclaimed.
 await writeFile(target+'.lock','1:abandoned');const old=new Date(Date.now()-10*60_000);await utimes(target+'.lock',old,old)
 await job()
 assert.deepEqual((await readdir(dir)).filter(f=>f.includes('.lock')),[])
})

test('second review: 416 on a stale partial restarts the download',async t=>{
 const dir=await folder(t),target=join(dir,'file.bin'),data=Buffer.from('fresh-content')
 await writeFile(partialPath(target),Buffer.from('old-complete-file-bytes'))
 const calls=[]
 const fetcher=async(_url,init)=>{calls.push(init.headers?.range??null);return init.headers?.range?new Response(null,{status:416}):new Response(data)}
 const {path}=await downloadResumable({url:'https://example.com/f',target,maxBytes:Number.MAX_SAFE_INTEGER,fetcher})
 assert.deepEqual(calls,['bytes=23-',null]);assert.deepEqual(await readFile(path),data)
})

test('second review: lazy default engine behaves like a BuiltinAI instance',async()=>{
 const {ai,BuiltinAI:Engine}=await import('../dist/index.js?proxy')
 assert.ok(ai instanceof Engine);assert.ok('generate' in ai)
 assert.equal(await Promise.resolve(ai)===ai,true)
})

test('second review: server echoes requested CORS headers and tolerates OpenAI client quirks',async t=>{
 const seen=[]
 const {ai}=await engine(t,async(_p,prompt,options)=>{seen.push({prompt,options});return 'ok'})
 const server=await serve({engine:ai,port:0,allowedOrigins:['http://localhost:5173']});t.after(()=>server.close())
 const pre=await fetch(server.url+'/v1/chat/completions',{method:'OPTIONS',headers:{origin:'http://localhost:5173','access-control-request-headers':'authorization,content-type,x-stainless-lang,x-stainless-os'}})
 assert.equal(pre.headers.get('access-control-allow-headers'),'authorization,content-type,x-stainless-lang,x-stainless-os')
 const r=await post(server,'/v1/chat/completions',{messages:[{role:'user',content:[{type:'text',text:'part one'},{type:'text',text:'part two'}]}],temperature:null,tools:[],stream:null,stop:'END',top_p:0.9,seed:7,frequency_penalty:0.5})
 assert.equal(r.status,200)
 assert.equal(seen[0].prompt,'part one\npart two');assert.deepEqual(seen[0].options.stop,['END']);assert.equal(seen[0].options.topP,0.9);assert.equal(seen[0].options.seed,7);assert.equal(seen[0].options.frequencyPenalty,0.5)
 assert.equal((await post(server,'/v1/chat/completions',{messages,tools:[{type:'function'}]})).status,400)
})

test('second review: chat counts the system prompt once and new sampling options are validated',async t=>{
 const seen=[]
 const {ai}=await engine(t,async(_p,_prompt,options)=>{seen.push(options);return 'ok'})
 await ai.chat([{role:'user',content:'hi'}],{system:'be brief'})
 assert.equal(seen[0].system,undefined);assert.equal(seen[0].history[0].text,'be brief')
 await assert.rejects(ai.generate('hi',{topP:2}),/topP must be a number between 0 and 1/)
 await assert.rejects(ai.generate('hi',{stop:'x'}),/stop must be an array/)
 await assert.rejects(ai.generate('hi',{top_p:0.5}),/did you mean "topP"/)
})

test('second review: files from the pre-0.27 cache are reused instead of downloaded',async t=>{
 const dir=await folder(t),data=Buffer.from('GGUF-legacy-fixture')
 const model={...models.small,expectedBytes:data.length,sha256:createHash('sha256').update(data).digest('hex')}
 const legacy=join(dir,'old');await (await import('node:fs/promises')).mkdir(legacy);await writeFile(join(legacy,model.filename),data)
 const original=fetch;t.after(()=>{globalThis.fetch=original});globalThis.fetch=async()=>{throw new Error('network must not be used')}
 const store=new ModelStore(join(dir,'new'),true,undefined,legacy)
 assert.deepEqual(await readFile(await store.get(model)),data)
})

test('embeddings support base64 encoding (OpenAI SDK default)',async t=>{
 const {ai}=await engine(t)
 const server=await serve({engine:ai,port:0});t.after(()=>server.close())
 const body=await (await post(server,'/v1/embeddings',{input:'x',encoding_format:'base64'})).json()
 const bytes=Buffer.from(body.data[0].embedding,'base64')
 assert.deepEqual(Array.from(new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4)),[Math.fround(0.6),Math.fround(0.8)])
 assert.equal((await post(server,'/v1/embeddings',{input:'x',encoding_format:'int8'})).status,400)
})

test('textChunks keeps paragraphs and sentences and restores the layout',async()=>{
 const {textChunks}=await import('../dist/index.js')
 const text='First sentence here. Second one follows.\n\nNew paragraph starts. And ends.'
 const chunks=textChunks(text,25)
 assert.ok(chunks.every(c=>c.text.length<=25))
 assert.equal(chunks.map(c=>c.text+c.separator).join(''),text)
})

test('generative summarize falls back to summarizing parts when the text overflows the context',async t=>{
 const {ContextOverflowError}=await import('../dist/index.js')
 const calls=[]
 const {ai}=await engine(t,async(_p,prompt,options)=>{
  calls.push({len:prompt.length,maxTokens:options.maxTokens,streamed:!!options.onText})
  const tokens=Math.ceil(prompt.length/4),max=options.maxTokens??256
  if(tokens+max>2048)throw new ContextOverflowError(tokens,max,2048)
  options.onText?.('final');return 'summary of '+prompt.length
 })
 const long=('Local inference keeps data on the device and avoids network calls. ').repeat(300)
 const streamed=[]
 const result=await ai.summarize(long,{onText:c=>streamed.push(c)})
 assert.match(result,/^summary of/)
 const parts=calls.filter(c=>c.maxTokens===200)
 assert.ok(parts.length>1);assert.ok(parts.every(c=>!c.streamed&&Math.ceil(c.len/4)+200<=2048))
 assert.deepEqual(streamed,['final'])
})

test('long translations are split so neither context nor maxTokens truncates them',async t=>{
 const seen=[]
 const {ai,calls}=await engine(t,async(_p,prompt,options)=>{seen.push({prompt,maxTokens:options.maxTokens});return 'T('+prompt.length+')'})
 const para='This sentence is going to be translated into another language. '.repeat(30).trim()
 const text=para+'\n\n'+para
 const out=await ai.translate(text,{to:'French'})
 assert.ok(seen.length>=4);assert.ok(seen.every(s=>s.prompt.length<=1200+200&&s.maxTokens>=256))
 assert.match(out,/\n\n/)
 const specialized=await ai.translate(text,{from:'en',to:'fr'})
 assert.ok(calls.filter(c=>c==='translate').length>=8);assert.match(specialized,/\n\n/)
})

test('download progress is printed only for interactive terminals and can be silenced',()=>{
 const tty=process.stderr.isTTY
 try{
  process.stderr.isTTY=true
  assert.equal(typeof new LocalAIFor().store.onProgress,'function')
  assert.equal(new LocalAIFor({quiet:true}).store.onProgress,undefined)
  process.stderr.isTTY=false
  assert.equal(new LocalAIFor().store.onProgress,undefined)
 }finally{process.stderr.isTTY=tty}
})
function LocalAIFor(options={}){return new BuiltinAI({backend:{async generate(){return ''},async close(){}},...options})}

test('deterministic defaults, translation instruction in the user turn, typed closed error',async t=>{
 const seen=[]
 const {ai}=await engine(t,async(_p,prompt,options)=>{seen.push({prompt,options});return options.schema?'{"a":1}':'ok'})
 await ai.translate('Hello',{to:'German'})
 assert.match(seen[0].prompt,/^Translate the following text into German\./);assert.match(seen[0].prompt,/Hello$/);assert.equal(seen[0].options.temperature,0)
 await ai.summarize('Some text.');assert.equal(seen[1].options.temperature,0)
 await ai.extract('x',{type:'object',properties:{a:{type:'integer'}},required:['a']});assert.equal(seen[2].options.temperature,0)
 await ai.summarize('Some text.',{temperature:0.7});assert.equal(seen[3].options.temperature,0.7)
 await ai.generate('hi');assert.equal(seen[4].options.temperature,undefined)
 await assert.rejects(ai.generate('hi',{maxTokens:'5'}),{name:'InvalidInputError'})
 await ai.close()
 await assert.rejects(ai.generate('hi'),{code:'BUILTIN_AI_CLOSED'})
})

test('generate and extract keep options.system when a history is passed too',()=>{
 const history=[{type:'user',text:'earlier'},{type:'model',response:['reply']}]
 assert.deepEqual(sessionHistory(history,'be brief'),[{type:'system',text:'be brief'},...history])
 const own=[{type:'system',text:'from history'},...history]
 assert.equal(sessionHistory(own,'be brief'),own)
 assert.equal(sessionHistory(history,undefined),history)
})
