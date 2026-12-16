import type { SearchHit } from './semantic.js'
import type { TaskOptions } from './tasks.js'

export interface AskOptions extends TaskOptions {
  /** Number of candidate chunks, 1–10 (default 3). */
  limit?:number
  /** Cosine retrieval cutoff, default 0.25. */
  minRetrievalScore?:number
  /** Best span logits minus null logits; not a calibrated probability. Default 1. */
  minAnswerMargin?:number
}
export interface AnswerSource {documentId:string;title?:string;chunkIndex:number;start:number;end:number;quote:string;retrievalScore:number;answerMargin:number}
export type GroundedAnswer =
  | {status:'answered';answer:string;sources:[AnswerSource]}
  | {status:'insufficient_evidence';answer:null;sources:[];reason:'no_relevant_chunks'|'no_supported_span'}
// 3 abstained on simple single-sentence answers (observed margins of about 2.5); 1 still rejects null-preferred spans.
export const defaultAnswerMargin=1
export interface RawSpan {answer:string; margin:number}
export interface QAInput {question:string;contexts:string[]}
export function validateAsk(question:string,options:AskOptions){
  if(typeof question!=='string'||!question.trim()||question.length>500)throw Error('Question must contain 1–500 characters')
  const limit=options.limit??3,minScore=options.minRetrievalScore??0.25,minMargin=options.minAnswerMargin??defaultAnswerMargin
  if(!Number.isSafeInteger(limit)||limit<1||limit>10)throw Error('QA limit must be an integer 1–10')
  if(!Number.isFinite(minScore)||minScore< -1||minScore>1)throw Error('Invalid QA retrieval cutoff')
  if(!Number.isFinite(minMargin)||minMargin<0)throw Error('QA margin must be finite and nonnegative')
  return {limit,minScore,minMargin}
}
/** Best bounded contiguous context span, relative to the SQuAD2 CLS null score. */
export function bestSpan(ids:number[],mask:number[],starts:number[],ends:number[],sep:number,cls:number,special:number[]){
  if(ids.length!==mask.length||ids.length!==starts.length||ids.length!==ends.length||ids[0]!==cls||starts.some(x=>!Number.isFinite(x))||ends.some(x=>!Number.isFinite(x)))throw Error('Invalid QA model output')
  const boundary=ids.indexOf(sep)
  if(boundary<1)throw Error('Missing QA separator')
  const ignored=new Set(special)
  const nullScore=starts[0]+ends[0]
  let best:{start:number;end:number;margin:number}|null=null
  for(let i=boundary+1;i<ids.length;i++){
    if(!mask[i]||ignored.has(ids[i]))continue
    for(let j=i;j<Math.min(i+32,ids.length);j++){
      if(!mask[j]||ignored.has(ids[j]))break
      const margin=starts[i]+ends[j]-nullScore
      if(!best||margin>best.margin)best={start:i,end:j,margin}
    }
  }
  return best
}
/** Never trust a backend's text or offsets; independently validate the exact quote. */
export function groundAnswer(hits:SearchHit[],raw:unknown,minMargin:number):GroundedAnswer{
  if(!Array.isArray(raw)||raw.length!==hits.length)throw Error('Invalid QA batch output')
  let best:AnswerSource|undefined
  for(let i=0;i<hits.length;i++){
    const item=raw[i] as RawSpan|null
    if(item===null)continue
    if(!item||typeof item.answer!=='string'||!Number.isFinite(item.margin))throw Error('Invalid QA span')
    const hit=hits[i],quote=item.answer.trim()
    if(!quote||item.margin<minMargin)continue
    // The model's span is only trusted as a verbatim quote; when it repeats, cite the first occurrence.
    const at=hit.text.indexOf(quote)
    if(at<0)continue
    if(!best||item.margin>best.answerMargin)best={documentId:hit.documentId,title:hit.title,chunkIndex:hit.index,start:hit.start+at,end:hit.start+at+quote.length,quote,retrievalScore:hit.score,answerMargin:item.margin}
  }
  return best?{status:'answered',answer:best.quote,sources:[best]}:{status:'insufficient_evidence',answer:null,sources:[],reason:'no_supported_span'}
}
