/** Base class for errors whose message is safe to show to end users and HTTP clients. */
export class BuiltinAIError extends Error {
  constructor(readonly code:string,message:string,options?:ErrorOptions){super(message,options);this.name='BuiltinAIError'}
}
/** The prompt (plus requested output tokens) does not fit the configured context window. */
export class ContextOverflowError extends BuiltinAIError {
  constructor(readonly promptTokens:number,readonly maxTokens:number,readonly contextSize:number){
    super('BUILTIN_AI_CONTEXT_OVERFLOW',`Input needs about ${promptTokens} tokens plus maxTokens ${maxTokens}, but contextSize is ${contextSize}. Shorten the input, lower maxTokens, or raise contextSize.`)
    this.name='ContextOverflowError'
  }
}
/** A model is missing locally and cannot (or may not) be downloaded right now. */
export class ModelNotCachedError extends BuiltinAIError {
  constructor(readonly model:string,message:string){super('BUILTIN_AI_MODEL_NOT_CACHED',message);this.name='ModelNotCachedError'}
}
/** Invalid caller input, detected before any model is downloaded or loaded. */
export class InvalidInputError extends BuiltinAIError {
  constructor(message:string){super('BUILTIN_AI_INVALID_INPUT',message);this.name='InvalidInputError'}
}
