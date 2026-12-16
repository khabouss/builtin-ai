import test from 'node:test'
import assert from 'node:assert/strict'
import {indices,prepare,verify,normalize,summarize,paired,sampleSize,totalRows,protocol,source} from '../bench/boolq-core.mjs'
test('public sample is deterministic, unique and drawn across the full split',()=>{
 const ids=indices()
 assert.equal(ids.length,sampleSize);assert.equal(new Set(ids).size,sampleSize)
 assert.deepEqual(ids,indices());assert.ok(ids.every(i=>i>=0&&i<totalRows))
})
test('strict scorer accepts only unambiguous direct yes/no',()=>{
 for(const [x,y] of [['YES.','yes'],[' no ','no'],['Yes, because',null],['yes or no',null],['true',null],[null,null]])assert.equal(normalize(x),y)
})
test('frozen manifest rejects altered prompt, label or order',()=>{
 const cases=indices().map(index=>prepare(index,{question:'q'+index,passage:'p',answer:true}))
 const manifest={protocol,source,rows:verify(cases)}
 assert.deepEqual(verify(cases,manifest),manifest.rows)
 assert.throws(()=>verify([{...cases[0],prompt:'changed'},...cases.slice(1)],manifest),/changed/)
 assert.throws(()=>verify([{...cases[0],expected:'no'},...cases.slice(1)],manifest),/changed/)
 assert.throws(()=>verify([...cases].reverse(),manifest),/sample/)
})
test('summary and paired results reject incomplete runs and preserve failures',()=>{
 const a=indices().map((index,i)=>({index,expected:'yes',normalized:i===0?'yes':null,pass:i===0,ms:15,error:i===1?'failure':null}))
 const b=a.map((r,i)=>({...r,pass:i===1}))
 assert.equal(summarize(a).correct,1);assert.equal(summarize(a).invalid,23);assert.equal(summarize(a).errors,1)
 assert.deepEqual(paired(a,b),{bothCorrect:0,smallOnly:1,mediumOnly:1,bothWrong:22})
 assert.throws(()=>summarize(a.slice(1)),/Incomplete/)
})
