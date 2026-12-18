import type { Llama, LlamaModel, LlamaContext, LlamaContextSequence, GbnfJsonSchema, ChatHistoryItem } from 'node-llama-cpp'
import { ContextOverflowError, InvalidInputError } from './errors.js'
export interface GenerationMetadata { finishReason: 'stop'|'length'; evaluatedInputTokens:number; evaluatedOutputTokens:number; /** Runtime-reported context thread counts, not process-wide limits. */ idealThreads?:number; currentThreads?:number }
export interface GenerateOptions {
  system?: string
  /** Maximum generated tokens (default 256). Check `onComplete` for finishReason 'length' to detect truncation. */
  maxTokens?: number
  temperature?: number
  signal?: AbortSignal
  onText?: (chunk: string) => void
  /** Runtime-reported completion metadata; custom backends may omit it. */
  onComplete?: (metadata:GenerationMetadata)=>void
  schema?: GbnfJsonSchema
  /** Constrain output to any syntactically valid JSON value (native backend only). Ignored when schema or grammar is set. */
  json?: boolean
  /** Optional trusted caller-supplied GBNF; native backend only. Schema validation remains separate. */
  grammar?: string
  history?: ChatHistoryItem[]
  /** Nucleus sampling cutoff, 0–1. */
  topP?: number
  /** Fixed sampling seed for reproducible output (with temperature > 0). */
  seed?: number
  /** Stop generating when any of these strings is produced. */
  stop?: string[]
  /** Penalize tokens already generated, OpenAI style (0–2). */
  frequencyPenalty?: number
  presencePenalty?: number
}
export interface Backend {
  generate(modelPath: string, prompt: string, options: GenerateOptions): Promise<string>
  close(): Promise<void>
}
export const defaultMaxTokens=256
/** setChatHistory replaces the session's system prompt; keep options.system unless the history carries its own. */
export function sessionHistory(history:ChatHistoryItem[],system?:string):ChatHistoryItem[]{
  return system===undefined||history.some(item=>item.type==='system')?history:[{type:'system',text:system},...history]
}
// Chat templates add role markers around every message plus a default system prompt; reserve room for both.
const templateTokensPerMessage=10,templateTokensBase=48
/** Lazy native runtime with a single loaded model and a reused context, serialized by the SDK. */
export class LlamaBackend implements Backend {
  private llama?: Llama
  private model?: LlamaModel
  private context?: LlamaContext
  private sequence?: LlamaContextSequence
  private path?: string
  /** `contextSize` undefined: 2048, clamped to the model's trained context. An explicit size larger than that is an error. */
  constructor(private readonly gpu: boolean, private readonly requestedContextSize: number|undefined, private readonly offline = false, private readonly generationThreads?:number) {}
  async generate(modelPath: string, prompt: string, options: GenerateOptions) {
    options.signal?.throwIfAborted()
    const {getLlama, LlamaChatSession, LlamaLogLevel} = await import('node-llama-cpp')
    this.llama ??= await getLlama({gpu: this.gpu ? 'auto' : false, logLevel: LlamaLogLevel.error, ...(this.offline ? {build:'never' as const,skipDownload:true}: {})})
    if (this.path !== modelPath || !this.model) {
      await this.unloadModel()
      this.model = await this.llama.loadModel({modelPath})
      this.path = modelPath
    }
    const model=this.model
    if(this.requestedContextSize!==undefined&&this.requestedContextSize>model.trainContextSize)throw new InvalidInputError(`contextSize ${this.requestedContextSize} exceeds this model's trained context of ${model.trainContextSize} tokens`)
    const contextSize=Math.min(this.requestedContextSize??2048,model.trainContextSize)
    const maxTokens=options.maxTokens ?? defaultMaxTokens
    // node-llama-cpp silently drops the oldest input when it does not fit; refuse instead of answering about truncated text.
    // setChatHistory replaces the session system prompt, so a system item in history is not counted twice.
    const history=options.history??[]
    const texts=[history.some(item=>item.type==='system')?'':options.system??'',prompt,...history.map(item=>item.type==='model'?item.response.filter(x=>typeof x==='string').join(''):typeof item.text==='string'?item.text:'')].filter(Boolean)
    // Cheap lower bound first: obviously oversized input fails before a context is created.
    const estimate=templateTokensBase+texts.reduce((sum,text)=>sum+model.tokenize(text).length+templateTokensPerMessage,0)
    const lowerBound=texts.reduce((sum,text)=>sum+model.tokenize(text).length,0)
    if(lowerBound+maxTokens>contextSize)throw new ContextOverflowError(estimate,maxTokens,contextSize)
    if(!this.context||!this.sequence){
      this.context = await model.createContext({contextSize, ...(this.generationThreads===undefined ? {} : {threads:this.generationThreads})})
      this.sequence = this.context.getSequence()
    }
    const context=this.context,sequence=this.sequence
    let healthy=false
    try {
      await sequence.clearHistory()
      const session = new LlamaChatSession({contextSequence: sequence, systemPrompt: options.system, autoDisposeSequence: false})
      try {
        if(options.history) session.setChatHistory(sessionHistory(options.history,options.system))
        // Count exactly what the chat template will feed the model; node-llama-cpp would otherwise drop the oldest input silently.
        let promptTokens:number
        try{
          const {contextText}=session.chatWrapper.generateContextState({chatHistory:[...session.getChatHistory(),{type:'user',text:prompt},{type:'model',response:[]}]})
          promptTokens=contextText.tokenize(model.tokenizer).length
        }catch{promptTokens=estimate}
        if(promptTokens+maxTokens>contextSize){healthy=true;throw new ContextOverflowError(promptTokens,maxTokens,contextSize)}
        let grammar
        try{
          grammar=options.grammar!==undefined ? await this.llama.createGrammar({grammar:options.grammar})
            : options.schema ? await this.llama.createGrammarForJsonSchema<GbnfJsonSchema>(options.schema)
            : options.json ? await this.llama.getGrammarFor('json') : undefined
        }catch(e){healthy=true;throw new InvalidInputError((options.grammar!==undefined?'Invalid grammar: ':'Schema is not supported by constrained decoding (node-llama-cpp JSON-schema subset): ')+(e as Error).message)}
        const before=sequence.tokenMeter.getState()
        const result=await session.promptWithMeta(prompt, {grammar,maxTokens, temperature: options.temperature ?? 0.2, signal: options.signal, onTextChunk: options.onText,
          ...(options.topP!==undefined?{topP:options.topP}:{}),...(options.seed!==undefined?{seed:options.seed}:{}),
          ...(options.stop?.length?{customStopTriggers:options.stop}:{}),
          ...(options.frequencyPenalty||options.presencePenalty?{repeatPenalty:{frequencyPenalty:options.frequencyPenalty,presencePenalty:options.presencePenalty}}:{})})
        options.signal?.throwIfAborted()
        const used=sequence.tokenMeter.diff(before)
        healthy=true
        options.onComplete?.({finishReason:result.stopReason==='maxTokens'?'length':'stop',evaluatedInputTokens:used.usedInputTokens,evaluatedOutputTokens:used.usedOutputTokens,idealThreads:context.idealThreads,currentThreads:context.currentThreads})
        return result.responseText
      } finally { session.dispose() }
    } finally {
      // After a native error the sequence state is unknown; rebuild it on the next call. A caller abort
      // (including breaking out of stream()) leaves it consistent, and clearHistory() resets it next time.
      if(!healthy&&!options.signal?.aborted)await this.disposeContext()
    }
  }
  private async disposeContext(){
    const context=this.context
    this.context=undefined;this.sequence=undefined
    await context?.dispose()
  }
  private async unloadModel(){
    await this.disposeContext()
    await this.model?.dispose()
    this.model = undefined
    this.path = undefined
  }
  async close() {
    await this.unloadModel()
    await this.llama?.dispose()
    this.llama = undefined
  }
}
