import {createHash} from 'node:crypto'
export const protocol='local-ai-boolq-v1'
export const sampleSize=24
export const totalRows=3270
export const source='https://datasets-server.huggingface.co/rows?dataset=google%2Fboolq&config=default&split=validation'
export const digest=s=>createHash('sha256').update(s).digest('hex')
export function indices(){
 return Array.from({length:totalRows},(_,i)=>({i,h:digest(protocol+':'+i)}))
  .sort((a,b)=>a.h<b.h?-1:a.h>b.h?1:a.i-b.i).slice(0,sampleSize).map(x=>x.i).sort((a,b)=>a-b)
}
export function prepare(index,row){
 if(!indices().includes(index)||typeof row.question!=='string'||typeof row.passage!=='string'||typeof row.answer!=='boolean')throw Error('Invalid BoolQ row')
 const prompt='Answer based only on the passage. Reply with only yes or no.\nPassage: '+row.passage+'\nQuestion: '+row.question.replace(/\?$/,'')+'?'
 return {index,rowHash:digest(JSON.stringify([row.question,row.passage,row.answer])),prompt,expected:row.answer?'yes':'no'}
}
export function verify(cases,manifest){
 if(!Array.isArray(cases)||JSON.stringify(cases.map(c=>c.index))!==JSON.stringify(indices())||cases.some(c=>!['yes','no'].includes(c.expected)||typeof c.prompt!=='string'||!(/^[a-f0-9]{64}$/).test(c.rowHash)))throw Error('Unexpected sample')
 const rows=cases.map(({index,rowHash,prompt,expected})=>({index,rowHash,promptHash:digest(prompt),expected}))
 if(manifest&&(manifest.protocol!==protocol||manifest.source!==source||JSON.stringify(rows)!==JSON.stringify(manifest.rows)))throw Error('Frozen sample changed')
 return rows
}
export function normalize(output){return typeof output==='string'&&/^(yes|no)\.?$/i.test(output.trim())?output.trim().toLowerCase().replace(/\.$/,''):null}
export function summarize(records){
 if(JSON.stringify(records.map(r=>r.index))!==JSON.stringify(indices()))throw Error('Incomplete or reordered run')
 const correct=records.filter(r=>r.pass===true).length
 const labels=Object.fromEntries(['yes','no'].map(label=>[label,{total:records.filter(r=>r.expected===label).length,correct:records.filter(r=>r.expected===label&&r.pass===true).length}]))
 return {correct,total:records.length,invalid:records.filter(r=>r.normalized===null).length,errors:records.filter(r=>r.error!==null).length,labels,meanMs:records.reduce((s,r)=>s+r.ms,0)/records.length}
}
export function paired(a,b){
 summarize(a);summarize(b)
 if(a.some((r,i)=>r.expected!==b[i].expected))throw Error('Unpaired answers')
 return {bothCorrect:a.filter((r,i)=>r.pass&&b[i].pass).length,smallOnly:a.filter((r,i)=>r.pass&&!b[i].pass).length,mediumOnly:a.filter((r,i)=>!r.pass&&b[i].pass).length,bothWrong:a.filter((r,i)=>!r.pass&&!b[i].pass).length}
}
