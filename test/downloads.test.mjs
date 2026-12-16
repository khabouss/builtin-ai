import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {ModelStore,VerifiedStore,models} from '../dist/index.js'
const wait=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}}
const data=Buffer.from('GGUF-verified-test')
const hash=createHash('sha256').update(data).digest('hex')
const model={...models.small,expectedBytes:data.length,sha256:hash}
const repo='test/model'
const catalog={[repo]:{revision:'a'.repeat(40),assets:[{path:'model.onnx',bytes:data.length,hash,algorithm:'sha256'}]}}
async function folder(t){const path=await mkdtemp(join(tmpdir(),'builtin-ai-download-'));t.after(()=>rm(path,{recursive:true,force:true}));return path}
for(const kind of ['gguf','onnx']){
 test(kind+' shared download: first caller cancellation does not cancel other waiter',async t=>{
  const dir=await folder(t),started=wait(),release=wait();let calls=0,transportSignal
  const fetcher=async(_url,options)=>{calls++;transportSignal=options.signal;started.resolve();await release.promise;return new Response(data)}
  let get
  if(kind==='gguf'){const original=fetch;globalThis.fetch=fetcher;t.after(()=>globalThis.fetch=original);const store=new ModelStore(dir);get=signal=>store.get(model,signal)}
  else{const store=new VerifiedStore(dir,false,undefined,fetcher,catalog);get=signal=>store.prepare(repo,signal)}
  const controller=new AbortController()
  const a=get(controller.signal);const b=get();await started.promise
  controller.abort(new Error('caller cancelled'));await assert.rejects(a,/caller cancelled/);assert.equal(transportSignal.aborted,false)
  release.resolve();assert.ok(await b);assert.equal(calls,1)
 })
 test(kind+' shared download: last cancellation aborts transport; new caller can retry',async t=>{
  const dir=await folder(t),started=wait(),aborted=wait();let calls=0
  const fetcher=async(_url,options)=>{
   if(++calls>1)return new Response(data)
   started.resolve();return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>{aborted.resolve();reject(options.signal.reason)},{once:true}))
  }
  let get
  if(kind==='gguf'){const original=fetch;globalThis.fetch=fetcher;t.after(()=>globalThis.fetch=original);const store=new ModelStore(dir);get=signal=>store.get(model,signal)}
  else{const store=new VerifiedStore(dir,false,undefined,fetcher,catalog);get=signal=>store.prepare(repo,signal)}
  const c1=new AbortController(),c2=new AbortController();const a=get(c1.signal),b=get(c2.signal)
  await started.promise;c2.abort();await assert.rejects(b,{name:'AbortError'});c1.abort();await assert.rejects(a,{name:'AbortError'});await aborted.promise
  assert.ok(await get());assert.equal(calls,2)
 })
}
test('GGUF oversized response stops before publishing a file',async t=>{
 const dir=await folder(t);const original=fetch;t.after(()=>globalThis.fetch=original)
 globalThis.fetch=async()=>new Response(Buffer.concat([data,Buffer.alloc(1024)]))
 const store=new ModelStore(dir)
 await assert.rejects(store.get(model),/exceeds pinned byte count/)
 assert.deepEqual(await readdir(dir),[]);assert.equal(await store.cached(model),false)
})
