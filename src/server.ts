import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { BuiltinAI, QueueFullError, BuiltinAIError, ContextOverflowError, ModelNotCachedError, InvalidInputError, RuntimeUnavailableError } from './index.js'
import type { Message, GenerationMetadata, Schema } from './index.js'
import { parseStructured, validateSchema } from './structured.js'
export interface ServerOptions {
  engine?: BuiltinAI; port?: number; token?: string; maxBodyBytes?: number
  /** Maximum simultaneous inference HTTP requests, including queued requests (default 8). */
  maxConcurrentRequests?: number
  /** Deadline including body reading and queueing (default 120000 ms). Model downloads continue past it. */
  requestTimeoutMs?: number
  /** Download the chat and embedding models when the server starts instead of on the first request (default true). */
  prefetch?: boolean
  /**
   * Browser origins allowed to call the server with CORS, e.g. ['http://localhost:5173'].
   * Default none: requests carrying an Origin header are rejected.
   */
  allowedOrigins?: string[]
  /** Called with unexpected request errors (default: log to stderr). Clients only receive a generic message for these. */
  onError?: (error: unknown) => void
}
function json(res:ServerResponse,status:number,data:unknown){
  if(res.destroyed||res.writableEnded)return
  res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data))
}
class RequestError extends Error{constructor(readonly status:number,message:string){super(message)}}
function body(req:IncomingMessage,max:number,signal:AbortSignal):Promise<Record<string,unknown>>{
  return new Promise((resolve,reject)=>{
    const chunks:Buffer[]=[];let count=0
    const cleanup=()=>{req.off('data',data);req.off('end',end);req.off('error',fail);req.off('aborted',aborted);signal.removeEventListener('abort',abort)}
    const fail=(error:unknown)=>{cleanup();req.on('error',()=>{});req.resume();reject(error)}
    const aborted=()=>fail(new RequestError(400,'Request aborted'))
    const abort=()=>fail(signal.reason)
    const data=(chunk:Buffer)=>{count+=chunk.length;if(count>max)fail(new RequestError(413,'Request too large'));else chunks.push(chunk)}
    const end=()=>{
      cleanup()
      try{const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();resolve(value)}
      catch{reject(new RequestError(400,'Invalid JSON object'))}
    }
    if(signal.aborted){abort();return}
    if(Number(req.headers['content-length'])>max){fail(new RequestError(413,'Request too large'));return}
    req.on('data',data);req.once('end',end);req.once('error',fail);req.once('aborted',aborted);signal.addEventListener('abort',abort,{once:true})
  })
}
function auth(header:string|undefined,token:string){if(!header)return false;const a=Buffer.from(header),b=Buffer.from('Bearer '+token);return a.length===b.length&&timingSafeEqual(a,b)}
function positive(value:number,name:string,max=Number.MAX_SAFE_INTEGER){if(!Number.isSafeInteger(value)||value<1||value>max)throw new Error('Invalid '+name);return value}
function usage(meta:GenerationMetadata|undefined){return meta?{prompt_tokens:meta.evaluatedInputTokens,completion_tokens:meta.evaluatedOutputTokens,total_tokens:meta.evaluatedInputTokens+meta.evaluatedOutputTokens}:undefined}
/** Map OpenAI response_format to a native constraint; json_schema output is validated after generation. */
function responseFormat(value:unknown):{json?:true;schema?:Schema}{
  if(value===undefined)return {}
  const format=value as {type?:unknown;json_schema?:{schema?:unknown}}
  if(format?.type==='text')return {}
  if(format?.type==='json_object')return {json:true}
  if(format?.type==='json_schema'&&format.json_schema?.schema&&typeof format.json_schema.schema==='object'){
    try{validateSchema(format.json_schema.schema as Schema)}catch{throw new RequestError(400,'Invalid response_format JSON schema')}
    return {schema:format.json_schema.schema as Schema}
  }
  throw new RequestError(400,'response_format must be text, json_object or json_schema')
}
function textMessage(m:unknown):Message|undefined{
  const message=m as {role?:unknown;content?:unknown}
  if(!message||typeof message!=='object'||!['system','user','assistant'].includes(message.role as string))return
  if(typeof message.content==='string')return {role:message.role as Message['role'],content:message.content}
  if(!Array.isArray(message.content)||message.content.some(p=>!p||p.type!=='text'||typeof p.text!=='string'))return
  return {role:message.role as Message['role'],content:message.content.map(p=>p.text).join('\n')}
}
/** Errors whose message is safe and useful to return to the client, with their HTTP status. */
function exposed(error:unknown):{status:number;message:string}|undefined{
  if(error instanceof RequestError)return {status:error.status,message:error.message}
  if(error instanceof QueueFullError)return {status:503,message:error.message}
  if(error instanceof ContextOverflowError||error instanceof InvalidInputError)return {status:400,message:error.message}
  if(error instanceof ModelNotCachedError||error instanceof RuntimeUnavailableError)return {status:503,message:error.message}
  if(error instanceof BuiltinAIError)return {status:500,message:error.message}
}
export async function serve(options:ServerOptions={}){
  const port=options.port??11435
  if(!Number.isInteger(port)||port<0||port>65535)throw new Error('Invalid port')
  const maxBody=positive(options.maxBodyBytes??1_000_000,'maxBodyBytes')
  const maxConcurrent=positive(options.maxConcurrentRequests??8,'maxConcurrentRequests')
  const timeout=positive(options.requestTimeoutMs??120000,'requestTimeoutMs',2147483647)
  if(options.token!==undefined&&(!options.token.trim()||/[\r\n]/.test(options.token)))throw new Error('Invalid token')
  const origins=new Set(options.allowedOrigins??[])
  for(const origin of origins)if(!/^https?:\/\/[^/\s]+$/i.test(origin))throw new Error('allowedOrigins entries must look like http://localhost:5173 (scheme and host, no path): '+origin)
  const onError=options.onError??(error=>console.error('[builtin-ai]',error))
  const engine=options.engine??new BuiltinAI()
  // Downloads are tied to the server's lifetime, not to any one request deadline.
  const lifetime=new AbortController()
  const warm:Partial<Record<'generate'|'embed',Promise<void>>>={}
  const warmup=(kind:'generate'|'embed')=>warm[kind]??=(typeof engine.prefetch==='function'?engine.prefetch(kind,lifetime.signal):Promise.resolve()).catch(error=>{delete warm[kind];throw error})
  if(options.prefetch!==false){
    for(const kind of ['generate','embed'] as const)warmup(kind).catch(error=>{if(!lifetime.signal.aborted)onError(error)})
  }
  let inflight=0
  const server=createServer(async(req,res)=>{
    const origin=req.headers.origin
    const allowedOrigin=origin!==undefined&&origins.has(origin)
    // Prevent DNS-rebinding and browser cross-origin access unless the origin was explicitly allowed.
    const localPort=req.socket.localPort
    if(!['127.0.0.1:'+localPort,'localhost:'+localPort,...(localPort===80?['127.0.0.1','localhost']:[])].includes(req.headers.host??'')||(origin!==undefined&&!allowedOrigin)||(!allowedOrigin&&req.headers['sec-fetch-site']==='cross-site')){
      res.setHeader('connection','close');json(res,403,{error:{message:origin?'Origin '+origin+' is not allowed; start the server with allowedOrigins (CLI: --allow-origin '+origin+')':'Only local same-host requests are supported'}});return
    }
    if(allowedOrigin){res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-expose-headers','retry-after');res.setHeader('vary','Origin, Access-Control-Request-Headers')}
    if(req.method==='OPTIONS'&&allowedOrigin){
      // OpenAI SDKs send extra x-stainless-* headers; allow whatever the trusted origin asks for.
      const requested=String(req.headers['access-control-request-headers']??'')
      res.writeHead(204,{'access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':/^[\w\-, ]*$/.test(requested)&&requested.trim()?requested:'authorization, content-type','access-control-max-age':'600'});res.end();return
    }
    if(options.token&&!auth(req.headers.authorization,options.token)){res.setHeader('connection','close');json(res,401,{error:{message:'Unauthorized'}});return}
    const path=req.url?.split('?')[0]
    if(req.method==='GET'&&path==='/v1/models'){json(res,200,{object:'list',data:[...(engine.capabilities.generation?[{id:'builtin-ai',object:'model',owned_by:'local'}]:[]),...(engine.capabilities.tasks?[{id:'local-embedding',object:'model',owned_by:'local'}]:[])]});return}
    if(req.method!=='POST'||!['/v1/chat/completions','/v1/embeddings'].includes(path??'')){res.setHeader('connection','close');json(res,404,{error:{message:'Not found'}});return}
    if((path==='/v1/embeddings'&&!engine.capabilities.tasks)||(path==='/v1/chat/completions'&&!engine.capabilities.generation)){json(res,503,{error:{message:'Requested runtime is not installed'}});return}
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??'')){res.setHeader('connection','close');json(res,415,{error:{message:'Expected application/json'}});return}
    if(inflight>=maxConcurrent){res.setHeader('retry-after','1');res.setHeader('connection','close');json(res,503,{error:{message:'Inference server is busy'}});return}
    inflight++
    const controller=new AbortController()
    let waitingForModel=false
    const fail=(status:number,message:string)=>{
      if(res.destroyed||res.writableEnded)return
      if(res.headersSent){res.end('data: '+JSON.stringify({error:{message}})+'\n\n');return}
      if(status===413||status===504)res.setHeader('connection','close')
      if(status===503)res.setHeader('retry-after',waitingForModel?'10':'1')
      json(res,status,{error:{message}})
    }
    const timer=setTimeout(()=>{
      const error=waitingForModel?new RequestError(503,'Model is still downloading; retry shortly'):new RequestError(504,'Inference deadline exceeded')
      controller.abort(error);fail(error.status,error.message)
    },timeout)
    res.once('close',()=>{if(!res.writableEnded)controller.abort()})
    // Wait for the shared download without letting this request's deadline cancel it.
    const ready=async(kind:'generate'|'embed')=>{
      if(options.prefetch===false)return
      waitingForModel=true
      try{
        await new Promise<void>((resolve,reject)=>{
          const abort=()=>reject(controller.signal.reason)
          if(controller.signal.aborted)return abort()
          controller.signal.addEventListener('abort',abort,{once:true})
          warmup(kind).then(resolve,reject).finally(()=>controller.signal.removeEventListener('abort',abort))
        })
      }finally{waitingForModel=false}
    }
    try{
      const data=await body(req,maxBody,controller.signal)
      controller.signal.throwIfAborted()
      // Any model name is accepted so existing OpenAI clients work unchanged; responses echo it back.
      if(data.model!==undefined&&(typeof data.model!=='string'||!data.model.trim()))throw new RequestError(400,'model must be a string')
      if(path==='/v1/embeddings'){
        const model=(data.model as string|undefined)??'local-embedding'
        // The official OpenAI SDKs request base64 (little-endian float32) by default.
        if(data.encoding_format!==undefined&&data.encoding_format!=='float'&&data.encoding_format!=='base64')throw new RequestError(400,'encoding_format must be float or base64')
        const texts=typeof data.input==='string'?[data.input]:data.input
        if(!Array.isArray(texts)||!texts.length||texts.length>64||texts.some(x=>typeof x!=='string'||!x.trim()))throw new RequestError(400,'Input must be text or up to 64 texts')
        await ready('embed')
        const values=await engine.embedBatch(texts,{signal:controller.signal})
        controller.signal.throwIfAborted()
        json(res,200,{object:'list',model,data:values.map((embedding,index)=>({object:'embedding',index,embedding:data.encoding_format==='base64'?Buffer.from(Float32Array.from(embedding).buffer).toString('base64'):embedding})),usage:{prompt_tokens:0,total_tokens:0}});return
      }
      const model=(data.model as string|undefined)??'builtin-ai'
      // OpenAI clients may send content as an array of text parts and explicit nulls for unset options.
      const messages=Array.isArray(data.messages)?data.messages.map(textMessage):undefined
      if(!messages||!messages.length||messages.length>100||messages.some(m=>!m)||messages.at(-1)!.role!=='user'||!messages.at(-1)!.content.trim())throw new RequestError(400,'Messages must be text (string or text parts) and end with a non-empty user message')
      for(const key of ['temperature','top_p','seed','stop','stream','n','tools','tool_choice','frequency_penalty','presence_penalty','response_format','stream_options','max_tokens','max_completion_tokens'])if(data[key]===null)delete data[key]
      if(Array.isArray(data.tools)&&!data.tools.length)delete data.tools
      if(data.tools!==undefined||data.tool_choice!==undefined&&data.tool_choice!=='none')throw new RequestError(400,'Tool calling is not supported')
      if(data.n!==undefined&&data.n!==1)throw new RequestError(400,'Only n = 1 is supported')
      if(data.stream!==undefined&&typeof data.stream!=='boolean')throw new RequestError(400,'stream must be a boolean')
      const stop=typeof data.stop==='string'?[data.stop]:data.stop
      if(stop!==undefined&&(!Array.isArray(stop)||stop.length>4||stop.some(x=>typeof x!=='string'||!x)))throw new RequestError(400,'stop must be a string or up to 4 strings')
      for(const [key,min,max] of [['top_p',0,1],['frequency_penalty',-2,2],['presence_penalty',-2,2]] as const)if(data[key]!==undefined&&(typeof data[key]!=='number'||!Number.isFinite(data[key])||(data[key] as number)<min||(data[key] as number)>max))throw new RequestError(400,key+' must be a number between '+min+' and '+max)
      if(data.seed!==undefined&&!Number.isSafeInteger(data.seed))throw new RequestError(400,'seed must be an integer')
      const format=responseFormat(data.response_format)
      const includeUsage=(data.stream_options as {include_usage?:unknown}|undefined)?.include_usage===true
      const max=data.max_completion_tokens??data.max_tokens??256
      if(typeof max!=='number'||!Number.isInteger(max)||max<1||max>4096)throw new RequestError(400,'max_tokens must be 1–4096')
      if(data.temperature!==undefined&&(typeof data.temperature!=='number'||!Number.isFinite(data.temperature)||data.temperature<0))throw new RequestError(400,'Invalid temperature')
      await ready('generate')
      let meta:GenerationMetadata|undefined
      // Negative OpenAI penalties (encouraging repetition) have no native equivalent and are treated as 0.
      const generated={maxTokens:max,temperature:data.temperature as number|undefined,signal:controller.signal,onComplete:(value:GenerationMetadata)=>{meta=value},...format,
        ...(data.top_p!==undefined?{topP:data.top_p as number}:{}),...(data.seed!==undefined?{seed:data.seed as number}:{}),...(stop?{stop:stop as string[]}:{}),
        ...(Number(data.frequency_penalty)>0?{frequencyPenalty:data.frequency_penalty as number}:{}),...(Number(data.presence_penalty)>0?{presencePenalty:data.presence_penalty as number}:{})}
      const id='chatcmpl-'+randomUUID(),created=Math.floor(Date.now()/1000)
      const check=(content:string)=>{if(format.schema)parseStructured(content,format.schema);else if(format.json)JSON.parse(content)}
      if(data.stream===true){
        const chunk=(choices:unknown[],extra={})=>{
          if(res.destroyed||res.writableEnded)return
          if(!res.headersSent)res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache','connection':'keep-alive'})
          res.write('data: '+JSON.stringify({id,object:'chat.completion.chunk',created,model,choices,...extra})+'\n\n')
          // Native callbacks are synchronous; abort instead of allowing unbounded writes to a slow client.
          if(res.writableLength>256*1024){controller.abort(new RequestError(503,'Streaming client is too slow'));res.destroy()}
        }
        const send=(delta:unknown,finish_reason:string|null=null)=>chunk([{index:0,delta,finish_reason}])
        let started=false
        await engine.chat(messages as Message[],{...generated,onText:content=>{if(!started){started=true;send({role:'assistant'})}send({content})}})
        controller.signal.throwIfAborted()
        if(!started)send({role:'assistant'})
        if(!res.destroyed&&!res.writableEnded){
          send({},meta?.finishReason??null)
          if(includeUsage)chunk([],{usage:usage(meta)??null})
          res.end('data: [DONE]\n\n')
        }
      }else{
        const content=await engine.chat(messages as Message[],generated)
        controller.signal.throwIfAborted()
        try{check(content)}catch(e){if(meta?.finishReason!=='length')throw new BuiltinAIError('BUILTIN_AI_INVALID_OUTPUT','Model output did not match response_format: '+(e as Error).message)}
        json(res,200,{id,object:'chat.completion',created,model,choices:[{index:0,message:{role:'assistant',content},finish_reason:meta?.finishReason??null}],...(meta?{usage:usage(meta)}:{})})
      }
    }catch(e){
      const error=controller.signal.aborted?controller.signal.reason:e
      const shown=exposed(error)
      if(!shown&&!controller.signal.aborted)onError(error)
      fail(shown?.status??500,shown?.message??'Local inference failed; see server logs')
    }
    finally{clearTimeout(timer);inflight--}
  })
  server.headersTimeout=Math.min(timeout,30000)
  server.requestTimeout=timeout
  await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve()})})
  const address=server.address();if(!address||typeof address==='string')throw new Error('Cannot determine server address')
  let closing:Promise<void>|undefined
  return {url:'http://127.0.0.1:'+address.port,server,close:()=>closing??=(async()=>{lifetime.abort();const stopped=new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));server.closeAllConnections();await stopped;await engine.close()})()}
}
