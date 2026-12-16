// Exploratory follow-up to the free-text protocol; deliberately reuses its
// frozen sample. This is not an independent holdout or a routing calibration.
import {numberToken,digest,indices,paired} from './gsm8k-core.mjs'
export const protocol='local-ai-gsm8k-structured-exploratory-v1'
export const maxTokens=32
export const schema={type:'object',properties:{answer:{type:'integer'}},required:['answer'],additionalProperties:false}
export const system='Solve the problem internally and return only the final numeric answer in the requested JSON object.'
const prefix='Solve the word problem. Show brief calculations, then end with a new line containing #### followed by only the final numeric answer, without units.\nProblem: '
export function structuredCases(cases){
 return cases.map(c=>{
  if(!c.prompt.startsWith(prefix))throw Error('Primary prompt prefix changed')
  const prompt='Solve the following arithmetic word problem. Return the final integer answer in JSON.\nProblem: '+c.prompt.slice(prefix.length)
  return {...c,prompt,promptHash:digest(JSON.stringify([system,prompt,schema]))}
 })
}
export function normalize(response){
 if(typeof response!=='string')return null
 try{
  const data=JSON.parse(response)
  if(!data||Array.isArray(data)||typeof data!=='object'||Object.keys(data).length!==1||!Object.hasOwn(data,'answer')||!Number.isSafeInteger(data.answer))return null
  return numberToken(String(data.answer))
 }catch{return null}
}
export function summarize(records){
 if(JSON.stringify(records.map(r=>r.index))!==JSON.stringify(indices()))throw Error('Incomplete or reordered run')
 return {correct:records.filter(r=>r.pass).length,total:records.length,invalid:records.filter(r=>r.normalized===null).length,wrongNumeric:records.filter(r=>r.normalized!==null&&!r.pass).length,errors:records.filter(r=>r.error!==null).length,truncated:records.filter(r=>r.metadata?.finishReason==='length').length,meanMs:records.reduce((s,r)=>s+r.ms,0)/records.length}
}
export {paired}
