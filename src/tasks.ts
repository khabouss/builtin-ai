import { resolve } from 'node:path'
import { availableParallelism } from 'node:os'
import { readFile } from 'node:fs/promises'
import { VerifiedStore } from './verified.js'
import type { AssetProgress } from './verified.js'
import { bestSpan } from './qa.js'
import type { QAInput } from './qa.js'
import { manifests } from './manifests.js'

export type Task = 'embed' | 'classify' | 'translate' | 'summarize' | 'describe' | 'transcribe' | 'speak' | 'qa'
export interface TaskOptions { model?: string; dtype?: 'q8' | 'q4' | 'fp32' | 'fp16'; signal?: AbortSignal; revision?: string; allowUnverifiedModel?: boolean }
export interface ClassificationOptions extends TaskOptions { /** Optional hypothesis template containing exactly one {} label placeholder. */ hypothesisTemplate?: string }
export interface TaskRoute { pipeline: string; model: string; dtype: NonNullable<TaskOptions['dtype']> }
export const routes: Readonly<Record<Task, TaskRoute>> = Object.freeze({
  qa: {pipeline:'question-answering', model:'onnx-community/roberta-base-squad2-ONNX', dtype:'q8'},
  embed: {pipeline:'feature-extraction', model:'Xenova/all-MiniLM-L6-v2', dtype:'q8'},
  classify: {pipeline:'zero-shot-classification', model:'Xenova/nli-deberta-v3-xsmall', dtype:'q8'},
  translate: {pipeline:'translation', model:'Xenova/m2m100_418M', dtype:'q8'},
  summarize: {pipeline:'summarization', model:'Xenova/distilbart-cnn-6-6', dtype:'q8'},
  describe: {pipeline:'image-to-text', model:'Xenova/vit-gpt2-image-captioning', dtype:'q8'},
  transcribe: {pipeline:'automatic-speech-recognition', model:'Xenova/whisper-tiny', dtype:'q8'},
  speak: {pipeline:'text-to-speech', model:'Xenova/speecht5_tts', dtype:'fp32'},
})
/** Verified embedding alternatives; multilingual is opt-in and has larger model assets. */
export const embeddingModels=Object.freeze({compact:routes.embed.model,multilingual:'Xenova/paraphrase-multilingual-MiniLM-L12-v2'})
/** Verified zero-shot model alternatives; caller selects explicitly based on size/quality needs. */
export const classificationModels=Object.freeze({compact:routes.classify.model,larger:'Xenova/nli-deberta-v3-small'})
/** Pair-specific routing is enabled only after the pair passes a diagnostic comparison. */
export const visionModels=Object.freeze({fast:routes.describe.model,detailed:'onnx-community/Florence-2-base-ft'})
export const translationRoutes = Object.freeze({'en-fr':'Xenova/opus-mt-en-fr'})
// Language codes accepted by the default M2M100 translation model.
export const m2m100Languages:ReadonlySet<string>=new Set('af am ar ast az ba be bg bn br bs ca ceb cs cy da de el en es et fa ff fi fr fy ga gd gl gu ha he hi hr ht hu hy id ig ilo is it ja jv ka kk km kn ko lb lg ln lo lt lv mg mk ml mn mr ms my ne nl no ns oc or pa pl ps pt ro ru sd si sk sl so sq sr ss su sv sw ta th tl tn tr uk ur uz vi wo xh yi yo zh zu'.split(' '))
const languageAliases:Record<string,string>={afrikaans:'af',amharic:'am',arabic:'ar',azerbaijani:'az',belarusian:'be',bulgarian:'bg',bengali:'bn',bangla:'bn',bosnian:'bs',catalan:'ca',czech:'cs',welsh:'cy',danish:'da',german:'de',greek:'el',english:'en',spanish:'es',estonian:'et',persian:'fa',farsi:'fa',finnish:'fi',french:'fr',irish:'ga',galician:'gl',gujarati:'gu',hausa:'ha',hebrew:'he',hindi:'hi',croatian:'hr',haitian:'ht',hungarian:'hu',armenian:'hy',indonesian:'id',igbo:'ig',icelandic:'is',italian:'it',japanese:'ja',javanese:'jv',georgian:'ka',kazakh:'kk',khmer:'km',kannada:'kn',korean:'ko',luxembourgish:'lb',lao:'lo',lithuanian:'lt',latvian:'lv',malagasy:'mg',macedonian:'mk',malayalam:'ml',mongolian:'mn',marathi:'mr',malay:'ms',burmese:'my',nepali:'ne',dutch:'nl',norwegian:'no',punjabi:'pa',polish:'pl',pashto:'ps',portuguese:'pt',romanian:'ro',russian:'ru',sindhi:'sd',sinhala:'si',slovak:'sk',slovenian:'sl',somali:'so',albanian:'sq',serbian:'sr',sundanese:'su',swedish:'sv',swahili:'sw',tamil:'ta',thai:'th',tagalog:'tl',filipino:'tl',turkish:'tr',ukrainian:'uk',urdu:'ur',uzbek:'uz',vietnamese:'vi',wolof:'wo',xhosa:'xh',yiddish:'yi',yoruba:'yo',chinese:'zh',mandarin:'zh',zulu:'zu'}
export function languageCode(name:string):string {
  const key=name.trim().toLowerCase()
  if(Object.hasOwn(languageAliases,key))return languageAliases[key]
  // Accept regional tags such as en-US or zh_CN by their base language.
  const base=/^([a-z]{2,3})[-_][a-z0-9]+$/i.exec(key)?.[1]
  return base&&m2m100Languages.has(base)?base:key
}
export function translationModel(from:string,to:string):string {
  const pair=languageCode(from)+'-'+languageCode(to)
  return Object.hasOwn(translationRoutes,pair)?translationRoutes[pair as keyof typeof translationRoutes]:routes.translate.model
}
export interface Classification { label: string; score: number }
export interface Speech { audio: Float32Array; sampleRate: number }
export interface TaskBackend {
  run(task: Task, input: unknown, parameters: Record<string, unknown>, options?: TaskOptions): Promise<unknown>
  close(): Promise<void>
}
type Pipe = ((...args: unknown[]) => Promise<unknown>) & { dispose(): Promise<void> }
type Loaded = {pipe: Pipe; vocoder?: {dispose(): Promise<unknown>}}
async function dispose(entry:Loaded){try {await entry.pipe.dispose()} finally {await entry.vocoder?.dispose()}}
/** Verified-asset events from this SDK, or raw Transformers.js loader events (status 'initiate' | 'progress' | 'done' | 'ready'). */
export type TaskDownloadProgress = AssetProgress | {status:string; name?:string; file?:string; progress?:number; loaded?:number; total?:number}
export class OnnxBackend implements TaskBackend {
  readonly verified:VerifiedStore
  // Least recently used first. Calls are serialized by BuiltinAI, so an entry is never evicted mid-run.
  private loaded=new Map<string,Loaded>()
  constructor(private cacheDir: string, private offline: boolean, private progress?: (event: TaskDownloadProgress)=>void,private threads?:number,private maxLoaded=4,legacyDirectory?:string){
    if(!Number.isSafeInteger(maxLoaded)||maxLoaded<1)throw new Error('maxLoaded must be a positive integer')
    this.verified=new VerifiedStore(cacheDir,offline,progress,undefined,undefined,legacyDirectory)
  }
  async prepare(task:Task,options:TaskOptions={}){
    const route=routes[task],id=options.model??route.model,dtype=options.dtype??(id===visionModels.detailed?'q4':route.dtype)
    if(id===embeddingModels.multilingual&&task!=='embed')throw new Error('Multilingual MiniLM is only supported for embed')
    if(id===visionModels.detailed&&task!=='describe')throw new Error('Florence-2 is only supported for describe')
    const curated=Object.hasOwn(manifests,id) && dtype===(id===visionModels.detailed?'q4':id.includes('speecht5')?'fp32':'q8') && (!options.revision||options.revision===manifests[id].revision)
    if(curated){
      const path=await this.verified.prepare(id,options.signal)
      return {path,verified:true}
    }
    if(!options.allowUnverifiedModel)throw new Error('No verified manifest for requested model/dtype; set allowUnverifiedModel explicitly to use your own model')
    return {path:id,verified:false}
  }
  async run(task: Task,input:unknown, parameters:Record<string,unknown>, options:TaskOptions = {}) {
    options.signal?.throwIfAborted()
    const route=routes[task]
    const model=options.model ?? route.model
    const dtype=options.dtype ?? (model===visionModels.detailed?'q4':route.dtype)
    if(model===embeddingModels.multilingual&&task!=='embed')throw new Error('Multilingual MiniLM is only supported for embed')
    if(model===visionModels.detailed&&task!=='describe')throw new Error('Florence-2 is only supported for describe')
    const key=JSON.stringify([task,model,dtype,options.revision,options.allowUnverifiedModel])
    const hf=await import('@huggingface/transformers')
    // Library warnings (tokenizer support notes, default-language notices) are not actionable for SDK users.
    if(hf.env.logLevel===hf.LogLevel.WARNING)hf.env.logLevel=hf.LogLevel.ERROR
    let entry=this.loaded.get(key)
    if(entry){this.loaded.delete(key);this.loaded.set(key,entry)}
    else {
      const prepared=await this.prepare(task,options)
      // In low-memory mode free the old model first; otherwise load first so a failed load keeps the cache intact.
      if(this.maxLoaded===1)await this.evict(0)
      const localOnly=prepared.verified||this.offline
      const threads=this.threads??((task==='embed'||task==='qa')?Math.min(2,availableParallelism()):undefined)
      // Verified models load only from their local pinned asset directory.
      const config={
        device:'cpu',dtype,cache_dir:resolve(this.cacheDir),local_files_only:localOnly,revision:prepared.verified?undefined:options.revision,
        ...(threads?{session_options:{intraOpNumThreads:threads,interOpNumThreads:1}}:{}),
        progress_callback: this.progress as ((event:unknown)=>void)|undefined,
      } as const
      let pipe:Pipe
      if(model===visionModels.detailed){
        const vision=await hf.Florence2ForConditionalGeneration.from_pretrained(prepared.path,config)
        try{
          const processor=await hf.AutoProcessor.from_pretrained(prepared.path,config) as unknown as {construct_prompts(task:string):string; (image:unknown,prompt:string):Promise<Record<string,unknown>>;batch_decode(ids:unknown,options:unknown):string[];post_process_generation(text:string,task:string,size:unknown):Record<string,string>}
          const caption=async(image:unknown,params:unknown)=>{
            const mode='<CAPTION>'
            const inputs=await processor(image,processor.construct_prompts(mode))
            const generated=await vision.generate({...inputs,...params as Record<string,unknown>})
            return [{generated_text:processor.post_process_generation(processor.batch_decode(generated,{skip_special_tokens:false})[0],mode,(image as {size:unknown}).size)[mode]}]
          }
          pipe=Object.assign(caption,{dispose:async()=>{await vision.dispose()}})
        }catch(e){await vision.dispose();throw e}
      }else pipe=await hf.pipeline(route.pipeline as Parameters<typeof hf.pipeline>[0],prepared.path,config) as unknown as Pipe
      entry={pipe}
      await this.evict(this.maxLoaded-1)
      this.loaded.set(key,entry)
      const modelType=(pipe as unknown as {model?:{config?:{model_type?:string}}}).model?.config?.model_type
      if (task==='speak' && (modelType==='speecht5'||model.toLowerCase().includes('speecht5'))) {
        try {
          const processor=await hf.AutoProcessor.from_pretrained(prepared.path,{cache_dir:resolve(this.cacheDir),local_files_only:localOnly})
          ;(pipe as unknown as {processor:typeof processor}).processor=processor
          const vocoderPath=await this.verified.prepare('Xenova/speecht5_hifigan',options.signal)
          const vocoder=await hf.SpeechT5HifiGan.from_pretrained(vocoderPath,{device:'cpu',dtype:'fp32',cache_dir:resolve(this.cacheDir),local_files_only:true,...(this.threads?{session_options:{intraOpNumThreads:this.threads,interOpNumThreads:1}}:{})})
          ;(pipe as unknown as {vocoder:typeof vocoder}).vocoder=vocoder
          entry.vocoder=vocoder
        } catch(e){this.loaded.delete(key);await dispose(entry);throw e}
      }
    }
    options.signal?.throwIfAborted()
    const pipe=entry.pipe
    let result:unknown
    if(task==='qa') {
      const {question,contexts}=input as QAInput
      const qa=pipe as unknown as {
        tokenizer:InstanceType<typeof hf.PreTrainedTokenizer>
        model:(inputs:unknown)=>Promise<{start_logits:{tolist():unknown};end_logits:{tolist():unknown}}>
      }
      const tok=qa.tokenizer
      const inputs=tok(contexts.map(()=>question),{text_pair:contexts,padding:true,truncation:true,max_length:512})
      const logits=await qa.model(inputs)
      const ids=inputs.input_ids.tolist() as number[][]
      const masks=inputs.attention_mask.tolist() as number[][]
      const starts=logits.start_logits.tolist() as number[][]
      const ends=logits.end_logits.tolist() as number[][]
      if(tok.sep_token_id==null||tok.bos_token_id==null)throw Error('QA requires a SQuAD2-compatible CLS/SEP tokenizer')
      result=ids.map((row,i)=>{
        const span=bestSpan(row.map(Number),masks[i].map(Number),starts[i],ends[i],tok.sep_token_id!,tok.bos_token_id!,tok.all_special_ids.map(Number))
        return span?{answer:tok.decode(row.slice(span.start,span.end+1),{skip_special_tokens:true,clean_up_tokenization_spaces:false}),margin:span.margin}:null
      })
    } else if(task==='describe') {
      // A string is always a local path; never pass a URL or prompt content to a downloader.
      const bytes=typeof input==='string' ? await readFile(input) : input
      if (!(bytes instanceof Uint8Array)) throw new Error('Image must be a local path or Uint8Array')
      const image=await hf.RawImage.read(new Blob([Uint8Array.from(bytes)]))
      result=await pipe(image,parameters)
    } else if(task==='classify') {
      const {labels,...rest}=parameters
      result=await pipe(input,labels,rest)
    } else if (task==='speak'&&entry.vocoder) {
      // SpeechT5 returns a 1-D waveform; the generic pipeline in 4.3.2
      // incorrectly assumes batched 2-D output. Use its native model API.
      const speechPipe=pipe as unknown as {model:InstanceType<typeof hf.SpeechT5ForTextToSpeech>;tokenizer:InstanceType<typeof hf.PreTrainedTokenizer>;processor:{feature_extractor:{config:{sampling_rate:number}}}}
      const speaker=parameters.speaker_embeddings as Float32Array|undefined??await this.defaultSpeaker(options.signal)
      const {input_ids}=speechPipe.tokenizer(input as string,{truncation:true})
      const {waveform}=await speechPipe.model.generate_speech(input_ids,new hf.Tensor('float32',speaker,[1,speaker.length]),{vocoder:entry.vocoder})
      if(!waveform||!(waveform.data instanceof Float32Array)||!waveform.data.length)throw new Error('SpeechT5 produced no audio')
      result={audio:Float32Array.from(waveform.data),sampling_rate:speechPipe.processor.feature_extractor.config.sampling_rate}
    } else result=await pipe(input,parameters)
    options.signal?.throwIfAborted()
    return result
  }
  private async defaultSpeaker(signal?:AbortSignal):Promise<Float32Array>{
    const b=await readFile(await this.verified.speaker(signal))
    const output=new Float32Array(512);for(let i=0;i<512;i++)output[i]=b.readFloatLE(i*4)
    if(output.some(x=>!Number.isFinite(x)))throw new Error('Invalid speaker embeddings')
    return output
  }
  /** Dispose least recently used models until at most `keep` remain. Disposal failures never block loading. */
  private async evict(keep:number){
    while(this.loaded.size>keep){const [oldest,old]=this.loaded.entries().next().value!;this.loaded.delete(oldest);await dispose(old).catch(()=>{})}
  }
  async close() {
    const all=[...this.loaded.values()];this.loaded.clear()
    const failures=(await Promise.allSettled(all.map(dispose))).filter(r=>r.status==='rejected')
    if(failures.length)throw (failures[0] as PromiseRejectedResult).reason
  }
}

