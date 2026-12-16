/** A finite FIFO: waiting requests can be cancelled without waiting for active inference. */
export class QueueFullError extends Error {
  constructor() { super('BuiltinAI inference queue is full'); this.name='QueueFullError' }
}
type Job = { start:()=>void; cancel:()=>void }
export class InferenceQueue {
  private active=false
  private waiting:Job[]=[]
  private idleWaiters:(()=>void)[]=[]
  constructor(private readonly maxPending:number) {
    if(!Number.isSafeInteger(maxPending)||maxPending<0)throw new Error('maxPending must be a non-negative integer')
  }
  get stats(){return {active:Number(this.active),pending:this.waiting.length,maxPending:this.maxPending}}
  enqueue<T>(run:()=>Promise<T>, signal?:AbortSignal):Promise<T>{
    if(signal?.aborted)return Promise.reject(signal.reason)
    if(this.active&&this.waiting.length>=this.maxPending)return Promise.reject(new QueueFullError())
    return new Promise<T>((resolve,reject)=>{
      const job:Job={
        start:()=>{
          signal?.removeEventListener('abort',job.cancel)
          this.active=true
          const finish=()=>{
            this.active=false
            const next=this.waiting.shift()
            if(next)next.start()
            else for(const done of this.idleWaiters.splice(0))done()
          }
          Promise.resolve().then(()=>{signal?.throwIfAborted();return run()}).then(value=>{finish();resolve(value)},error=>{finish();reject(error)})
        },
        cancel:()=>{
          const index=this.waiting.indexOf(job)
          if(index<0)return
          this.waiting.splice(index,1)
          signal?.removeEventListener('abort',job.cancel)
          reject(signal?.reason)
        },
      }
      if(this.active){this.waiting.push(job);signal?.addEventListener('abort',job.cancel,{once:true})}
      else job.start()
    })
  }
  idle():Promise<void>{return this.active?new Promise(resolve=>this.idleWaiters.push(resolve)):Promise.resolve()}
}
