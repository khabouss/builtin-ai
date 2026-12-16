import { open, readdir, rm, stat, writeFile, readFile, mkdir, link, utimes } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { basename, dirname, join } from 'node:path'

export interface DownloadOptions {
  url:string
  /** Final file path; bytes accumulate in `<target>.partial` and survive interruptions for resumption. */
  target:string
  /** Hard ceiling; a larger body deletes the partial file and fails. */
  maxBytes:number
  signal?:AbortSignal
  fetcher?:typeof fetch
  /** Abort when no bytes arrive for this long (default 60 s). Slow but steady connections never time out. */
  idleMs?:number
  onProgress?:(loaded:number,total:number)=>void
}
export class DownloadLimitError extends Error {}
export const partialPath=(target:string)=>target+'.partial'
const lockPath=(target:string)=>target+'.lock'
const legacyPartial=/\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.partial$/
const staleMs=60*60_000

/** Remove `.partial` files left by versions that used random temporary names, once they are an hour old. */
async function sweepLegacyPartials(directory:string){
  for(const name of await readdir(directory).catch(()=>[] as string[])){
    if(!legacyPartial.test(name))continue
    const path=join(directory,name),info=await stat(path).catch(()=>undefined)
    if(info&&Date.now()-info.mtimeMs>staleMs)await rm(path,{force:true})
  }
}
const heldLocks=new Map<string,Promise<void>>()
const lockStaleMs=2*60_000
/**
 * Exclusion so two downloads never append to the same partial file: an in-process queue per path, plus a lock file
 * across processes. The lock file is created atomically with its token already written (link of a temp file), refreshed
 * while held, and treated as abandoned once it has not been refreshed for two minutes (crashed process, recycled pid).
 */
export async function withDownloadLock<T>(target:string,signal:AbortSignal|undefined,work:()=>Promise<T>,onWait?:()=>void):Promise<T>{
  const lock=lockPath(target)
  while(heldLocks.has(lock)){signal?.throwIfAborted();await waitOrAbort(heldLocks.get(lock)!,signal)}
  let release!:()=>void
  heldLocks.set(lock,new Promise<void>(resolve=>release=resolve))
  try{
    await mkdir(dirname(target),{recursive:true})
    const token=process.pid+':'+randomUUID(),temp=lock+'.'+randomUUID()+'.tmp'
    await writeFile(temp,token)
    try{
      for(let waited=false;;){
        signal?.throwIfAborted()
        try{await link(temp,lock);break}
        catch(e){
          if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e
          const info=await stat(lock).catch(()=>undefined)
          if(info&&Date.now()-info.mtimeMs>lockStaleMs){await rm(lock,{force:true});continue}
          if(!waited){waited=true;onWait?.()}
          await waitOrAbort(new Promise(resolve=>setTimeout(resolve,500)),signal)
        }
      }
    }finally{await rm(temp,{force:true})}
    const heartbeat=setInterval(()=>{const now=new Date();utimes(lock,now,now).catch(()=>{})},lockStaleMs/4)
    try{return await work()}
    finally{
      clearInterval(heartbeat)
      // Only remove the lock if it is still ours (it could have been reclaimed as stale).
      if(await readFile(lock,'utf8').catch(()=>'')===token)await rm(lock,{force:true})
    }
  }finally{heldLocks.delete(lock);release()}
}
function waitOrAbort<T>(promise:Promise<T>,signal?:AbortSignal):Promise<T|void>{
  if(!signal)return promise
  return new Promise((resolve,reject)=>{
    const abort=()=>reject(signal.reason)
    if(signal.aborted)return abort()
    signal.addEventListener('abort',abort,{once:true})
    promise.then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort))
  })
}
/** Download into `<target>.partial`, resuming with an HTTP Range request when a partial file exists. The caller verifies and renames it. */
export async function downloadResumable(options:DownloadOptions):Promise<{path:string;resumed:boolean}>{
  const {url,target,maxBytes,signal,fetcher=fetch,idleMs=60_000,onProgress}=options
  const partial=partialPath(target)
  await sweepLegacyPartials(dirname(target))
  let offset=(await stat(partial).catch(()=>undefined))?.size??0
  if(offset>maxBytes){await rm(partial,{force:true});offset=0}
  if(offset===maxBytes)return {path:partial,resumed:true}
  const idle=new AbortController()
  let timer:NodeJS.Timeout|undefined
  const stallError=()=>new Error('Download stalled: no data for '+(idleMs/1000)+' s from '+new URL(url).host+'; it will resume on the next attempt')
  const touch=()=>{clearTimeout(timer);timer=setTimeout(()=>idle.abort(stallError()),idleMs)}
  const combined=signal?AbortSignal.any([signal,idle.signal]):idle.signal
  touch()
  try{
    let response=await fetcher(url,{signal:combined,...(offset?{headers:{range:'bytes='+offset+'-'}}:{})})
    // 416: the partial is complete or no longer matches the remote file; start over rather than failing forever.
    if(offset&&response.status===416){await response.body?.cancel();offset=0;response=await fetcher(url,{signal:combined})}
    const resumed=offset>0&&response.status===206&&response.headers.get('content-range')?.startsWith('bytes '+offset+'-')
    if(!response.ok||!response.body)throw new Error('Download failed: HTTP '+response.status+' for '+basename(target))
    if(!resumed)offset=0
    const declared=Number(response.headers.get('content-length'))||0
    if(offset+declared>maxBytes){await response.body.cancel();await rm(partial,{force:true});throw new DownloadLimitError('Model exceeds pinned byte count')}
    let loaded=offset,stalled=false
    const total=declared?offset+declared:maxBytes
    // The idle abort covers connecting. While reading, each chunk is written before the next is read, and a stall
    // stops reading cleanly, so every byte received is on disk before the error is reported.
    clearTimeout(timer)
    const reader=response.body.getReader()
    const cancel=()=>{reader.cancel(signal?.reason).catch(()=>{})}
    signal?.addEventListener('abort',cancel,{once:true})
    const file=await open(partial,resumed?'a':'w')
    try{
      for(;;){
        signal?.throwIfAborted()
        let wait:NodeJS.Timeout|undefined
        const next=await Promise.race([reader.read(),new Promise<'stall'>(resolve=>{wait=setTimeout(()=>resolve('stall'),idleMs)})]).finally(()=>clearTimeout(wait))
        if(next==='stall'){stalled=true;cancel();break}
        if(next.done)break
        loaded+=next.value.byteLength
        if(loaded>maxBytes){cancel();throw new DownloadLimitError('Model exceeds pinned byte count')}
        await file.write(next.value)
        onProgress?.(loaded,total)
      }
    }finally{signal?.removeEventListener('abort',cancel);await file.close()}
    signal?.throwIfAborted()
    if(stalled)throw stallError()
    if(declared&&loaded!==offset+declared)throw new Error('Incomplete download of '+basename(target)+'; it will resume on the next attempt')
    return {path:partial,resumed:Boolean(resumed)}
  }catch(e){
    if(e instanceof DownloadLimitError)await rm(partial,{force:true})
    throw combined.aborted&&!signal?.aborted?idle.signal.reason:e
  }finally{clearTimeout(timer)}
}
/** True when the file starts with the given ASCII magic bytes. */
export async function hasMagic(path:string,magic:string){
  const file=await open(path,'r')
  try{const bytes=Buffer.alloc(magic.length);const {bytesRead}=await file.read(bytes,0,magic.length,0);return bytesRead===magic.length&&bytes.toString('ascii')===magic}
  finally{await file.close()}
}