export function encodeWav(samples: Float32Array, rate: number): Buffer {
  if(!Number.isInteger(rate)||rate<=0||rate>192000) throw new Error('Invalid sample rate')
  const buffer=Buffer.alloc(44+samples.length*2)
  buffer.write('RIFF',0);buffer.writeUInt32LE(buffer.length-8,4);buffer.write('WAVEfmt ',8)
  buffer.writeUInt32LE(16,16); buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(1,22)
  buffer.writeUInt32LE(rate,24);buffer.writeUInt32LE(rate*2,28);buffer.writeUInt16LE(2,32);buffer.writeUInt16LE(16,34)
  buffer.write('data',36);buffer.writeUInt32LE(samples.length*2,40)
  for(let i=0;i<samples.length;i++){const x=Math.max(-1,Math.min(1, samples[i]));buffer.writeInt16LE(Math.round(x*(x<0?32768:32767)),44+i*2)}
  return buffer
}
export function decodeWav(data: Uint8Array, targetRate=16000): Float32Array {
  const b=Buffer.from(data)
  if(b.length<44||b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WAVE')throw new Error('Expected WAV audio')
  let format=0,channels=0,rate=0,bits=0,block=0;let audio:Buffer|undefined
  for(let p=12;p+8<=b.length;){const id=b.toString('ascii',p,p+4),n=b.readUInt32LE(p+4),start=p+8;if(start+n>b.length)throw new Error('Truncated WAV chunk')
    if(id==='fmt '){if(n<16)throw new Error('Invalid WAV format');format=b.readUInt16LE(start);channels=b.readUInt16LE(start+2);rate=b.readUInt32LE(start+4);block=b.readUInt16LE(start+12);bits=b.readUInt16LE(start+14)}
    if(id==='data')audio=b.subarray(start,start+n)
    p=start+n+(n%2)
  }
  if(!audio||!channels||!rate||!((format===1&&bits===16)||(format===3&&bits===32))||block!==channels*bits/8)throw new Error('Only PCM16 or float32 WAV supported')
  const mono=new Float32Array(Math.floor(audio.length/block))
  for(let i=0;i<mono.length;i++){let v=0;for(let c=0;c<channels;c++){const at=i*block+c*bits/8;v+=format===1?audio.readInt16LE(at)/32768:audio.readFloatLE(at)}mono[i]=v/channels}
  if(rate===targetRate)return mono
  const out=new Float32Array(Math.floor(mono.length*targetRate/rate))
  for(let i=0;i<out.length;i++){const pos=i*rate/targetRate,j=Math.floor(pos);out[i]=mono[j]+(mono[Math.min(j+1,mono.length-1)]-mono[j])*(pos-j)}
  return out
}
