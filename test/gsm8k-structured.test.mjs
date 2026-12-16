import test from 'node:test'
import assert from 'node:assert/strict'
import {indices,prepare} from '../bench/gsm8k-core.mjs'
import {structuredCases,normalize,summarize} from '../bench/gsm8k-structured-core.mjs'
test('structured response requires one safe integer field and valid JSON',()=>{
 for(const [x,y] of [['{"answer":42}','42'],['{"answer":-2}','-2'],['{"answer":3.0}','3'],['{"answer":0}','0'],['{"answer":"42"}',null],['{"answer":3.5}',null],['{"answer":9007199254740993}',null],['{"answer":42,"extra":1}',null],['{"answer":42',null],['42',null],['[42]',null]])assert.equal(normalize(x),y)
})
test('structured prompt derives only from frozen question without expected label or reference reasoning',()=>{
 const input=indices().map(index=>prepare(index,{question:'question '+index,answer:'secret work\n#### 987654321'}))
 const rows=structuredCases(input)
 assert.deepEqual(rows,structuredCases(input))
 assert.ok(rows.every(r=>r.prompt.includes('question '+r.index)&&!r.prompt.includes('987654321')&&!r.prompt.includes('secret work')))
 assert.throws(()=>structuredCases([{prompt:'wrong'}]),/prefix/)
 assert.throws(()=>summarize([]),/Incomplete/)
})
