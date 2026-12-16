import test from 'node:test'
import assert from 'node:assert/strict'
import {indices,prepare,verify,normalize,numberToken,summarize,paired,sampleSize,totalRows,protocol,source,sourceHash} from '../bench/gsm8k-core.mjs'
test('GSM8K sample is deterministic, unique and from the entire test split',()=>{
 const ids=indices()
 assert.equal(ids.length,sampleSize);assert.equal(new Set(ids).size,sampleSize)
 assert.deepEqual(ids,indices());assert.ok(ids.every(i=>i>=0&&i<totalRows))
})
test('exact number normalization handles signs, comma grouping and zeros without floating point rounding',()=>{
 for(const [x,y] of [['1,250','1250'],['-000.0','0'],['+5.2000','5.2'],['-0.25','-0.25'],['9007199254740993','9007199254740993'],['1,2',null],['12 dollars',null],['1e3',null],['1/2',null],['Infinity',null],['',null]])assert.equal(numberToken(x),y)
})
test('final numeric marker required, no ambiguity or intermediate number extraction',()=>{
 for(const [x,y] of [['work 2+2\n#### 4','4'],['#### 4\n','4'],['#### 1,200.0','1200'],['4',null],['work 4\n#### 4 dollars',null],['#### 4\nMore',null],['#### 4\n#### 5',null],['####4',null],['the answer is 4',null],['#### 4 or 5',null],[null,null]])assert.equal(normalize(x),y)
})
test('manifest rejects changes in data, expected answers, prompt, sample order and source hash',()=>{
 const cases=indices().map(index=>prepare(index,{question:'q'+index,answer:'work\n#### 4'}))
 const manifest={protocol,source,sourceHash,totalRows,rows:verify(cases)}
 assert.deepEqual(verify(cases,manifest),manifest.rows)
 assert.throws(()=>verify([{...cases[0],prompt:'changed'},...cases.slice(1)],manifest),/changed/)
 assert.throws(()=>verify([{...cases[0],expected:'5'},...cases.slice(1)],manifest),/changed/)
 assert.throws(()=>verify([...cases].reverse(),manifest),/sample/)
 assert.throws(()=>verify(cases,{...manifest,sourceHash:'changed'}),/changed/)
 assert.throws(()=>prepare(indices()[0],{question:'q',answer:'invalid'}),/reference/)
})
test('summary distinguishes invalid, wrong numeric, runtime error and length limit',()=>{
 const a=indices().map((index,i)=>({index,expected:'4',normalized:i===0?'4':i===1?'3':null,pass:i===0,ms:15,error:i===2?'failure':null,metadata:i===3?{finishReason:'length'}:null}))
 const b=a.map((r,i)=>({...r,pass:i===1}))
 const s=summarize(a)
 assert.equal(s.correct,1);assert.equal(s.invalid,18);assert.equal(s.wrongNumeric,1);assert.equal(s.errors,1);assert.equal(s.truncated,1)
 assert.deepEqual(paired(a,b),{bothCorrect:0,smallOnly:1,mediumOnly:1,bothWrong:18})
 assert.throws(()=>summarize(a.slice(1)),/Incomplete/)
})
