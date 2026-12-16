import { SharedWork } from './shared-work.js'
import { homedir, freemem, totalmem } from 'node:os'
import { join, resolve } from 'node:path'
import { open, rename, rm, stat, copyFile, mkdir } from 'node:fs/promises'
import { createReadStream, constants } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { downloadResumable, withDownloadLock } from './download.js'
import { ModelNotCachedError } from './errors.js'

export type Performance = 'auto' | 'fast' | 'balanced' | 'quality'
export interface Model {
  id: string
  repository: string
  filename: string
  approximateBytes: number
  minimumFreeRam: number
  revision?: string
  sha256?: string
  expectedBytes?: number
}
const GB = 1024 ** 3
export const models = {
  small: {id: 'qwen2.5-0.5b', repository: 'Qwen/Qwen2.5-0.5B-Instruct-GGUF', filename: 'qwen2.5-0.5b-instruct-q4_k_m.gguf', approximateBytes: 491_400_032, expectedBytes:491400032, revision:'9217f5db79a29953eb74d5343926648285ec7e67', sha256:'74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db', minimumFreeRam: 1.5 * GB},
  medium: {id: 'qwen2.5-1.5b', repository: 'Qwen/Qwen2.5-1.5B-Instruct-GGUF', filename: 'qwen2.5-1.5b-instruct-q4_k_m.gguf', approximateBytes: 1_117_320_736, expectedBytes:1117320736, revision:'91cad51170dc346986eccefdc2dd33a9da36ead9', sha256:'6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e', minimumFreeRam: 3 * GB},
} as const satisfies Record<string, Model>
export function availableModelRam(){return Math.min(freemem(),totalmem(),process.constrainedMemory?.()||Infinity)}
export function selectModel(performance: Performance = 'auto', ram = availableModelRam()): Model {
  if (!['auto','fast','balanced','quality'].includes(performance)) throw new Error('Invalid performance profile "'+performance+'"; use auto, fast, balanced or quality')
  // The bundled calibration shows no generation gain from the larger model, so auto keeps the small, fast download.
  if (performance === 'fast' || performance === 'auto') return models.small
  if (performance === 'quality') return models.medium
  return ram >= models.medium.minimumFreeRam ? models.medium : models.small
}
/** BUILTIN_AI_CACHE_DIR, else $XDG_CACHE_HOME/builtin-ai, else ~/.cache/builtin-ai (a dedicated folder: safe to delete). */
export function cacheDirectory() {
  return resolve(process.env.BUILTIN_AI_CACHE_DIR || join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'builtin-ai'))
}
export type DownloadProgress = {model: string; downloaded: number; total: number}
async function validateFile(path: string) {
  const file = await open(path, 'r')
  try {
    const bytes = Buffer.alloc(4)
    const result = await file.read(bytes, 0, 4, 0)
    if (result.bytesRead !== 4 || bytes.toString('ascii') !== 'GGUF') throw new Error('Invalid GGUF model: ' + path)
  } finally { await file.close() }
}
export class ModelStore {
  private pending = new SharedWork<string>()
  private verified = new Map<string,string>()
  /** `legacyDirectory`: an older cache whose verified files are copied instead of downloaded again. */
  constructor(readonly directory = cacheDirectory(), readonly offline = false, readonly onProgress?: (progress: DownloadProgress) => void, readonly legacyDirectory?: string) {}
  path(model: Model) {
    if (!/^[a-zA-Z0-9._-]+\.gguf$/i.test(model.filename)) throw new Error('Invalid model filename')
    return join(this.directory, model.filename)
  }
  async cached(model: Model, signal?:AbortSignal) {
    signal?.throwIfAborted()
    try {
      const path=this.path(model), info=await stat(path)
      if(model.expectedBytes!==undefined&&info.size!==model.expectedBytes)return false
      const signature=[info.size,info.mtimeMs,info.ctimeMs,info.ino,model.sha256].join(':')
      if(this.verified.get(path)===signature)return true
      await validateFile(path)
      if(model.sha256){
        const hash=createHash('sha256');for await(const chunk of createReadStream(path,{signal}))hash.update(chunk)
        if(hash.digest('hex')!==model.sha256)return false
      }
      signal?.throwIfAborted();this.verified.set(path,signature);return true
    } catch { signal?.throwIfAborted();return false }
  }
  async get(model: Model, signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted()
    const key=JSON.stringify([model.id,model.filename,model.repository,model.revision,model.expectedBytes,model.sha256])
    return this.pending.run(key,signal,async sharedSignal=>{
      if (await this.cached(model,sharedSignal)) return this.path(model)
      if (await this.migrateLegacy(model,sharedSignal)) return this.path(model)
      if (this.offline) throw new ModelNotCachedError(model.id,'Model '+model.id+' is not cached and offline mode forbids downloading. Run `builtin-ai pull` once while online.')
      return this.download(model,sharedSignal)
    })
  }
  /** Copy a verified file from the pre-0.27 cache location instead of downloading it again. */
  private async migrateLegacy(model: Model, signal?: AbortSignal) {
    if(!this.legacyDirectory||!model.sha256||resolve(this.legacyDirectory)===resolve(this.directory))return false
    if(!await new ModelStore(this.legacyDirectory,true).cached(model,signal))return false
    const target=this.path(model)
    await mkdir(this.directory,{recursive:true})
    const temp=target+'.'+randomUUID()+'.partial'
    try{await copyFile(join(this.legacyDirectory,model.filename),temp,constants.COPYFILE_FICLONE);await rename(temp,target)}
    finally{await rm(temp,{force:true})}
    return this.cached(model,signal)
  }
  private async download(model: Model, signal?: AbortSignal) {
    if (!/^[\w.-]+\/[\w.-]+$/.test(model.repository)) throw new Error('Invalid model repository')
    const revision=model.revision??'main'
    if(!/^[\w.-]+$/.test(revision))throw new Error('Invalid model revision')
    const target = this.path(model)
    return withDownloadLock(target,signal,async()=>{
      // Another process may have finished the download while this one waited for the lock.
      if(await this.cached(model,signal))return target
      for(let attempt=0;;attempt++){
        const {path:partial,resumed}=await downloadResumable({
          url:'https://huggingface.co/' + model.repository + '/resolve/' + revision + '/' + model.filename,
          target,maxBytes:model.expectedBytes??Number.MAX_SAFE_INTEGER,signal,
          onProgress:(downloaded,total)=>this.onProgress?.({model:model.id,downloaded,total:model.expectedBytes??total}),
        })
        try{
          if(model.expectedBytes!==undefined&&(await stat(partial)).size!==model.expectedBytes)throw new Error('Model byte count does not match pinned manifest')
          if(model.sha256){
            const hash=createHash('sha256');for await(const chunk of createReadStream(partial,{signal}))hash.update(chunk)
            if(hash.digest('hex')!==model.sha256)throw new Error('Model SHA-256 mismatch')
          }
          await validateFile(partial)
        }catch(e){
          // Corrupt bytes must never be resumed; keep the partial only when the caller cancelled.
          if(signal?.aborted)throw e
          await rm(partial,{force:true})
          // A resumed file may have been stitched onto stale bytes; one clean download settles it.
          if(resumed&&attempt===0)continue
          throw e
        }
        signal?.throwIfAborted()
        await rename(partial, target)
        return target
      }
    })
  }
  async local(path: string) { const absolute = resolve(path); await validateFile(absolute); return absolute }
}
