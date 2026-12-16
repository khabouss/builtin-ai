export type Runtime = 'llama'|'onnx'
const packages = {llama:'node-llama-cpp',onnx:'@huggingface/transformers'} as const
export class RuntimeUnavailableError extends Error {
 readonly code='BUILTIN_AI_RUNTIME_UNAVAILABLE'
 constructor(readonly runtime:Runtime, cause?:unknown){
  super('BuiltinAI '+runtime+' runtime is not installed. Install '+packages[runtime]+' or use the full builtin-ai package.',{cause})
  this.name='RuntimeUnavailableError'
 }
}
export function runtimeAvailable(runtime:Runtime):boolean{
 try{import.meta.resolve(packages[runtime]);return true}
 catch(e){if((e as NodeJS.ErrnoException).code==='ERR_MODULE_NOT_FOUND')return false;throw e}
}
export function requireRuntime(runtime:Runtime):void{
 if(!runtimeAvailable(runtime))throw new RuntimeUnavailableError(runtime)
}
/** Resolution only: does not load native libraries or download model weights. */
export function runtimeStatus(){return {
 llama:{package:packages.llama,installed:runtimeAvailable('llama')},
 onnx:{package:packages.onnx,installed:runtimeAvailable('onnx')}
}}
