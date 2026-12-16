// Disjoint, deterministic sample; no selection by problem text or answer.
import {digest,indices as previousIndices,source,sourceHash,totalRows,normalize,numberToken} from './gsm8k-core.mjs'
export {source,sourceHash,totalRows,digest}
export const protocol='local-ai-gsm8k-calculator-v1'
export const settings=Object.freeze({temperature:0,contextSize:2048,directMaxTokens:32,toolMaxTokens:64})
export const directSystem='Solve the word problem. Reply with only the final number, as an integer, decimal or fraction. No explanation or unit.'
export const toolDescription='Translate the requested arithmetic into an expression using only decimal numbers, +, -, *, / and parentheses. Do not compute the answer yourself.'
export const toolSchema={type:'object',properties:{expression:{type:'string'}},required:['expression'],additionalProperties:false}
export function indices(){
 const excluded=new Set(previousIndices())
 return Array.from({length:totalRows},(_,i)=>({i,h:digest(protocol+':'+i)}))
  .filter(x=>!excluded.has(x.i)).sort((a,b)=>a.h<b.h?-1:a.h>b.h?1:a.i-b.i)
  .slice(0,20).map(x=>x.i).sort((a,b)=>a-b)
}
// Independent exact rational normalizer for numeric answers only; does not
// use the SDK calculator and does not accept expressions or prose.
export function numeric(raw){
 if(typeof raw!=='string'||raw.length>1024)return null
 const s=raw.trim()
 let n,d
 const f=s.match(/^([+-]?\d+)\s*\/\s*([+-]?\d+)$/)
 if(f){n=BigInt(f[1]);d=BigInt(f[2])}
 else{
  const v=numberToken(s)
  if(v===null)return null
  const [whole,decimal='']=v.split('.')
  n=BigInt(whole+decimal);d=10n**BigInt(decimal.length)
 }
 if(d===0n)return null
 if(d<0n){n=-n;d=-d}
 let a=n<0n?-n:n,b=d
 while(b){[a,b]=[b,a%b]}
 n/=a;d/=a
 return d===1n?String(n):n+'/'+d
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
 return {protocol,source,sourceHash,totalRows,settings,directSystem,toolDescription,toolSchema,rows:cases.map(({index,rowHash,prompt,expected})=>({index,rowHash,promptHash:digest(prompt),expected}))}
}
export function summarize(records,rows){
 if(JSON.stringify(records.map(r=>[r.index,r.expected]))!==JSON.stringify(rows.map(r=>[r.index,r.expected])))throw Error('Incomplete or unpaired run')
 return {total:records.length,correct:records.filter(r=>r.pass).length,invalid:records.filter(r=>r.normalized===null).length,wrongNumeric:records.filter(r=>r.normalized!==null&&!r.pass).length,errors:records.filter(r=>r.error!==null).length,truncated:records.filter(r=>r.metadata?.finishReason==='length').length,meanMs:records.reduce((s,r)=>s+r.ms,0)/records.length}
}
export function paired(direct,tool,rows){
 summarize(direct,rows);summarize(tool,rows)
 return {bothCorrect:direct.filter((r,i)=>r.pass&&tool[i].pass).length,directOnly:direct.filter((r,i)=>r.pass&&!tool[i].pass).length,toolOnly:direct.filter((r,i)=>!r.pass&&tool[i].pass).length,neither:direct.filter((r,i)=>!r.pass&&!tool[i].pass).length}
}
