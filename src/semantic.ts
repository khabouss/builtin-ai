import { open, writeFile, rename, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { manifests } from './manifests.js'

/** Includes revision, quantization and preprocessing, preventing accidental cross-model searches. */
export const defaultEmbeddingId='Xenova/all-MiniLM-L6-v2@'+manifests['Xenova/all-MiniLM-L6-v2'].revision+':q8:mean-normalized-v1'
export const multilingualEmbeddingId='Xenova/paraphrase-multilingual-MiniLM-L12-v2@'+manifests['Xenova/paraphrase-multilingual-MiniLM-L12-v2'].revision+':q8:mean-normalized-v1'
export interface Document { id:string; text:string; title?:string }
export interface Chunk { documentId:string; title?:string; text:string; index:number; start:number; end:number }
export interface SearchHit extends Chunk {score:number}
export type Embedder=(texts:string[],signal?:AbortSignal)=>Promise<number[][]>
export interface IndexOptions { embeddingId?:string; chunkSize?:number; overlap?:number; batchSize?:number; maxChunks?:number }
export interface SearchOptions { limit?:number; minScore?:number; signal?:AbortSignal }
type Entry=Chunk&{vector:Float32Array}
const MAX_FILE_BYTES=128*1024*1024, MAX_TEXT=4_000_000, MAX_DOCUMENT=100_000, MAX_VALUES=5_000_000, MAX_DIM=4096
function integer(n:number,min:number,max:number,name:string){if(!Number.isSafeInteger(n)||n<min||n>max)throw Error(name+' must be an integer between '+min+' and '+max);return n}
function nonempty(value:unknown,max:number,name:string):asserts value is string{
 if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('Invalid '+name)
}
function splitsPair(s:string,i:number){const lo=s.charCodeAt(i),hi=s.charCodeAt(i-1);return lo>=0xdc00&&lo<=0xdfff&&hi>=0xd800&&hi<=0xdbff}
/** Chunks contain exact UTF-16 source spans, never splitting a surrogate pair. */
export function chunkDocument(doc:Document,chunkSize=600,overlap=Math.min(100,Math.floor(chunkSize/6))):Chunk[]{
 if(!doc||typeof doc!=='object')throw Error('Invalid document')
 nonempty(doc.id,256,'document id');nonempty(doc.text,MAX_DOCUMENT,'document text')
 if(doc.title!==undefined)nonempty(doc.title,1024,'document title')
 integer(chunkSize,32,4000,'chunkSize');integer(overlap,0,chunkSize-1,'overlap')
 const chunks:Chunk[]=[];let chars=0
 for(let start=0;start<doc.text.length;){
  let end=Math.min(doc.text.length,start+chunkSize)
  if(end<doc.text.length&&splitsPair(doc.text,end))end--
  // Prefer a whitespace boundary near the end, without allowing overlap to stall progress.
  if(end<doc.text.length){const floor=Math.max(start+Math.ceil(chunkSize*.7),start+overlap+1)
   for(let i=end;i>floor;i--)if(/\s/.test(doc.text[i-1])){end=i;break}
  }
  const text=doc.text.slice(start,end)
  if(text.trim()){chars+=text.length;if(chunks.length>=10000||chars>MAX_TEXT)throw Error('Index capacity exceeded');chunks.push({documentId:doc.id,title:doc.title,text,index:chunks.length,start,end})}
  if(end===doc.text.length)break
  const next=Math.max(start+1,end-overlap)
  start=next+(splitsPair(doc.text,next)?1:0)
 }
 return chunks
}
function normalize(value:unknown,dimension?:number):Float32Array{
 if(!Array.isArray(value)||!value.length||value.length>MAX_DIM||dimension!==undefined&&value.length!==dimension||Array.from(value).some(v=>typeof v!=='number'||!Number.isFinite(v)))throw Error('Invalid embedding dimensions or values')
 const norm=Math.hypot(...value)
 if(!Number.isFinite(norm)||norm===0)throw Error('Embedding has invalid norm')
 return Float32Array.from(value,v=>v/norm)
}
function encodeVector(vector:Float32Array):string{
 const bytes=Buffer.allocUnsafe(vector.length*4)
 for(let i=0;i<vector.length;i++)bytes.writeFloatLE(vector[i],i*4)
 return bytes.toString('base64')
}
function validateStoredVector(value:unknown,dimension:number):Float32Array{
 if(typeof value!=='string'||value.length!==4*Math.ceil(dimension*4/3)||! /^[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('Invalid stored vector encoding')
 const bytes=Buffer.from(value,'base64')
 if(bytes.length!==dimension*4||bytes.toString('base64')!==value)throw Error('Invalid stored vector encoding')
 const vec=new Float32Array(dimension)
 for(let i=0;i<dimension;i++)vec[i]=bytes.readFloatLE(i*4)
 const norm=Math.hypot(...vec)
 if(!Number.isFinite(norm)||Math.abs(norm-1)>1e-4)throw Error('Stored vector is not normalized')
 return vec
}
/** Bounded file reader. Rejects oversize files before allocating or parsing their full contents. */
export async function readIndexJSON(path:string):Promise<unknown>{
 const f=await open(path,'r')
 try{
  const info=await f.stat()
  if(!info.isFile()||info.size>MAX_FILE_BYTES)throw Error('Index/document file exceeds size limit or is not a regular file')
  const bytes=Buffer.alloc(info.size+1);let offset=0
  while(offset<bytes.length){const {bytesRead}=await f.read(bytes,offset,bytes.length-offset,offset);if(!bytesRead)break;offset+=bytesRead}
  if(offset!==info.size)throw Error('File size changed during read')
  return JSON.parse(bytes.subarray(0,offset).toString('utf8'))
 }finally{await f.close()}
}
type Candidate={entry:Entry;score:number}
function compareCandidate(a:Candidate,b:Candidate){
 const x=a.entry,y=b.entry
 return b.score-a.score||(x.documentId<y.documentId?-1:x.documentId>y.documentId?1:x.index-y.index)
}
/** A bounded worst-first heap; retain at most limit candidates, then order the winners. */
function topHits(entries:readonly Entry[],q:Float32Array,limit:number,min:number,signal?:AbortSignal):SearchHit[]{
 const heap:Candidate[]=[]
 for(let at=0;at<entries.length;at++){
  if((at&255)===0)signal?.throwIfAborted()
  const entry=entries[at],vector=entry.vector
  let score=0
  for(let i=0;i<q.length;i++)score+=vector[i]*q[i]
  score=Math.max(-1,Math.min(1,score))
  if(score<min)continue
  if(heap.length===limit&&score<heap[0].score)continue
  const candidate={entry,score}
  if(heap.length<limit){
   let i=heap.length
   heap.push(candidate)
   while(i>0){
    const parent=(i-1)>>1
    if(compareCandidate(heap[parent],candidate)>=0)break
    heap[i]=heap[parent];i=parent
   }
   heap[i]=candidate
  }else if(compareCandidate(candidate,heap[0])<0){
   let i=0
   while(2*i+1<heap.length){
    let child=2*i+1
    if(child+1<heap.length&&compareCandidate(heap[child+1],heap[child])>0)child++
    if(compareCandidate(candidate,heap[child])>=0)break
    heap[i]=heap[child];i=child
   }
   heap[i]=candidate
  }
 }
 signal?.throwIfAborted()
 heap.sort(compareCandidate)
 return heap.map(({entry:{vector,...chunk},score})=>({...chunk,score}))
}

/** Exact cosine retrieval over local chunks. No database or network service required. */
export class SemanticIndex {
 readonly embeddingId:string
 readonly chunkSize:number
 readonly overlap:number
 readonly batchSize:number
 readonly maxChunks:number
 private entries:Entry[]=[]
 private dimension?:number
 private mutations:Promise<unknown>=Promise.resolve()
 constructor(private readonly embed:Embedder,options:IndexOptions&{embeddingId:string}){
  if(typeof embed!=='function')throw Error('Embedder must be a function')
  nonempty(options.embeddingId,512,'embeddingId');this.embeddingId=options.embeddingId
  this.chunkSize=integer(options.chunkSize??600,32,4000,'chunkSize')
  this.overlap=integer(options.overlap??Math.min(100,Math.floor(this.chunkSize/6)),0,this.chunkSize-1,'overlap')
  this.batchSize=integer(options.batchSize??16,1,64,'batchSize')
  this.maxChunks=integer(options.maxChunks??10000,1,10000,'maxChunks')
 }
 get stats(){return {documents:new Set(this.entries.map(e=>e.documentId)).size,chunks:this.entries.length,dimension:this.dimension??null,embeddingId:this.embeddingId}}
 private mutate<T>(job:()=>Promise<T>|T):Promise<T>{
  const next=this.mutations.then(job);this.mutations=next.catch(()=>{});return next
 }
 private limits(chunks:number,text:number,dim?:number){
  if(chunks>this.maxChunks||text>MAX_TEXT||dim!==undefined&&chunks*dim>MAX_VALUES)throw Error('Index capacity exceeded')
 }
 /** Upserts entire documents atomically. Existing chunks for those IDs are replaced on success. */
 async upsert(documents:Document[],signal?:AbortSignal):Promise<void>{
  signal?.throwIfAborted()
  if(!Array.isArray(documents)||!documents.length)throw Error('Expected a non-empty document array')
  if(documents.length>this.maxChunks)throw Error('Index capacity exceeded')
  const ids=new Set<string>(),chunks:Chunk[]=[];let chars=0
  for(const doc of documents){
   const parts=chunkDocument(doc,this.chunkSize,this.overlap)
   if(ids.has(doc.id))throw Error('Duplicate document id: '+doc.id)
   ids.add(doc.id)
   for(const part of parts){chunks.push(part);chars+=part.text.length;this.limits(chunks.length,chars)}
  }
  return this.mutate(async()=>{
   signal?.throwIfAborted()
   const kept=this.entries.filter(e=>!ids.has(e.documentId))
   const count=kept.length+chunks.length,totalChars=kept.reduce((sum,e)=>sum+e.text.length,chars)
   let dimension=this.dimension
   this.limits(count,totalChars,dimension)
   const added:Entry[]=[]
   for(let offset=0;offset<chunks.length;offset+=this.batchSize){
    signal?.throwIfAborted()
    const batch=chunks.slice(offset,offset+this.batchSize),rows=await this.embed(batch.map(c=>c.text),signal)
    signal?.throwIfAborted()
    if(!Array.isArray(rows)||rows.length!==batch.length)throw Error('Embedding batch size mismatch')
    for(let i=0;i<batch.length;i++){
     const vector=normalize(rows[i],dimension)
     dimension??=vector.length
     this.limits(count,totalChars,dimension)
     added.push({...batch[i],vector})
    }
   }
   this.entries=[...kept,...added];this.dimension=dimension
  })
 }
 async remove(documentIds:string[]):Promise<number>{
  if(!Array.isArray(documentIds))throw Error('Expected document IDs')
  for(const id of documentIds)nonempty(id,256,'document id')
  const ids=new Set(documentIds)
  return this.mutate(()=>{const removed=new Set(this.entries.filter(e=>ids.has(e.documentId)).map(e=>e.documentId));this.entries=this.entries.filter(e=>!ids.has(e.documentId));if(!this.entries.length)this.dimension=undefined;return removed.size})
 }
 async search(query:string,options:SearchOptions={}):Promise<SearchHit[]>{
  return (await this.searchBatch([query],options))[0]
 }
 /** Embed up to 16 queries in one call and search the same committed snapshot for every query. */
 async searchBatch(queries:string[],options:SearchOptions={}):Promise<SearchHit[][]>{
  if(!Array.isArray(queries)||queries.length<1||queries.length>16)throw Error('Expected 1–16 search queries')
  const copied=Array.from(queries)
  for(const query of copied)nonempty(query,4000,'query')
  const limit=integer(options.limit??5,1,100,'limit'),min=options.minScore??-1,signal=options.signal
  if(!Number.isFinite(min)||min< -1||min>1)throw Error('minScore must be between -1 and 1')
  signal?.throwIfAborted()
  const entries=this.entries,dimension=this.dimension
  if(!entries.length)return copied.map(()=>[])
  const rows=await this.embed(copied,signal)
  signal?.throwIfAborted()
  if(!Array.isArray(rows)||rows.length!==copied.length)throw Error('Embedding batch size mismatch')
  const vectors=Array.from(rows,row=>normalize(row,dimension))
  return vectors.map(q=>topHits(entries,q,limit,min,signal))
 }
 /** Saves a committed snapshot. Concurrent mutations may commit after the snapshot was captured. */
 async save(path:string):Promise<void>{
  const snapshot={format:'local-ai-semantic-index',version:1,vectorEncoding:'f32le-base64',embeddingId:this.embeddingId,chunkSize:this.chunkSize,overlap:this.overlap,dimension:this.dimension??null,entries:this.entries.map(e=>({...e,vector:encodeVector(e.vector)}))}
  const json=JSON.stringify(snapshot)
  if(Buffer.byteLength(json)>MAX_FILE_BYTES)throw Error('Index snapshot exceeds file limit')
  const target=resolve(path),temp=resolve(dirname(target),'.builtin-ai-index-'+randomUUID()+'.partial')
  try{await writeFile(temp,json,{flag:'wx',mode:0o600});await rename(temp,target)}finally{await rm(temp,{force:true})}
 }
 static async load(path:string,embed:Embedder,options:IndexOptions&{embeddingId:string}):Promise<SemanticIndex>{
  const data=await readIndexJSON(path) as Record<string,unknown>
  if(!data||typeof data!=='object'||data.format!=='local-ai-semantic-index'||data.version!==1||data.vectorEncoding!=='f32le-base64'||!Array.isArray(data.entries))throw Error('Invalid semantic index format')
  if(data.embeddingId!==options.embeddingId)throw Error('Embedding model identity mismatch')
  if(options.chunkSize!==undefined&&options.chunkSize!==data.chunkSize||options.overlap!==undefined&&options.overlap!==data.overlap)throw Error('Index chunk settings mismatch')
  const chunkSize=integer(data.chunkSize as number,32,4000,'chunkSize'),overlap=integer(data.overlap as number,0,chunkSize-1,'overlap')
  const index=new SemanticIndex(embed,{...options,chunkSize,overlap})
  const dimension=data.dimension===null?undefined:integer(data.dimension as number,1,MAX_DIM,'dimension')
  if((data.entries.length>0)!==(dimension!==undefined))throw Error('Invalid index dimension')
  index.limits(data.entries.length,0,dimension)
  const seen=new Map<string,Set<number>>();let chars=0
  for(const raw of data.entries){
   if(!raw||typeof raw!=='object')throw Error('Invalid stored chunk')
   nonempty(raw.documentId,256,'document id');nonempty(raw.text,index.chunkSize,'chunk text')
   if(raw.title!==undefined)nonempty(raw.title,1024,'document title')
   integer(raw.index,0,index.maxChunks-1,'chunk index');integer(raw.start,0,MAX_DOCUMENT,'chunk start');integer(raw.end,1,MAX_DOCUMENT,'chunk end')
   if(raw.end-raw.start!==raw.text.length)throw Error('Invalid chunk offsets')
   const ordinals=seen.get(raw.documentId)??new Set<number>()
   if(ordinals.has(raw.index))throw Error('Duplicate stored chunk');ordinals.add(raw.index);seen.set(raw.documentId,ordinals)
   chars+=raw.text.length;index.limits(data.entries.length,chars,dimension)
   index.entries.push({documentId:raw.documentId,title:raw.title,text:raw.text,index:raw.index,start:raw.start,end:raw.end,vector:validateStoredVector(raw.vector,dimension!)})
  }
  for(const ordinals of seen.values())for(let i=0;i<ordinals.size;i++)if(!ordinals.has(i))throw Error('Noncontiguous chunk indices')
  index.dimension=dimension
  return index
 }
}
