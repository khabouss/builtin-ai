import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {indices as prior} from '../bench/gsm8k-core.mjs'
import {indices,numeric,prepare,manifest,settings,summarize,paired} from '../bench/gsm8k-calculator-core.mjs'
import {createCalculatorTool} from '../dist/index.js'
const frozen=JSON.parse(await readFile(new URL('../bench/gsm8k-calculator-manifest.json',import.meta.url),'utf8'))
test('calculator holdout is deterministic, disjoint and frozen before inference',()=>{
 const rows=indices();assert.equal(rows.length,20);assert.equal(new Set(rows).size,20)
 assert.ok(rows.every(i=>!prior().includes(i)))
 assert.deepEqual(rows,frozen.rows.map(r=>r.index))
 assert.deepEqual(frozen.settings,settings)
 const tool=createCalculatorTool()
 assert.deepEqual(frozen.toolSchema,tool.schema);assert.equal(frozen.toolDescription,tool.description)
})
test('independent exact numeric scorer accepts equivalent rationals and rejects prose and expressions',()=>{
 for(const [input,output] of [['-0.50','-1/2'],['01,234','1234'],['1,23',null],['1,234.50','2469/2'],['+2 / -4','-1/2'],['-0','0'],['00042','42'],['9007199254740993','9007199254740993'],['0/99','0'],['1/0',null],['2+2',null],['4 dollars',null],['4\n5',null],['#### 4',null],['1e3',null],[null,null],['1'.repeat(1025),null]])assert.equal(numeric(input),output,input)
})
test('dataset hash and missing/invalid sample are rejected',()=>{
 assert.throws(()=>prepare(Buffer.from('changed')),/hash mismatch/)
 assert.throws(()=>manifest([]),/Unexpected sample/)
 assert.throws(()=>manifest(frozen.rows.map(r=>({...r,prompt:'fake',expected:null}))),/Unexpected sample/)
})
test('paired accounting rejects missing, reordered or mismatched reference rows',()=>{
 const a=frozen.rows.map((r,i)=>({...r,pass:i<5,normalized:i<5?r.expected:null,error:null,ms:2,metadata:null}))
 const b=a.map((r,i)=>({...r,pass:i>=3&&i<8,normalized:i>=3&&i<8?r.expected:null}))
 assert.deepEqual(paired(a,b,frozen.rows),{bothCorrect:2,directOnly:3,toolOnly:3,neither:12})
 assert.equal(summarize(a,frozen.rows).correct,5)
 assert.throws(()=>paired(a,b.slice(1),frozen.rows),/Incomplete/)
 assert.throws(()=>paired(a,[...b].reverse(),frozen.rows),/Incomplete/)
 assert.throws(()=>paired(a,b.map(r=>({...r,expected:'bad'})),frozen.rows),/Incomplete/)
})
