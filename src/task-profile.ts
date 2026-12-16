export { calculate, CalculationError, calculatorLimits } from './calculator.js'
export type { CalculationResult } from './calculator.js'
import type { AskOptions, GroundedAnswer } from './qa.js'
export type { AskOptions, GroundedAnswer, AnswerSource } from './qa.js'
import type { IndexOptions, SemanticIndex } from './semantic.js'
export { SemanticIndex, defaultEmbeddingId, multilingualEmbeddingId, chunkDocument } from './semantic.js'
export type { Document, Chunk, SearchHit, SearchOptions, IndexOptions, Embedder } from './semantic.js'
// Public entry point for the smaller ONNX-only distribution. Public declarations
// intentionally do not depend on the omitted node-llama-cpp package.
import type { SemanticLabel, SemanticLabelMatch, PreparedLabelRanker, ExampleLabel } from './label-ranking.js'
export type { SemanticLabel, SemanticLabelMatch, PreparedLabelRanker, ExampleLabel } from './label-ranking.js'
import { BuiltinAI as FullAI, lazyEngine } from './index.js'
import type { Classification, ClassificationOptions, Speech, Task, TaskBackend, TaskOptions, TaskDownloadProgress } from './tasks.js'
export { routes, embeddingModels, classificationModels, visionModels, translationRoutes, translationModel, encodeWav, decodeWav, OnnxBackend } from './tasks.js'
export { RuntimeUnavailableError, runtimeStatus } from './runtime.js'
export { QueueFullError } from './queue.js'
export { VerifiedStore, checkAsset } from './verified.js'
export { manifests } from './manifests.js'
export { BuiltinAIError, ModelNotCachedError, InvalidInputError } from './errors.js'
export type { Classification, ClassificationOptions, Speech, Task, TaskBackend, TaskOptions, TaskDownloadProgress }
export interface BuiltinAIOptions {
 cacheDir?:string
 offline?:boolean
 threads?:number
 maxPending?:number
 taskBackend?:TaskBackend
 onTaskDownloadProgress?:(event:TaskDownloadProgress)=>void
 /** Keep only one ONNX model loaded (default false); lowest RAM, slower when alternating tasks. */
 lowMemory?:boolean
}
export class BuiltinAI {
 private readonly engine:FullAI
 constructor(options:BuiltinAIOptions={}){this.engine=new FullAI(options)}
 get queueStats(){return this.engine.queueStats}
 /** Download and verify the embedding model ahead of time. */
 prefetch(kind:'embed',signal?:AbortSignal){return this.engine.prefetch(kind,signal)}
 prepareTask(task:Task,options:TaskOptions&{from?:string;to?:string}={}){return this.engine.prepareTask(task,options)}
 createIndex(options:IndexOptions={}):SemanticIndex{return this.engine.createIndex(options)}
 openIndex(path:string,options:IndexOptions={}):Promise<SemanticIndex>{return this.engine.openIndex(path,options)}
 ask(index:SemanticIndex,question:string,options:AskOptions={}):Promise<GroundedAnswer>{return this.engine.ask(index,question,options)}
 embed(text:string,options:TaskOptions={}):Promise<number[]>{return this.engine.embed(text,options)}
 embedBatch(texts:string[],options:TaskOptions={}):Promise<number[][]>{return this.engine.embedBatch(texts,options)}
 prepareExampleRanker(labels:ExampleLabel[],options:TaskOptions={}):Promise<PreparedLabelRanker>{return this.engine.prepareExampleRanker(labels,options)}
 prepareLabelRanker(labels:SemanticLabel[],options:TaskOptions={}):Promise<PreparedLabelRanker>{return this.engine.prepareLabelRanker(labels,options)}
 rankLabels(text:string,labels:SemanticLabel[],options:TaskOptions={}):Promise<SemanticLabelMatch[]>{return this.engine.rankLabels(text,labels,options)}
 rankLabelsBatch(texts:string[],labels:SemanticLabel[],options:TaskOptions={}):Promise<SemanticLabelMatch[][]>{return this.engine.rankLabelsBatch(texts,labels,options)}
 classify(text:string,labels:string[],options:ClassificationOptions={}):Promise<Classification[]>{return this.engine.classify(text,labels,options)}
 summarize(text:string,options:TaskOptions&{maxTokens?:number}={}):Promise<string>{return this.engine.summarize(text,{...options,strategy:'specialized'})}
 translate(text:string,options:TaskOptions&{to:string;from:string;maxTokens?:number}):Promise<string>{
  if(typeof options.from!=='string'||!options.from.trim())return Promise.reject(new Error('Source language is required in the task-only edition'))
  return this.engine.translate(text,{...options,strategy:'specialized'})
 }
 describe(image:string|Uint8Array,options:TaskOptions={}):Promise<string>{return this.engine.describe(image,options)}
 transcribe(audio:string|Float32Array,options:TaskOptions&{language?:string}={}):Promise<string>{return this.engine.transcribe(audio,options)}
 speak(text:string,options:TaskOptions&{speakerEmbeddings?:Float32Array}={}):Promise<Speech>{return this.engine.speak(text,options)}
 close(){return this.engine.close()}
}
/** Convenience default engine, created on first use (not at import time). */
export const ai:BuiltinAI=lazyEngine(()=>new BuiltinAI(),BuiltinAI.prototype)
