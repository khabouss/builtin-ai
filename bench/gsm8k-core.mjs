import {createHash} from 'node:crypto'
export const protocol='local-ai-gsm8k-v1'
export const sampleSize=20
export const totalRows=1319
export const source='https://raw.githubusercontent.com/openai/grade-school-math/3101c7d5072418e28b9008a6636bde82a006892c/grade_school_math/data/test.jsonl'
export const sourceHash='3730d312f6e3440559ace48831e51066acaca737f6eabec99bccb9e4b3c39d14'
export const maxTokens=96
export const digest=s=>createHash('sha256').update(s).digest('hex')
export function indices(){
 return Array.from({length:totalRows},(_,i)=>({i,h:digest(protocol+':'+i)}))
  .sort((a,b)=>a.h<b.h?-1:a.h>b.h?1:a.i-b.i).slice(0,sampleSize).map(x=>x.i).sort((a,b)=>a-b)
}
// Exact decimal normalization without floating point rounding or expression evaluation.
export function numberToken(raw){
 if(typeof raw!=='string')return null
 const s=raw.trim()
 if(!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s))return null
 const sign=s[0]==='-'?'-':''
 const [integer,fraction='']=s.replace(/^[+-]/,'').replace(/,/g,'').split('.')
 const i=integer.replace(/^0+(?=\d)/,'')
 const f=fraction.replace(/0+$/,'')
 return (i==='0'&&!f?'':sign)+i+(f?'.'+f:'')
}
// Require exactly one marker on the final nonblank line. Intermediate numbers
// and explanations alone are not answers; no post-hoc extraction heuristics.
export function normalize(output){
 if(typeof output!=='string'||(output.match(/####/g)??[]).length!==1)return null
 const last=output.trim().split(/\r?\n/).at(-1)
 const match=last.match(/^####\s+(.+)$/)
 return match?numberToken(match[1]):null
}
export function prepare(index,row){
 if(!indices().includes(index)||typeof row.question!=='string'||typeof row.answer!=='string')throw Error('Invalid GSM8K row')
 const expected=normalize(row.answer)
 if(expected===null)throw Error('Invalid GSM8K reference answer at '+index)
 const prompt='Solve the word problem. Show brief calculations, then end with a new line containing #### followed by only the final numeric answer, without units.\nProblem: '+row.question
 return {index,rowHash:digest(JSON.stringify([row.question,row.answer])),prompt,expected}
}
export function verify(cases,manifest){
 if(!Array.isArray(cases)||JSON.stringify(cases.map(c=>c.index))!==JSON.stringify(indices())||cases.some(c=>typeof c.expected!=='string'||numberToken(c.expected)!==c.expected||typeof c.prompt!=='string'||!(/^[a-f0-9]{64}$/).test(c.rowHash)))throw Error('Unexpected sample')
 const rows=cases.map(({index,rowHash,prompt,expected})=>({index,rowHash,promptHash:digest(prompt),expected}))
 if(manifest&&(manifest.protocol!==protocol||manifest.source!==source||manifest.sourceHash!==sourceHash||manifest.totalRows!==totalRows||JSON.stringify(rows)!==JSON.stringify(manifest.rows)))throw Error('Frozen sample changed')
 return rows
}
export function summarize(records){
 if(JSON.stringify(records.map(r=>r.index))!==JSON.stringify(indices()))throw Error('Incomplete or reordered run')
 const correct=records.filter(r=>r.pass===true).length
 return {correct,total:records.length,invalid:records.filter(r=>r.normalized===null).length,wrongNumeric:records.filter(r=>r.normalized!==null&&!r.pass).length,errors:records.filter(r=>r.error!==null).length,truncated:records.filter(r=>r.metadata?.finishReason==='length').length,meanMs:records.reduce((s,r)=>s+r.ms,0)/records.length}
}
export function paired(a,b){
 summarize(a);summarize(b)
 if(a.some((r,i)=>r.expected!==b[i].expected))throw Error('Unpaired answers')
 return {bothCorrect:a.filter((r,i)=>r.pass&&b[i].pass).length,smallOnly:a.filter((r,i)=>r.pass&&!b[i].pass).length,mediumOnly:a.filter((r,i)=>!r.pass&&b[i].pass).length,bothWrong:a.filter((r,i)=>!r.pass&&!b[i].pass).length}
}
