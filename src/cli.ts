#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { readFile, writeFile } from 'node:fs/promises'
import { encodeWav, routes, embeddingModels, defaultEmbeddingId, multilingualEmbeddingId, visionModels, runtimeStatus, VerifiedStore, manifests, checkAsset } from './index.js'
import { join, resolve } from 'node:path'
import {speakerManifest} from './verified.js'
import { serve } from './server.js'
import { readIndexJSON } from './semantic.js'
import { requireRuntime } from './runtime.js'
import { BuiltinAI, models, calculate, ContextOverflowError } from './index.js'
import type { Message, Performance, Task, RoutingPolicy, RoutingGoal, GenerationTask, TaskDownloadProgress } from './index.js'

const help = `builtin-ai — AI as a native dependency
Usage:
  builtin-ai generate "What is AI?"
  builtin-ai chat ["system prompt"]  interactive conversation (/reset, /exit)
  builtin-ai calculate "12.5 * (3 + 1)"
  builtin-ai summarize --file notes.txt
  builtin-ai translate --to fr "Hello!"
  builtin-ai pull                  download the default chat model
  builtin-ai pull --task embed     download one task model
  builtin-ai verify [--json]
  builtin-ai route --routing measured --generation-task extract
  builtin-ai doctor
  builtin-ai models
  builtin-ai embed "hello"
  builtin-ai index --file documents.json --output index.json
  builtin-ai search --file index.json --limit 5 "your query"
  builtin-ai ask --file index.json "your question"
  builtin-ai classify --labels work,personal "Team meeting"
  builtin-ai describe --file image.jpg
  builtin-ai transcribe --file recording.wav
  builtin-ai extract --schema schema.json "text"
  builtin-ai speak --speaker speaker.bin --output speech.wav "text"
  builtin-ai serve --port 11435 [--allow-origin http://localhost:5173]
Options:
  --performance auto|fast|balanced|quality   (auto = fast, ~0.5 GB model)
  --routing legacy|measured
  --routing-goal accuracy|latency|memory
  --min-calibration-accuracy N  fraction 0–1
  --max-model-bytes N  pinned weight-size ceiling for measured auto
  --generation-task generate|extract  for route or pull
  --model /path/to/model.gguf
  --offline       never download a model
  --gpu           enable optional hardware acceleration
  --low-memory    keep only one model loaded (slower when mixing tasks)
  --file PATH     read text from a file
  --to LANGUAGE   translation target (name or code, e.g. French or fr)
  --max-tokens N  maximum generated tokens (default 256)
  --from LANGUAGE  use specialized translation from this language
  --specialized    use task-specific summarization/translation
  --task-model ID  override the ONNX model
  --allow-unverified-model  explicitly trust a custom model without a built-in manifest
  --task TASK      prefetch one ONNX task
  --threads N      ONNX CPU threads
  --generation-threads N  native generation context CPU thread preference
  --labels A,B     classification candidates
  --hypothesis-template TEXT  optional classification template with one {}
  --schema PATH    JSON schema for extract
  --speaker PATH   optional 512 float32 speaker embeddings for SpeechT5
  --output PATH    speech WAV or index file path
  --limit N        maximum semantic search hits
  --port PORT      loopback server port
  --allow-origin URL  allow a browser origin to call the server (repeatable)
  --json           machine-readable output for verify
  --version, -v
  --help, -h
Environment:
  BUILTIN_AI_CACHE_DIR      model cache (default ~/.cache/builtin-ai)
  BUILTIN_AI_OFFLINE=1      same as --offline
  BUILTIN_AI_SERVER_TOKEN   require this bearer token in serve
`
const optionSpec={
  performance:{type:'string'},routing:{type:'string'},'routing-goal':{type:'string'},'min-calibration-accuracy':{type:'string'},'max-model-bytes':{type:'string'},'generation-task':{type:'string'},model:{type:'string'},offline:{type:'boolean'},gpu:{type:'boolean'},'low-memory':{type:'boolean'},file:{type:'string'},to:{type:'string'},'max-tokens':{type:'string'},help:{type:'boolean',short:'h'},version:{type:'boolean',short:'v'},from:{type:'string'},specialized:{type:'boolean'},'task-model':{type:'string'},labels:{type:'string'},'hypothesis-template':{type:'string'},schema:{type:'string'},speaker:{type:'string'},output:{type:'string'},port:{type:'string'},task:{type:'string'},threads:{type:'string'},'generation-threads':{type:'string'},limit:{type:'string'},'allow-unverified-model':{type:'boolean'},'allow-origin':{type:'string',multiple:true},json:{type:'boolean'}
} as const
const commands=['chat','generate','calculate','summarize','translate','pull','models','embed','classify','describe','transcribe','extract','speak','serve','verify','doctor','index','search','ask','route']
const textCommands=new Set(['generate','summarize','translate','embed','classify','extract','speak'])
function distance(a:string,b:string){
  const row=Array.from({length:b.length+1},(_,i)=>i)
  for(let i=1;i<=a.length;i++){let prev=row[0];row[0]=i;for(let j=1;j<=b.length;j++){const temp=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=temp}}
  return row[b.length]
}
function suggest(input:string,candidates:string[]){
  const best=candidates.map(c=>({c,d:distance(input,c)})).sort((x,y)=>x.d-y.d)[0]
  return best&&best.d<=Math.max(2,Math.floor(input.length/3))?best.c:undefined
}
function parse(){
  try{return parseArgs({allowPositionals:true,options:optionSpec})}
  catch(e){
    const error=e as NodeJS.ErrnoException
    const flag=/'(-{1,2}[^']+)'/.exec(error.message)?.[1]
    if(error.code==='ERR_PARSE_ARGS_UNKNOWN_OPTION'&&flag){
      if(/^-\d/.test(flag))throw new Error('Negative numbers must follow "--", e.g. builtin-ai calculate -- "-2.5 * 4"')
      const close=suggest(flag.replace(/^-+/,''),Object.keys(optionSpec))
      throw new Error('Unknown option '+flag+(close?'; did you mean --'+close+'?':'. Run builtin-ai --help for the list of options.'))
    }
    throw e
  }
}
function number(value:string|undefined,name:string){
  if(value===undefined)return undefined
  const n=Number(value)
  if(!value.trim()||!Number.isFinite(n))throw new Error('--'+name+' must be a number, got "'+value+'"')
  return n
}
async function main(){
  const {values, positionals} = parse()
  const [command, ...args] = positionals
  if(values.version){console.log(JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version);return}
  if (!command || values.help) {console.log(help);return}
  if(!commands.includes(command)){const close=suggest(command,commands);throw new Error('Unknown command: '+command+(close?'; did you mean '+close+'?':'. Run builtin-ai --help for the list of commands.'))}
  if(command==='calculate'){
    if(values.file)throw new Error('calculate accepts an explicit expression, not --file')
    console.log(JSON.stringify(calculate(args.join(' '))));return
  }
  if(textCommands.has(command)&&!values.file&&!args.join(' ').trim())throw new Error('No input text. Pass it as an argument, e.g. builtin-ai '+command+' "your text", or use --file PATH')
  const tty=process.stderr.isTTY
  const shown=new Map<string,number>()
  // Redraw a single line on terminals; print at most every 10% when output is redirected to a file or CI log.
  const progress=(label:string,loaded:number,total:number)=>{
    const pct=Math.min(100,Math.floor(loaded/total*100)),last=shown.get(label)
    if(tty){if(last===pct)return;shown.set(label,pct);process.stderr.write('\rDownloading '+label+': '+pct+'%   '+(pct===100?'\n':''))}
    else if(last===undefined||pct>=last+10||(pct===100&&last!==100)){shown.set(label,pct);process.stderr.write('Downloading '+label+': '+pct+'%\n')}
  }
  const engine = new BuiltinAI({performance:values.performance as Performance | undefined,routing:values.routing as RoutingPolicy|undefined,routingGoal:values['routing-goal'] as RoutingGoal|undefined,minCalibrationAccuracy:number(values['min-calibration-accuracy'],'min-calibration-accuracy'),maxModelBytes:number(values['max-model-bytes'],'max-model-bytes'), modelPath:values.model, offline:values.offline, gpu:values.gpu, lowMemory:values['low-memory'],threads:number(values.threads,'threads'),generationThreads:number(values['generation-threads'],'generation-threads'),
    // Only files that were actually downloaded produce progress; cached models stay silent.
    onTaskDownloadProgress:(event:TaskDownloadProgress)=>{if(event.status==='downloading'&&'model' in event&&event.total)progress(event.model+'/'+event.file,event.loaded??0,event.total)},
    onDownloadProgress: ({downloaded,total,model}) => progress(model,downloaded,total)})
  const specialized=values.specialized||!engine.capabilities.generation
  const controller = new AbortController()
  const stop = () => controller.abort()
  process.once('SIGINT', stop)
  try {
    if(command==='route'){requireRuntime('llama');console.log(JSON.stringify(await engine.planGeneration(values['generation-task'] as GenerationTask|undefined,controller.signal),null,2));return}
    if(command==='doctor'){console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,cacheDir:engine.store.directory,offline:engine.store.offline,runtimes:runtimeStatus(),note:'Module resolution only; run inference to verify native binaries and model availability.'},null,2));return}
    if (command === 'models') {
      for (const model of Object.values(models)) console.log(model.id + ' — ' + Math.round(model.approximateBytes/1e6)+' MB — '+ (await engine.store.cached(model) ? 'cached' : 'not downloaded'))
      for(const [task,route] of Object.entries(routes))console.log(task+' — '+route.model)
      console.log('describe (opt-in) — '+visionModels.detailed)
      return
    }
    if(command==='serve'){
      const instance=await serve({engine,port:number(values.port,'port'),token:process.env.BUILTIN_AI_SERVER_TOKEN,allowedOrigins:values['allow-origin']})
      console.log(instance.url)
      if(!engine.store.offline)console.error('Models are downloaded in the background on first start; requests wait for them. Press Ctrl+C to stop.')
      await new Promise<void>(resolve=>controller.signal.addEventListener('abort',()=>resolve(),{once:true}));await instance.close();return
    }
    if(command==='chat'){await chat(engine,values['max-tokens']===undefined?undefined:number(values['max-tokens'],'max-tokens'),args.join(' ')||undefined);return}
    const taskOptions={signal:controller.signal,model:values['task-model'],allowUnverifiedModel:values['allow-unverified-model']}
    if(command==='verify'){
      const store=new VerifiedStore(join(engine.store.directory,'onnx'),true)
      const onnx=[]
      for(const model of Object.keys(manifests))onnx.push(await store.status(model,controller.signal))
      const gguf=await Promise.all(Object.values(models).map(async model=>({model:model.id,valid:await engine.store.cached(model)})))
      const speaker={valid:await checkAsset(join(store.directory,'speaker_embeddings.bin'),speakerManifest.asset,controller.signal)}
      if(values.json){console.log(JSON.stringify({gguf,onnx,speaker},null,2));return}
      // A model with no valid file was simply never downloaded; only a partial set suggests corruption.
      const state=(valid:number,total:number)=>valid===total?'ok':valid===0?'not downloaded':'INCOMPLETE OR CORRUPT ('+valid+'/'+total+' files valid)'
      console.log('Cache: '+engine.store.directory)
      for(const g of gguf)console.log('  '+g.model.padEnd(48)+(g.valid?'ok':'not downloaded'))
      for(const m of onnx)console.log('  '+m.model.padEnd(48)+state(m.files.filter(f=>f.valid).length,m.files.length))
      console.log('  '+'default speaker embedding'.padEnd(48)+(speaker.valid?'ok':'not downloaded'))
      if(onnx.some(m=>m.files.some(f=>f.valid)&&!m.complete))process.exitCode=1
      return
    }
    if (command === 'pull') {
      if(values.task){if(!Object.hasOwn(routes,values.task))throw new Error('Unknown task "'+values.task+'"; use one of: '+Object.keys(routes).join(', '));console.log(await engine.prepareTask(values.task as Task,{...taskOptions,from:values.from,to:values.to}))}
      else {requireRuntime('llama');console.log(await engine.prepare(controller.signal,values['generation-task'] as GenerationTask|undefined))}
      return
    }
    if(command==='index'||command==='search'||command==='ask'){
      requireRuntime('onnx')
      if(!values.file)throw Error('--file is required')
      if(values['allow-unverified-model']||values['task-model']!==undefined&&!Object.values(embeddingModels).includes(values['task-model']))throw Error('Index CLI requires a pinned embedding model')
      const embeddingId=values['task-model']===embeddingModels.multilingual?multilingualEmbeddingId:defaultEmbeddingId
      if(command==='index'){
        if(!values.output)throw Error('--output is required')
        if(resolve(values.output)===resolve(values.file))throw Error('Index output must differ from document input')
        const index=engine.createIndex({embeddingId})
        await index.upsert(await readIndexJSON(values.file) as import('./semantic.js').Document[],controller.signal)
        await index.save(values.output);console.log(JSON.stringify(index.stats));return
      }
      if(Array.isArray(await readIndexJSON(values.file)))throw Error(values.file+' looks like a documents file. Build an index first: builtin-ai index --file '+values.file+' --output index.json')
      const index=await engine.openIndex(values.file,{embeddingId})
      if(!args.join(' ').trim())throw Error('No query. Pass it as an argument, e.g. builtin-ai '+command+' --file '+values.file+' "your question"')
      if(command==='ask'){console.log(JSON.stringify(await engine.ask(index,args.join(' '),{limit:number(values.limit,'limit'),signal:controller.signal}),null,2));return}
      console.log(JSON.stringify(await index.search(args.join(' '),{limit:number(values.limit,'limit'),signal:controller.signal}),null,2));return
    }
    if(command==='describe'||command==='transcribe'){
      if(!values.file)throw new Error('--file is required, e.g. builtin-ai '+command+' --file '+(command==='describe'?'photo.jpg':'recording.wav'))
      console.log(command==='describe'?await engine.describe(values.file,taskOptions):await engine.transcribe(values.file,taskOptions));return
    }
    const prompt = values.file ? await readFile(values.file,'utf8') : args.join(' ')
    if(command==='embed'){console.log(JSON.stringify(await engine.embed(prompt,taskOptions)));return}
    if(command==='classify'){if(!values.labels)throw new Error('--labels is required, e.g. --labels work,personal');console.log(JSON.stringify(await engine.classify(prompt,values.labels.split(',').map(x=>x.trim()),{...taskOptions,hypothesisTemplate:values['hypothesis-template']})));return}
    if(command==='extract'){if(!values.schema)throw new Error('--schema PATH is required (a JSON schema file)');console.log(JSON.stringify(await engine.extract(prompt,JSON.parse(await readFile(values.schema,'utf8')),{signal:controller.signal,maxTokens:number(values['max-tokens'],'max-tokens')}),null,2));return}
    if(command==='speak'){
      if(!values.output)throw new Error('--output PATH is required, e.g. --output speech.wav')
      let speakerEmbeddings:Float32Array|undefined
      if(values.speaker){const b=await readFile(values.speaker);if(b.length%4)throw new Error('Invalid speaker file');speakerEmbeddings=new Float32Array(b.length/4);for(let i=0;i<speakerEmbeddings.length;i++)speakerEmbeddings[i]=b.readFloatLE(i*4)}
      const speech=await engine.speak(prompt,{...taskOptions,speakerEmbeddings});await writeFile(values.output,encodeWav(speech.audio,speech.sampleRate));console.log(values.output);return
    }
    let finish:string|undefined
    const generation = {signal:controller.signal,maxTokens:number(values['max-tokens'],'max-tokens'),onText:(chunk:string)=>process.stdout.write(chunk),onComplete:({finishReason}:{finishReason:string})=>{finish=finishReason}}
    if (command === 'translate') {
      if (!values.to) throw new Error('--to is required, e.g. --to fr')
      if(!engine.capabilities.generation&&!values.from)throw new Error('--from is required without the generation runtime')
      const result=await engine.translate(prompt,{...generation,...taskOptions,to:values.to,from:values.from,strategy:specialized?'specialized':undefined});if(specialized||values.from||values['task-model'])process.stdout.write(result)
    } else if (command === 'summarize') {const result=await engine.summarize(prompt,{...generation,...taskOptions,strategy:specialized?'specialized':undefined});if(specialized||values['task-model'])process.stdout.write(result)}
    else await engine.generate(prompt,generation)
    process.stdout.write('\n')
    if(finish==='length')console.error('[output stopped at the --max-tokens limit ('+(generation.maxTokens??256)+'); raise it for longer answers]')
  } finally {process.removeListener('SIGINT',stop);await engine.close()}
}
/** Interactive multi-turn chat; the oldest turns are dropped when the conversation outgrows the context. */
async function chat(engine:BuiltinAI,maxTokens:number|undefined,system:string|undefined){
  const {createInterface}=await import('node:readline')
  const rl=createInterface({input:process.stdin,output:process.stdout,terminal:process.stdin.isTTY})
  const history:Message[]=system?[{role:'system',content:system}]:[]
  if(process.stdin.isTTY)console.log('Chatting with the local model. /reset clears the conversation, /exit or Ctrl+D quits.')
  let current:AbortController|undefined
  // Ctrl+C stops the answer being generated; a second Ctrl+C at the prompt quits.
  rl.on('SIGINT',()=>{if(current)current.abort();else rl.close()})
  rl.setPrompt('\n> ')
  const prompt=()=>{if(process.stdin.isTTY)rl.prompt()}
  prompt()
  try{
    // Iterating (rather than question()) buffers piped input, so scripted conversations keep every line.
    for await(const raw of rl){
      const line=raw.trim()
      if(!line){prompt();continue}
      if(line==='/exit'||line==='/quit')break
      if(line==='/reset'){history.splice(system?1:0);console.log('(conversation cleared)');prompt();continue}
      history.push({role:'user',content:line})
      current=new AbortController()
      let answer=''
      for(;;){
        try{
          answer=await engine.chat(history,{maxTokens,signal:current.signal,onText:chunk=>process.stdout.write(chunk)})
          break
        }catch(e){
          const first=history.findIndex(m=>m.role!=='system')
          if(e instanceof ContextOverflowError&&first>=0&&history.length-first>2){history.splice(first,2);continue}
          if(current.signal.aborted){answer='';break}
          history.pop();throw e
        }
      }
      current=undefined
      process.stdout.write('\n')
      if(answer)history.push({role:'assistant',content:answer});else history.pop()
      prompt()
    }
  }finally{rl.close()}
}
main().catch(error=>{console.error(error instanceof Error ? error.message : String(error));process.exitCode=1})
