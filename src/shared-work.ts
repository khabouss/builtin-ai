/** In-process deduplication. Every waiter has its own cancellation lifetime. */
type Entry<T>={controller:AbortController;promise:Promise<T>;waiters:number;settled:boolean}
export class SharedWork<T>{
 private entries=new Map<string,Entry<T>>()
 run(key:string,signal:AbortSignal|undefined,work:(signal:AbortSignal)=>Promise<T>):Promise<T>{
  if(signal?.aborted)return Promise.reject(signal.reason)
  let entry=this.entries.get(key)
  if(!entry){
   const controller=new AbortController()
   const created:Entry<T>={controller,promise:Promise.resolve().then(()=>work(controller.signal)),waiters:0,settled:false}
   entry=created
   this.entries.set(key,created)
   const retire=()=>{created.settled=true;if(this.entries.get(key)===created)this.entries.delete(key)}
   created.promise.then(retire,retire)
  }
  const active=entry;active.waiters++
  return new Promise<T>((resolve,reject)=>{
   let finished=false
   const finish=()=>{
    if(finished)return false
    finished=true;signal?.removeEventListener('abort',cancel);active.waiters--
    if(!active.waiters&&!active.settled){
     if(this.entries.get(key)===active)this.entries.delete(key)
     active.controller.abort()
    }
    return true
   }
   const cancel=()=>{if(finish())reject(signal?.reason)}
   signal?.addEventListener('abort',cancel,{once:true})
   active.promise.then(value=>{if(finish())resolve(value)},error=>{if(finish())reject(error)})
   if(signal?.aborted)cancel()
  })
 }
}
