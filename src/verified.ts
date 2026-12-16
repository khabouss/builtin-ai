import { SharedWork } from './shared-work.js'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, constants } from 'node:fs'
import { stat, mkdir, copyFile, rename, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { downloadResumable, withDownloadLock } from './download.js'
import { ModelNotCachedError } from './errors.js'
import { manifests } from './manifests.js'
import type { Asset, Manifest } from './manifests.js'

export interface AssetProgress { status:'verified'|'downloading'; model:string; file:string; loaded:number; total:number }
export const speakerManifest={revision:'542437c29cc5273cfd29e25c77696f2b349badd7',asset:{path:'speaker_embeddings.bin',bytes:2048,hash:'7384027325428d6eda21f47213572541443f5864044295a2e5c07fbaaf372bb3',algorithm:'sha256'} satisfies Asset}
const signatures=new Map<string,string>()
/** Verify file bytes against the upstream Git blob ID or LFS SHA-256. */
export async function checkAsset(path:string,asset:Asset,signal?:AbortSignal):Promise<boolean>{
  signal?.throwIfAborted()
  try{
    const info=await stat(path)
    if(!info.isFile()||info.size!==asset.bytes)return false
    const signature=[info.size,info.mtimeMs,info.ctimeMs,info.ino,asset.hash,asset.algorithm].join(':')
    if(signatures.get(path)===signature)return true
    const hash=createHash(asset.algorithm==='sha256'?'sha256':'sha1')
    if(asset.algorithm==='git-sha1')hash.update('blob '+info.size+'\0')
    for await(const chunk of createReadStream(path,{signal})){hash.update(chunk)}
    if(hash.digest('hex')!==asset.hash)return false
    signatures.set(path,signature)
    return true
  }catch(e){signal?.throwIfAborted();return false}
}
type Download = typeof fetch
export class VerifiedStore {
  private pending=new SharedWork<string>()
  constructor(readonly directory:string,readonly offline:boolean,private progress?:(event:AssetProgress)=>void,private fetcher:Download=fetch,private catalog:Readonly<Record<string,Manifest>>=manifests,private legacyDirectory?:string){}
  private root(repo:string,revision:string){
    if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||!/^[a-z0-9]{40}$/.test(revision))throw new Error('Invalid pinned model identity')
    return resolve(this.directory,'verified',repo,revision)
  }
  private path(root:string,file:string){
    if(!file||file.split('/').some(part=>!part||part==='.'||part==='..'||!/^[-\w.]+$/.test(part)))throw new Error('Invalid model asset path')
    return join(root,file)
  }
  async status(repo:string,signal?:AbortSignal){
    const manifest=Object.hasOwn(this.catalog,repo)?this.catalog[repo]:undefined;if(!manifest)throw new Error('No pinned manifest for '+repo)
    const root=this.root(repo,manifest.revision)
    const files=[]
    for(const asset of manifest.assets)files.push({path:asset.path,bytes:asset.bytes,valid:await checkAsset(this.path(root,asset.path),asset,signal)})
    return {model:repo,revision:manifest.revision,complete:files.every(x=>x.valid),files}
  }
  async prepare(repo:string,signal?:AbortSignal):Promise<string>{
    signal?.throwIfAborted()
    const manifest=Object.hasOwn(this.catalog,repo)?this.catalog[repo]:undefined;if(!manifest)throw new Error('No pinned manifest for '+repo)
    return this.pending.run(repo,signal,sharedSignal=>this.materialize(repo,manifest,sharedSignal))
  }
  private async materialize(repo:string,manifest:Manifest,signal?:AbortSignal){
    const root=this.root(repo,manifest.revision)
    for(const asset of manifest.assets){
      signal?.throwIfAborted()
      const target=this.path(root,asset.path)
      if(await checkAsset(target,asset,signal))continue
      await mkdir(dirname(target),{recursive:true})
      const temp=target+'.'+randomUUID()+'.partial'
      try{
        // Older caches (v0.5 layout, or the pre-0.27 cache directory) are only reused after their bytes are independently verified.
        let legacy:string|undefined
        for(const candidate of [this.path(resolve(this.directory,repo),asset.path),...(this.legacyDirectory?[this.path(this.root(repo,manifest.revision).replace(resolve(this.directory),resolve(this.legacyDirectory)),asset.path)]:[])])
          if(await checkAsset(candidate,asset,signal)){legacy=candidate;break}
        if(legacy){
          await copyFile(legacy,temp,constants.COPYFILE_FICLONE)
          if(!await checkAsset(temp,asset,signal))throw new Error('Model asset integrity mismatch: '+repo+'/'+asset.path)
          signal?.throwIfAborted()
          await rename(temp,target)
        }else{
          if(this.offline)throw new ModelNotCachedError(repo,'Model '+repo+' is not cached ('+asset.path+' missing or corrupt) and offline mode forbids downloading. Run `builtin-ai pull --task <task>` once while online.')
          await this.fetchAsset('https://huggingface.co/'+repo+'/resolve/'+manifest.revision+'/'+asset.path,target,asset,signal,(loaded,total)=>this.progress?.({status:'downloading',model:repo,file:asset.path,loaded,total}))
        }
        this.progress?.({status:'verified',model:repo,file:asset.path,loaded:asset.bytes,total:asset.bytes})
      }finally{await rm(temp,{force:true})}
    }
    return root
  }
  async speaker(signal?:AbortSignal){return this.pending.run('speaker',signal,sharedSignal=>this.materializeSpeaker(sharedSignal))}
  private async materializeSpeaker(signal?:AbortSignal){
    const asset=speakerManifest.asset,path=join(this.directory,'speaker_embeddings.bin')
    if(await checkAsset(path,asset,signal))return path
    const old=this.legacyDirectory&&join(this.legacyDirectory,'speaker_embeddings.bin')
    if(old&&await checkAsset(old,asset,signal)){await mkdir(dirname(path),{recursive:true});await copyFile(old,path);return path}
    if(this.offline)throw new ModelNotCachedError('speaker','Verified default speaker is not cached; download once online or supply local embeddings')
    await this.fetchAsset('https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/'+speakerManifest.revision+'/'+asset.path,path,asset,signal)
    return path
  }
  /** Resumable download, verification and atomic publish of one pinned asset. */
  private async fetchAsset(url:string,target:string,asset:Asset,signal?:AbortSignal,onProgress?:(loaded:number,total:number)=>void){
    await withDownloadLock(target,signal,async()=>{
      if(await checkAsset(target,asset,signal))return
      for(let attempt=0;;attempt++){
        const {path:partial,resumed}=await downloadResumable({url,target,maxBytes:asset.bytes,signal,fetcher:this.fetcher,onProgress})
        if(await checkAsset(partial,asset,signal)){signal?.throwIfAborted();await rename(partial,target);return}
        signal?.throwIfAborted()
        await rm(partial,{force:true})
        // A resumed file may have been stitched onto stale bytes; one clean download settles it.
        if(resumed&&attempt===0)continue
        throw new Error('Model asset integrity mismatch: '+target.slice(this.directory.length+1))
      }
    })
  }
}
