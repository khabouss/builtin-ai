export { calculate, createCalculatorTool, CalculationError, calculatorLimits } from './calculator.js'
export type { CalculationResult } from './calculator.js'
import { modelEvidence, rankMeasuredModels, validateGenerationTask } from './routing.js'
import type { RoutingPolicy, RoutingGoal, GenerationTask, GenerationPlan } from './routing.js'
export type { RoutingPolicy, RoutingGoal, GenerationTask, GenerationPlan, RoutingEvidence } from './routing.js'
export { rankMeasuredModels } from './routing.js'
import { validateAsk, groundAnswer } from './qa.js'
import type { AskOptions, GroundedAnswer } from './qa.js'
export type { AskOptions, GroundedAnswer, AnswerSource } from './qa.js'
import { prepareLabelRanking, rankLabelVectors, copySemanticLabels, prepareLabelVectorRanker, copyExampleLabels, exampleCentroid } from './label-ranking.js'
import type { SemanticLabel, SemanticLabelMatch, PreparedLabelRanker, ExampleLabel } from './label-ranking.js'
export type { SemanticLabel, SemanticLabelMatch, PreparedLabelRanker, ExampleLabel } from './label-ranking.js'
import { SemanticIndex, defaultEmbeddingId, multilingualEmbeddingId } from './semantic.js'
import type { IndexOptions } from './semantic.js'
export { SemanticIndex, defaultEmbeddingId, multilingualEmbeddingId, chunkDocument } from './semantic.js'
export type { Document, Chunk, SearchHit, SearchOptions, IndexOptions, Embedder } from './semantic.js'
import { requireRuntime, runtimeAvailable } from './runtime.js'
export { RuntimeUnavailableError, runtimeStatus } from './runtime.js'
import { InferenceQueue } from './queue.js'
export { QueueFullError } from './queue.js'
import { LlamaBackend, defaultMaxTokens } from './backend.js'
import type { Backend, GenerateOptions } from './backend.js'
import { ModelStore, selectModel, cacheDirectory, availableModelRam, models } from './models.js'
import type { DownloadProgress, Performance, Model } from './models.js'
import { OnnxBackend, routes, embeddingModels, decodeWav, translationModel, languageCode, m2m100Languages } from './tasks.js'
import type { Task, TaskBackend, TaskOptions, ClassificationOptions, Classification, Speech, TaskDownloadProgress } from './tasks.js'
import { assertText, assertOptions, assertLocalFile, rejectMisspelledOptions } from './validate.js'
import { InvalidInputError, ContextOverflowError, BuiltinAIError } from './errors.js'
export { BuiltinAIError, ContextOverflowError, ModelNotCachedError, InvalidInputError } from './errors.js'
import { parseStructured, validateSchema } from './structured.js'
import type { Schema, SchemaResult, Tool } from './structured.js'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ChatHistoryItem } from 'node-llama-cpp'
export { routes, embeddingModels, classificationModels, visionModels, translationRoutes, translationModel, encodeWav, decodeWav, OnnxBackend } from './tasks.js'
export { VerifiedStore, checkAsset } from './verified.js'
export { manifests } from './manifests.js'
export type { Task, TaskOptions, TaskBackend, ClassificationOptions, Classification, Speech, Schema, SchemaResult, Tool, TaskDownloadProgress }
export type { AssetProgress } from './verified.js'
export interface Message {role:'system'|'user'|'assistant';content:string}
export interface SpecializedOptions extends TaskOptions { strategy?: 'generative' | 'specialized' }
export { models, selectModel, ModelStore } from './models.js'
export type { Model, Performance, DownloadProgress, GenerateOptions, Backend }
export type { GenerationMetadata } from './backend.js'
export interface BuiltinAIOptions {
  performance?: Performance
  /** Opt-in benchmark-informed generation/extraction selection. */
  routing?: RoutingPolicy
  /** Pinned weight-size ceiling for measured auto routing (not a RAM limit). */
  maxModelBytes?:number
  /** Rank eligible measured models by calibration accuracy, mean latency, or peak RSS. */
  routingGoal?:RoutingGoal
  /** Minimum calibration success fraction for measured routing, 0–1. Not a probability. */
  minCalibrationAccuracy?:number
  onRoute?:(plan:GenerationPlan)=>void
  modelPath?: string
  offline?: boolean
  gpu?: boolean
  contextSize?: number
  /** Optional ONNX intra-op CPU threads. */
  threads?: number
  /** Optional native generation context CPU thread preference; independent of ONNX threads. */
  generationThreads?: number
  /** Maximum waiting inference requests (default 32); active request is separate. */
  maxPending?: number
  cacheDir?: string
  onDownloadProgress?: (progress: DownloadProgress) => void
  /** Optional custom generation engine. */
  backend?: Backend
  taskBackend?: TaskBackend
  onTaskDownloadProgress?: (event: TaskDownloadProgress) => void
  /**
   * Keep at most one model loaded at a time (default false). Lowest RAM, but alternating
   * tasks such as embed → generate reload models on every switch, which is several times slower.
   */
  lowMemory?: boolean
  /**
   * Suppress the one-line download progress the SDK prints to an interactive terminal (stderr TTY)
   * when no progress callback is given. Never printed in non-interactive processes.
   */
  quiet?: boolean
}
const maxContextSize=131072
/** First-run downloads take minutes; without this an interactive script looks hung. */
function terminalProgress(){
  const shown=new Map<string,number>()
  return (label:string,loaded:number,total:number)=>{
    const pct=Math.min(100,Math.floor(loaded/Math.max(total,1)*100))
    if(shown.get(label)===pct)return
    shown.set(label,pct)
    process.stderr.write('\rbuiltin-ai: downloading '+label+' ('+Math.round(total/1e6)+' MB) '+pct+'%   '+(pct===100?'\n':''))
  }
}
export class BuiltinAI {
  readonly model: Model
  readonly store: ModelStore
  private readonly routingRam:number
  private backend: Backend
  private tasks: TaskBackend
  private activeRuntime?: "llama" | "onnx"
  private plugins = new Map<string, (input: unknown, engine: BuiltinAI)=>unknown|Promise<unknown>>()
  private queue: InferenceQueue
  private closed = false
  /** Aborts library-initiated work (prefetch downloads) when the engine closes. */
  private lifetime = new AbortController()
  private closePromise?: Promise<void>
  constructor(private readonly options: BuiltinAIOptions = {}) {
    assertOptions(options)
    const contextSize = options.contextSize ?? 2048
    if (!Number.isSafeInteger(contextSize) || contextSize < 256 || contextSize > maxContextSize) throw new Error('contextSize must be an integer between 256 and '+maxContextSize)
    if(options.threads!==undefined&&(!Number.isSafeInteger(options.threads)||options.threads<1||options.threads>128))throw new Error('threads must be an integer 1–128')
    if(options.generationThreads!==undefined&&(!Number.isSafeInteger(options.generationThreads)||options.generationThreads<1||options.generationThreads>128))throw new Error('generationThreads must be an integer 1–128')
    if(options.routing!==undefined&&!['legacy','measured'].includes(options.routing))throw Error('Invalid routing policy')
    const measuredOnly=['maxModelBytes','routingGoal','minCalibrationAccuracy'].filter(k=>options[k as keyof BuiltinAIOptions]!==undefined)
    if(measuredOnly.length){
      const names=measuredOnly.join(', ')
      if(options.routing!=='measured')throw Error(names+' requires routing: "measured"')
      if(options.performance!==undefined&&options.performance!=='auto')throw Error(names+' only applies with performance "auto", not "'+options.performance+'"')
      if(options.modelPath)throw Error(names+' cannot be combined with modelPath')
    }
    if(options.maxModelBytes!==undefined&&(!Number.isSafeInteger(options.maxModelBytes)||options.maxModelBytes<=0))throw Error('maxModelBytes must be a positive integer')
    if(options.routingGoal!==undefined&&!['accuracy','latency','memory'].includes(options.routingGoal))throw Error('Invalid routing goal')
    if(options.minCalibrationAccuracy!==undefined&&(!Number.isFinite(options.minCalibrationAccuracy)||options.minCalibrationAccuracy<0||options.minCalibrationAccuracy>1))throw Error('Invalid calibration accuracy floor')
    this.routingRam=availableModelRam()
    this.queue = new InferenceQueue(options.maxPending ?? 32)
    this.model = selectModel(options.performance,this.routingRam)
    const show=!options.quiet&&process.stderr.isTTY?terminalProgress():undefined
    const onDownloadProgress=options.onDownloadProgress??(show&&(({model,downloaded,total}:DownloadProgress)=>show(model,downloaded,total)))
    const onTaskDownloadProgress=options.onTaskDownloadProgress??(show&&((event:TaskDownloadProgress)=>{if(event.status==='downloading'&&'model' in event&&event.total)show(event.model+'/'+event.file,event.loaded??0,event.total)}))
    this.store = new ModelStore(options.cacheDir ?? cacheDirectory(), options.offline ?? process.env.BUILTIN_AI_OFFLINE === '1', onDownloadProgress||undefined)
    this.backend = options.backend ?? new LlamaBackend(options.gpu ?? false, options.contextSize,this.store.offline,options.generationThreads)
    this.tasks = options.taskBackend ?? new OnnxBackend(join(this.store.directory,"onnx"),this.store.offline,onTaskDownloadProgress||undefined,options.threads,options.lowMemory?1:4)
  }
  get capabilities(){return {generation:!(this.backend instanceof LlamaBackend)||runtimeAvailable('llama'),tasks:!(this.tasks instanceof OnnxBackend)||runtimeAvailable('onnx')}}
  get queueStats(){return this.queue.stats}
  async prepareTask(task:Task,options:TaskOptions & {from?:string;to?:string}={}){
    if(this.closed)throw closedError()
    if(!Object.hasOwn(routes,task))throw new Error('Unknown task')
    if(!(this.tasks instanceof OnnxBackend))throw new Error('prepareTask requires the built-in ONNX backend')
    requireRuntime('onnx')
    const selected=task==='translate'&&options.to&&!options.model?{...options,model:translationModel(options.from??'en',options.to)}:options
    const result=await this.tasks.prepare(task,selected)
    if(task==='speak'&&(!options.model||options.model.toLowerCase().includes('speecht5'))){await this.tasks.verified.prepare('Xenova/speecht5_hifigan',options.signal);await this.tasks.verified.speaker(options.signal)}
    return result
  }
  /** Inspect the decision without downloading or loading model weights. Offline auto checks verified cache availability. */
  async planGeneration(task:GenerationTask='generate',signal?:AbortSignal):Promise<GenerationPlan>{
    if(this.closed)throw closedError()
    return this.planGenerationInternal(task,signal)
  }
  // Already accepted jobs drain during close; public planning rejects new work.
  private async planGenerationInternal(task:GenerationTask,signal?:AbortSignal):Promise<GenerationPlan>{
    validateGenerationTask(task);signal?.throwIfAborted()
    const make=(model:Model,reason:GenerationPlan['reason']):GenerationPlan=>({task,modelId:model.id,reason,weightBytes:model.approximateBytes,evidence:modelEvidence(model,task)})
    if(this.options.modelPath)return {task,modelId:'custom',reason:'explicit-path',weightBytes:null,evidence:null,path:this.options.modelPath}
    if(this.options.performance&&this.options.performance!=='auto')return make(this.model,'explicit-profile')
    if(this.options.routing!=='measured'){
      // Offline auto can reuse the smaller verified cache rather than trying
      // to fetch an absent medium model. Explicit performance/path overrides
      // above are never silently changed, and there is no upward fallback.
      if(this.store.offline&&this.model.id===models.medium.id&&
        !await this.store.cached(this.model,signal)&&await this.store.cached(models.small,signal))
        return make(models.small,'offline-fallback')
      return make(this.model,'legacy-profile')
    }
    const ranked=rankMeasuredModels(task,this.routingRam,this.options.maxModelBytes,this.options.routingGoal,this.options.minCalibrationAccuracy)
    if(!ranked.length)throw Error('No measured model fits the available RAM estimate, model byte budget and calibration accuracy floor')
    if(!this.store.offline)return make(ranked[0],'measured')
    for(let i=0;i<ranked.length;i++){
      if(await this.store.cached(ranked[i],signal))return make(ranked[i],i?'offline-fallback':'measured')
    }
    throw Error('No eligible verified model is cached; offline mode forbids downloading')
  }
  async prepare(signal?:AbortSignal,task:GenerationTask='generate'){
    const plan=await this.planGeneration(task,signal)
    return this.preparePlan(plan,signal)
  }
  /**
   * Download (and verify) the models a workload needs ahead of time, e.g. before serving requests.
   * 'generate' fetches the planned GGUF; 'embed' fetches the built-in embedding model. Unavailable runtimes are skipped.
   */
  async prefetch(kind:'generate'|'embed',callerSignal?:AbortSignal):Promise<void>{
    if(this.closed)throw closedError()
    const signal=callerSignal?AbortSignal.any([callerSignal,this.lifetime.signal]):this.lifetime.signal
    if(kind==='generate'){
      if(this.backend instanceof LlamaBackend&&!runtimeAvailable('llama'))return
      await this.prepare(signal)
      // Measured routing can pick a different model for schema-constrained requests.
      if(this.options.routing==='measured')await this.prepare(signal,'extract')
    }else if(this.tasks instanceof OnnxBackend&&runtimeAvailable('onnx'))await this.prepareTask('embed',{signal})
  }
  private async preparePlan(plan:GenerationPlan,signal?:AbortSignal){
    signal?.throwIfAborted()
    if(plan.path)return this.store.local(plan.path)
    const model=Object.values(models).find(m=>m.id===plan.modelId)
    if(!model)throw Error('Unknown model in routing plan')
    return this.store.get(model,signal)
  }
  generate(prompt: string, options: GenerateOptions = {}): Promise<string> {
    if (this.closed) return Promise.reject(closedError())
    try{assertText(prompt,'Prompt');assertOptions(options);rejectMisspelledOptions(options)}catch(e){return Promise.reject(e)}
    if (options.maxTokens !== undefined && (!Number.isSafeInteger(options.maxTokens) || options.maxTokens < 1)) return Promise.reject(new InvalidInputError('maxTokens must be a positive integer'))
    if (options.temperature !== undefined && (!Number.isFinite(options.temperature) || options.temperature < 0)) return Promise.reject(new InvalidInputError('temperature must be a non-negative number'))
    const sampling=([['topP',0,1],['frequencyPenalty',0,2],['presencePenalty',0,2]] as const).find(([k,min,max])=>options[k]!==undefined&&(!Number.isFinite(options[k])||options[k]!<min||options[k]!>max))
    if(sampling)return Promise.reject(new InvalidInputError(sampling[0]+' must be a number between '+sampling[1]+' and '+sampling[2]))
    if(options.seed!==undefined&&!Number.isSafeInteger(options.seed))return Promise.reject(new InvalidInputError('seed must be an integer'))
    if(options.stop!==undefined&&(!Array.isArray(options.stop)||options.stop.length>8||options.stop.some(x=>typeof x!=='string'||!x)))return Promise.reject(new InvalidInputError('stop must be an array of up to 8 non-empty strings'))
    if(options.grammar!==undefined&&(typeof options.grammar!=='string'||!options.grammar.trim()||options.grammar.length>16384))return Promise.reject(new InvalidInputError('grammar must be a non-empty GBNF string of at most 16384 characters'))
    return this.queue.enqueue(async () => {
      options.signal?.throwIfAborted()
      if(this.backend instanceof LlamaBackend)requireRuntime('llama')
      await this.activate("llama")
      options.signal?.throwIfAborted()
      const plan=await this.planGenerationInternal(options.schema?'extract':'generate',options.signal)
      this.options.onRoute?.({...plan,evidence:plan.evidence?{...plan.evidence}:null})
      const path = await this.preparePlan(plan,options.signal)
      options.signal?.throwIfAborted()
      const response=await this.backend.generate(path, prompt, options)
      options.signal?.throwIfAborted()
      return response
    }, options.signal)
  }
  /** Outputs text chunks as they are generated; closes the request when iteration stops. */
  async *stream(prompt: string, options: Omit<GenerateOptions,'onText'> = {}): AsyncGenerator<string> {
    const controller = new AbortController()
    const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal
    const chunks: string[] = []
    let done = false
    let failure: unknown
    let failed = false
    let wake: (() => void) | undefined
    const notify = () => { wake?.(); wake = undefined }
    const task = this.generate(prompt, {...options, signal, onText: chunk => {chunks.push(chunk); notify()}})
      .catch(e => {failure = e; failed = true})
      .finally(() => {done = true; notify()})
    try {
      while (!done || chunks.length) {
        if (chunks.length) yield chunks.shift()!
        else await new Promise<void>(resolve => {wake = resolve})
      }
      if (failed) throw failure
    } finally { controller.abort(); await task }
  }
  private async activate(runtime: 'llama'|'onnx') {
    // In low-memory mode, avoid retaining both large model families in RAM.
    if(this.options.lowMemory && this.activeRuntime && this.activeRuntime!==runtime){
      if(this.activeRuntime==='llama')await this.backend.close()
      else await this.tasks.close()
    }
    this.activeRuntime=runtime
  }
  private task<T>(task:Task,input:unknown,parameters:Record<string,unknown>,options:TaskOptions,transform:(value:unknown)=>T):Promise<T>{
    if(this.closed)return Promise.reject(closedError())
    return this.queue.enqueue(async()=>{
      options.signal?.throwIfAborted()
      if(this.tasks instanceof OnnxBackend)requireRuntime('onnx')
      await this.activate('onnx')
      options.signal?.throwIfAborted()
      const value=await this.tasks.run(task,input,parameters,options)
      options.signal?.throwIfAborted()
      return transform(value)
    }, options.signal)
  }
  private indexOptions(options:IndexOptions){
    if(!(this.tasks instanceof OnnxBackend)&&!options.embeddingId)throw Error('Custom task backend requires explicit embeddingId')
    if(this.tasks instanceof OnnxBackend&&options.embeddingId!==undefined&&options.embeddingId!==defaultEmbeddingId&&options.embeddingId!==multilingualEmbeddingId)throw Error('Built-in index uses a pinned embedding identity; use SemanticIndex directly for custom models')
    return {...options,embeddingId:options.embeddingId??defaultEmbeddingId}
  }
  private indexEmbedder(embeddingId:string){
    // A custom backend retains its existing caller-defined identity contract.
    const model=this.tasks instanceof OnnxBackend&&embeddingId===multilingualEmbeddingId?embeddingModels.multilingual:undefined
    return (texts:string[],signal?:AbortSignal)=>this.embedBatch(texts,model?{model,signal}:{signal})
  }
  createIndex(options:IndexOptions={}):SemanticIndex{
    if(this.closed)throw closedError()
    const fixed=this.indexOptions(options)
    return new SemanticIndex(this.indexEmbedder(fixed.embeddingId),fixed)
  }
  async openIndex(path:string,options:IndexOptions={}):Promise<SemanticIndex>{
    if(this.closed)return Promise.reject(closedError())
    const fixed=this.indexOptions(options)
    return SemanticIndex.load(path,this.indexEmbedder(fixed.embeddingId),fixed)
  }
  /** Extract a verbatim answer from locally retrieved chunks, or abstain. */
  async ask(index:SemanticIndex,question:string,options:AskOptions={}):Promise<GroundedAnswer>{
    if(this.closed)throw closedError()
    const {limit,minScore,minMargin}=validateAsk(question,options)
    options.signal?.throwIfAborted()
    const hits=await index.search(question,{limit,minScore,signal:options.signal})
    options.signal?.throwIfAborted()
    if(!hits.length)return {status:'insufficient_evidence',answer:null,sources:[],reason:'no_relevant_chunks'}
    return this.task('qa',{question,contexts:hits.map(h=>h.text)},{},options,value=>groundAnswer(hits,value,minMargin))
  }
  embed(text:string, options:TaskOptions={}):Promise<number[]>{
    try{assertText(text,'Text')}catch(e){return Promise.reject(e)}
    return this.embedBatch([text],options).then(rows=>rows[0])
  }
  embedBatch(texts:string[], options:TaskOptions={}):Promise<number[][]>{
    if(!Array.isArray(texts))return Promise.reject(new InvalidInputError('texts must be an array of strings'))
    if(!texts.length||texts.some(t=>typeof t!=='string'||!t.trim()))return Promise.reject(new InvalidInputError('Non-empty texts required'))
    return this.task('embed',texts,{pooling:'mean',normalize:true},options,value=>{
      const rows=(value as {tolist():unknown}).tolist()
      if(!Array.isArray(rows)||rows.length!==texts.length||rows.some(row=>!Array.isArray(row)||!row.length||row.some(n=>!Number.isFinite(n))))throw new Error('Invalid embedding output')
      return rows as number[][]
    })
  }
  /** Precompute label embeddings once for repeated queries with the same engine/model options. */
  async prepareLabelRanker(labels:SemanticLabel[],options:TaskOptions={}):Promise<PreparedLabelRanker>{
    const copied=copySemanticLabels(labels)
    const {signal,...embeddingOptions}=options
    // Copy only documented model options so a caller changing the options object cannot mix embeddings.
    const fixed={model:embeddingOptions.model,dtype:embeddingOptions.dtype,revision:embeddingOptions.revision,allowUnverifiedModel:embeddingOptions.allowUnverifiedModel}
    const vectors=await this.embedBatch(copied.map(l=>l.description),{...fixed,signal})
    signal?.throwIfAborted()
    return prepareLabelVectorRanker(copied,vectors,(texts,querySignal)=>this.embedBatch(texts,{...fixed,signal:querySignal}))
  }
  /** Prepare a local few-shot classifier from labeled examples without updating model weights. */
  async prepareExampleRanker(labels:ExampleLabel[],options:TaskOptions={}):Promise<PreparedLabelRanker>{
    const copied=copyExampleLabels(labels)
    const {signal,model,dtype,revision,allowUnverifiedModel}=options
    const fixed={model,dtype,revision,allowUnverifiedModel}
    const centroids:number[][]=[]
    for(const l of copied){
      signal?.throwIfAborted()
      const vectors=await this.embedBatch(l.examples,{...fixed,signal})
      signal?.throwIfAborted()
      centroids.push(exampleCentroid(vectors,l.examples.length))
    }
    return prepareLabelVectorRanker(copied.map(l=>({label:l.label})),centroids,(texts,querySignal)=>this.embedBatch(texts,{...fixed,signal:querySignal}))
  }
  /** Rank descriptive labels using the embedding runtime; similarity is not probability. */
  async rankLabels(text:string,labels:SemanticLabel[],options:TaskOptions={}):Promise<SemanticLabelMatch[]>{
    return (await this.rankLabelsBatch([text],labels,options))[0]
  }
  /** Embed a bounded text batch and all label descriptions once in a single task. */
  async rankLabelsBatch(texts:string[],labels:SemanticLabel[],options:TaskOptions={}):Promise<SemanticLabelMatch[][]>{
    const prepared=prepareLabelRanking(texts,labels)
    const vectors=await this.embedBatch(prepared.input,options)
    options.signal?.throwIfAborted()
    return rankLabelVectors(vectors,prepared.labels,prepared.queryCount)
  }
  classify(text:string, labels:string[],options:ClassificationOptions={}):Promise<Classification[]>{
    try{assertText(text,'Text')}catch(e){return Promise.reject(e)}
    if(!Array.isArray(labels)||labels.length<2||new Set(labels).size!==labels.length||labels.some(label=>typeof label!=='string'||!label.trim()))return Promise.reject(new InvalidInputError('labels must be an array of at least two distinct non-empty strings'))
    const template=options.hypothesisTemplate
    if(template!==undefined&&(typeof template!=='string'||template.length>512||template.split('{}').length!==2||!template.replace('{}','').trim()))return Promise.reject(new Error('hypothesisTemplate must contain exactly one {} label placeholder and contextual text (maximum 512 characters)'))
    return this.task('classify',text,{labels,...(template===undefined?{}:{hypothesis_template:template})},options,value=>{
      const result=value as {labels:string[];scores:number[]}
      if(!Array.isArray(result.labels)||!Array.isArray(result.scores)||result.labels.length!==result.scores.length||result.scores.some(n=>!Number.isFinite(n)))throw new Error('Invalid classification output')
      return result.labels.map((label,i)=>({label,score:result.scores[i]}))
    })
  }
  summarize(text:string, options:GenerateOptions & SpecializedOptions={}):Promise<string>{
    // Specialized models hallucinate fluent text for empty input, so validate before any model work.
    try{assertText(text,'Text');assertOptions(options);rejectMisspelledOptions(options);checkStrategy(options.strategy)}catch(e){return Promise.reject(e)}
    if(options.strategy==='specialized'||options.model)return this.summarizeSpecialized(text,options,0)
    return this.summarizeGenerative(text,options,0)
  }
  // DistilBART reads ~1024 tokens; longer input is summarized in parts, then the joined part summaries are summarized.
  private async summarizeSpecialized(text:string,options:GenerateOptions & SpecializedOptions,depth:number):Promise<string>{
    const run=(input:string)=>this.task('summarize',input,{max_new_tokens:options.maxTokens??128,min_length:0,min_new_tokens:0,num_beams:4,early_stopping:true,no_repeat_ngram_size:3},options,value=>firstText(value,'summary_text').trim())
    if(text.length<=specializedSummaryChars||depth>=3)return run(text)
    const parts=[]
    for(const chunk of textChunks(text,specializedSummaryChars))parts.push(await run(chunk.text))
    return this.summarizeSpecialized(parts.join('\n\n'),options,depth+1)
  }
  // Text that does not fit the context is summarized in parts sized from the measured token ratio, then the part summaries are combined.
  private async summarizeGenerative(text:string,options:GenerateOptions,depth:number):Promise<string>{
    const system=options.system??'Summarize the supplied text accurately and concisely. Return only the summary.'
    options={temperature:0,...options}
    try{return await this.generate(text,{...options,system})}
    catch(e){
      if(!(e instanceof ContextOverflowError)||depth>=3)throw e
      const usable=e.contextSize-partSummaryTokens-256
      if(usable<128)throw e
      const chars=Math.max(400,Math.floor(text.length/e.promptTokens*usable*0.85))
      const {onText:_onText,onComplete:_onComplete,...quiet}=options
      const parts=[]
      for(const chunk of textChunks(text,chars))parts.push(await this.generate(chunk.text,{...quiet,temperature:quiet.temperature??0,maxTokens:partSummaryTokens,system:'Summarize this part of a longer document accurately and concisely, keeping key facts, names and numbers. Return only the summary.'}))
      return this.summarizeGenerative(parts.join('\n\n'),options,depth+1)
    }
  }
  translate(text:string,options:GenerateOptions & SpecializedOptions & {to:string;from?:string}):Promise<string>{
    if(this.closed)return Promise.reject(closedError())
    try{
      assertText(text,'Text')
      if(options===undefined)throw new InvalidInputError('translate requires options with a target language, e.g. translate(text, {to: "fr"})')
      assertOptions(options);rejectMisspelledOptions(options);checkStrategy(options.strategy)
      assertText(options.to,'Target language (options.to)')
      if(options.from!==undefined)assertText(options.from,'Source language (options.from)')
    }catch(e){return Promise.reject(e)}
    const {to,from,...generation}=options
    if(options.signal?.aborted)return Promise.reject(options.signal.reason)
    if(options.strategy==='specialized'||options.model||(from && options.strategy!=='generative')){
      if(!from)return Promise.reject(new InvalidInputError('Specialized translation requires a source language (options.from); omit strategy to let the generative model detect it'))
      const source=languageCode(from),target=languageCode(to)
      if(source===target)return Promise.resolve(text)
      const model=options.model??translationModel(source,target)
      // Check language codes before downloading the ~1 GB multilingual model.
      if(model===routes.translate.model)for(const [name,code] of [[from,source],[to,target]])if(!m2m100Languages.has(code))return Promise.reject(new InvalidInputError('Unsupported language "'+name+'". Use a language name such as "Japanese" or an ISO 639-1 code such as "ja"'))
      // Translation models read a few hundred tokens and drop the rest, so translate sentence groups and rejoin them.
      const chunks=textChunks(text,specializedTranslationChars)
      return (async()=>{
        const parts=[]
        for(const chunk of chunks)parts.push(await this.task('translate',chunk.text,{src_lang:source,tgt_lang:target,max_new_tokens:options.maxTokens??256,num_beams:4,early_stopping:true},{...options,model},value=>firstText(value,'translation_text').trim()))
        return joinChunks(parts,chunks)
      })()
    }
    // Small models follow an instruction in the user turn far more reliably than one in the system prompt alone.
    const system=generation.system??'You are a professional translator. You always answer in '+to+'.'
    const instruct=(input:string)=>'Translate the following text into '+to+'. Preserve meaning and formatting. Return only the '+to+' translation.\n\n'+input
    generation.temperature??=0
    const chunks=textChunks(text,generativeTranslationChars)
    if(chunks.length===1)return this.generate(instruct(text),{...generation,system})
    // Long text: translate paragraph/sentence groups so neither the context nor maxTokens cuts the output short.
    // Output can need more tokens than the source (German, repetition), so allow about one token per source character.
    return (async()=>{
      const parts=[]
      for(const chunk of chunks){
        parts.push(await this.generate(instruct(chunk.text),{...generation,system,maxTokens:generation.maxTokens??Math.max(defaultMaxTokens,chunk.text.length)}))
        generation.onText?.(chunk.separator)
      }
      return joinChunks(parts,chunks)
    })()
  }
  async describe(image:string|Uint8Array,options:TaskOptions={}):Promise<string>{
    if(typeof image==='string')await assertLocalFile(image,'Image')
    else if(!(image instanceof Uint8Array)||!image.length)throw new InvalidInputError('Image must be a local file path or non-empty Uint8Array')
    return this.task('describe',image,{max_new_tokens:64},options,value=>firstText(value,'generated_text'))
  }
  async transcribe(audio:string|Float32Array,options:TaskOptions & {language?:string}={}):Promise<string>{
    if(this.closed)throw closedError()
    options.signal?.throwIfAborted()
    if(typeof audio==='string')await assertLocalFile(audio,'Audio file')
    const samples=typeof audio==='string'?decodeWav(await readFile(audio)):audio
    if(!(samples instanceof Float32Array)||!samples.length||samples.some(x=>!Number.isFinite(x)))throw new InvalidInputError('Audio must be a finite local WAV or 16 kHz mono Float32Array')
    if(samples.every(x=>x===0))return ''
    // The default multilingual Whisper falls back to English anyway; saying so explicitly avoids its console warning.
    const language=options.language??(options.model?undefined:'en')
    return this.task('transcribe',samples,{chunk_length_s:30,stride_length_s:5,...(language?{language}:{})},options,value=>{
      const text=(value as {text?:unknown}).text;if(typeof text!=='string')throw new Error('Invalid transcription output');return text.trim()
    })
  }
  async speak(text:string,options:TaskOptions & {speakerEmbeddings?:Float32Array}={}):Promise<Speech>{
    assertText(text,'Text')
    if(options.speakerEmbeddings&&(!(options.speakerEmbeddings instanceof Float32Array)||options.speakerEmbeddings.length!==512||options.speakerEmbeddings.some(x=>!Number.isFinite(x))))throw new InvalidInputError('Speaker embeddings must contain 512 finite float32 values')
    // SpeechT5 reads at most ~600 characters per pass and silently drops the rest, so synthesize sentence chunks and join them.
    const parts:Speech[]=[]
    for(const chunk of speechChunks(text)){
      parts.push(await this.task('speak',chunk,{speaker_embeddings:options.speakerEmbeddings},options,value=>{
        const result=value as {audio:Float32Array;sampling_rate:number}
        if(!(result.audio instanceof Float32Array)||!result.audio.length||!Number.isFinite(result.sampling_rate))throw new Error('Invalid speech output')
        return {audio:result.audio,sampleRate:result.sampling_rate}
      }))
    }
    if(parts.length===1)return parts[0]
    const sampleRate=parts[0].sampleRate,gap=Math.round(sampleRate*0.15)
    const audio=new Float32Array(parts.reduce((n,p)=>n+p.audio.length,0)+gap*(parts.length-1))
    let at=0
    for(const part of parts){audio.set(part.audio,at);at+=part.audio.length+gap}
    return {audio,sampleRate}
  }
  async extract<const S extends Schema>(text:string,schema:S,options:GenerateOptions={}):Promise<SchemaResult<S>>{
    validateSchema(schema)
    const answer=await this.generate(text,{temperature:0,...options,schema,system:options.system??'Return only JSON that matches the requested schema. Extract facts without inventing missing values.'})
    return parseStructured(answer,schema)
  }
  async call<const S extends Schema>(prompt:string,tool:Tool<S>,options:GenerateOptions={}):Promise<{name:string;arguments:SchemaResult<S>;result:unknown}>{
    // Only one caller-selected function; never executes arbitrary model-generated code.
    const args=await this.extract(prompt,tool.schema,{...options,...(tool.grammar!==undefined?{grammar:tool.grammar}:{}),system:'Generate arguments for '+tool.name+': '+tool.description+'. Return only the JSON arguments.'})
    options.signal?.throwIfAborted()
    return {name:tool.name,arguments:args,result:await tool.execute(args)}
  }
  chat(messages:Message[],options:GenerateOptions={}):Promise<string>{
    if(!Array.isArray(messages)||!messages.length||messages.some(m=>!m||!['system','user','assistant'].includes(m.role)||typeof m.content!=='string'))return Promise.reject(new InvalidInputError('messages must be an array of {role: "system"|"user"|"assistant", content: string}'))
    if(messages.at(-1)!.role!=='user')return Promise.reject(new InvalidInputError('Messages must end with a user message'))
    const history:ChatHistoryItem[]=messages.slice(0,-1).map(m=>m.role==='assistant'?{type:'model',response:[m.content]}:{type:m.role,text:m.content})
    if(options.system&&history.some(m=>m.type==='system'))return Promise.reject(new InvalidInputError('Pass the system prompt either as a system message or as options.system, not both'))
    if(options.system)history.unshift({type:'system',text:options.system})
    const {system:_system,...rest}=options
    return this.generate(messages.at(-1)!.content,{...rest,history:history.length?history:undefined})
  }
  register<T,R>(name:string,handler:(input:T,engine:BuiltinAI)=>R|Promise<R>):this{
    if(!/^[a-z][a-z0-9.-]*$/i.test(name)||this.plugins.has(name))throw new Error('Invalid or duplicate plugin name')
    this.plugins.set(name,handler as (input:unknown,engine:BuiltinAI)=>unknown|Promise<unknown>);return this
  }
  async run<T=unknown>(name:string,input:unknown):Promise<T>{
    if(this.closed)throw closedError()
    const plugin=this.plugins.get(name);if(!plugin)throw new Error('Unknown plugin: '+name)
    return await plugin(input,this) as T
  }
  close():Promise<void>{
    this.closed=true
    this.lifetime.abort(closedError())
    return this.closePromise??=this.queue.idle().then(async()=>{try{await this.backend.close()}finally{await this.tasks.close()}})
  }
}
function firstText(value:unknown,key:string):string{
  const x=(value as Record<string,unknown>[])[0]?.[key]
  if(typeof x!=='string')throw new Error('Invalid model output for '+key)
  return x
}
const speechChunkChars=400,specializedSummaryChars=3000,specializedTranslationChars=400,generativeTranslationChars=1200,partSummaryTokens=200
/** Split at sentence ends (or spaces, for very long sentences) into pieces SpeechT5 can read completely. */
export function speechChunks(text:string,max=speechChunkChars):string[]{
  return sentenceChunks(text.trim(),max)
}
function sentenceChunks(text:string,max:number):string[]{
  const chunks:string[]=[]
  let current=''
  for(const sentence of text.split(/(?<=[.!?;:。！？])\s+/)){
    // Over-long sentences break at spaces; an unbroken run (URL, base64) is cut at the limit instead of being dropped.
    for(const piece of sentence.length<=max?[sentence]:sentence.match(new RegExp('.{1,'+max+'}(?:\\s|$)|.{1,'+max+'}','gs'))??[sentence]){
      if(current&&current.length+1+piece.length>max){chunks.push(current);current=''}
      current=current?current+' '+piece.trim():piece.trim()
    }
  }
  if(current)chunks.push(current)
  return chunks
}
/** Split into pieces of at most `max` characters at paragraph, then sentence boundaries; `separator` restores the layout when joining. */
export function textChunks(text:string,max:number):{text:string;separator:string}[]{
  const out:{text:string;separator:string}[]=[]
  const paragraphs=text.trim().split(/\n\s*\n/).map(p=>p.trim()).filter(Boolean)
  paragraphs.forEach((paragraph,p)=>{
    const pieces=sentenceChunks(paragraph,max)
    pieces.forEach((piece,i)=>out.push({text:piece,separator:i<pieces.length-1?' ':p<paragraphs.length-1?'\n\n':''}))
  })
  return out
}
const joinChunks=(parts:string[],chunks:{separator:string}[])=>parts.map((part,i)=>part+chunks[i].separator).join('')
const closedError=()=>new BuiltinAIError('BUILTIN_AI_CLOSED','BuiltinAI is closed')
function checkStrategy(strategy:unknown){
  if(strategy!==undefined&&strategy!=='generative'&&strategy!=='specialized')throw new InvalidInputError('strategy must be "generative" or "specialized"')
}
/** Convenience default engine with default options, created on first use (not at import time). */
export const ai:BuiltinAI=lazyEngine(()=>new BuiltinAI())
export function lazyEngine<T extends object>(create:()=>T,prototype:object=BuiltinAI.prototype):T{
  let instance:T|undefined
  const real=()=>instance??=create()
  // Keeps instanceof and `in` working without constructing the engine; any other use creates it.
  return new Proxy(Object.create(prototype) as T,{
    get(_,key){if(key==='then')return undefined;const target=real();const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value},
    set(_,key,value){return Reflect.set(real(),key,value)},
    has(_,key){return key in prototype||Reflect.has(real(),key)},
  })
}
