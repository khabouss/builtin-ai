// Disjoint, deterministic sample; no selection by problem text or answer.
import {digest,indices as previousIndices,source,sourceHash,totalRows,normalize} from './gsm8k-core.mjs'
import {indices as previousCalculatorIndices,numeric,summarize,paired} from './gsm8k-calculator-core.mjs'
import {createCalculatorTool} from '../dist/index.js'
export {numeric,summarize,paired}
export {source,sourceHash,totalRows,digest}
export const protocol='local-ai-gsm8k-constrained-v1'
export const settings=Object.freeze({temperature:0,contextSize:2048,toolMaxTokens:64})
export const toolDescription='Translate the requested arithmetic into an expression using only decimal numbers, +, -, *, / and parentheses. Do not compute the answer yourself.'
export const toolSchema={type:'object',properties:{expression:{type:'string'}},required:['expression'],additionalProperties:false}
export function indices(){
 const excluded=new Set([...previousIndices(),...previousCalculatorIndices()])
 return Array.from({length:totalRows},(_,i)=>({i,h:digest(protocol+':'+i)}))
  .filter(x=>!excluded.has(x.i)).sort((a,b)=>a.h<b.h?-1:a.h>b.h?1:a.i-b.i)
  .slice(0,20).map(x=>x.i).sort((a,b)=>a-b)
}
export function prepare(raw){
 if(digest(raw)!==sourceHash)throw Error('Pinned dataset hash mismatch')
 const all=raw.toString('utf8').trim().split('\n').map(JSON.parse)
 if(all.length!==totalRows)throw Error('Unexpected row count')
 const cases=indices().map(index=>{
  const row=all[index],expected=numeric(normalize(row.answer))
  if(typeof row.question!=='string'||expected===null)throw Error('Invalid reference at '+index)
  return {index,rowHash:digest(JSON.stringify([row.question,row.answer])),prompt:row.question,expected}
 })
 return cases
}
export function manifest(cases){
 if(JSON.stringify(cases.map(c=>c.index))!==JSON.stringify(indices())||cases.some(c=>typeof c.expected!=='string'||numeric(c.expected)!==c.expected||typeof c.prompt!=='string'||!(/^[a-f0-9]{64}$/).test(c.rowHash)))throw Error('Unexpected sample')
 return {protocol,source,sourceHash,totalRows,settings,toolDescription,toolSchema,grammar:createCalculatorTool({constrained:true}).grammar,rows:cases.map(({index,rowHash,prompt,expected})=>({index,rowHash,promptHash:digest(prompt),expected}))}
}
