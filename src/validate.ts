import { stat } from 'node:fs/promises'
import { InvalidInputError } from './errors.js'

/** Reject non-string or blank text with a message naming the argument. */
export function assertText(value:unknown,name:string,max=Infinity):asserts value is string{
  if(typeof value!=='string')throw new InvalidInputError(name+' must be a string, got '+(value===null?'null':typeof value))
  if(!value.trim())throw new InvalidInputError(name+' must not be empty')
  if(value.length>max)throw new InvalidInputError(name+' exceeds '+max+' characters')
}
export function assertOptions(value:unknown,name="options"):void{
  if(value===null||typeof value!=='object'||Array.isArray(value))throw new InvalidInputError(name+' must be an object')
}
// Option names users carry over from OpenAI, llama.cpp, Ollama or Transformers.
const misspelled:Record<string,string>={max_tokens:'maxTokens',max_completion_tokens:'maxTokens',max_new_tokens:'maxTokens',maxNewTokens:'maxTokens',maxLength:'maxTokens',max_length:'maxTokens',n_predict:'maxTokens',num_predict:'maxTokens',temp:'temperature',top_p:'topP',frequency_penalty:'frequencyPenalty',presence_penalty:'presencePenalty',stop_sequences:'stop',systemPrompt:'system',system_prompt:'system',abortSignal:'signal',response_format:'schema',json_schema:'schema',hypothesis_template:'hypothesisTemplate',source:'from',target:'to',src_lang:'from',tgt_lang:'to'}
/** Throw on option names that are almost certainly a different spelling of a supported option. */
export function rejectMisspelledOptions(options:object){
  for(const key of Object.keys(options))if(Object.hasOwn(misspelled,key))throw new InvalidInputError(`Unknown option "${key}"; did you mean "${misspelled[key]}"?`)
}
/** A local image or audio path: not a URL, and it must exist before any model loads. */
export async function assertLocalFile(path:string,name:string){
  assertText(path,name)
  if(/^[a-z][a-z0-9+.-]*:\/\//i.test(path))throw new InvalidInputError(name+' must be a local file path; URLs are never downloaded. Fetch the file yourself and pass its bytes.')
  const info=await stat(path).catch(()=>undefined)
  if(!info)throw new InvalidInputError(name+' not found: '+path)
  if(!info.isFile())throw new InvalidInputError(name+' is not a regular file: '+path)
}
