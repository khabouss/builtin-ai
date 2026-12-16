import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {models,calculate} from '../dist/index.js'
import {indices,numeric,summarize,paired} from '../bench/gsm8k-calculator-core.mjs'
const dir=resolve(process.argv[2]??'bench/gsm8k-calculator-v17')
const read=p=>readFile(p,'utf8').then(JSON.parse)
const frozen=await read(new URL('../bench/gsm8k-calculator-manifest.json',import.meta.url))
assert.deepEqual(frozen.rows.map(r=>r.index),indices())
const report=await read(join(dir,'report.json'))
assert.deepEqual(report.manifest,frozen);assert.equal(report.results.length,4)
let count=0
for(const [i,profile] of ['fast','quality'].entries())for(const [j,mode] of ['direct','tool'].entries()){
 const run=report.results[i*2+j],model=i===0?models.small:models.medium
 assert.equal(run.profile,profile);assert.equal(run.mode,mode)
 assert.equal(run.model,model.id);assert.equal(run.sha256,model.sha256);assert.equal(run.weightBytes,model.approximateBytes)
 const stem=profile+'-'+mode
 assert.deepEqual(run,await read(join(dir,stem+'.json')))
 const lines=(await readFile(join(dir,stem+'.jsonl'),'utf8')).trim().split('\n').map(JSON.parse)
 assert.deepEqual(lines,run.records);assert.equal(lines.length,frozen.rows.length)
 for(const [k,r] of lines.entries()){
  const c=frozen.rows[k];assert.equal(r.index,c.index);assert.equal(r.expected,c.expected)
  let normalized=null
  if(mode==='direct'){
   assert.equal(r.expression,null);assert.equal(r.result,null)
   if(r.error===null)normalized=numeric(r.response)
  }else{
   assert.equal(r.response,null)
   if(r.error===null){
    const computed=calculate(r.expression)
    assert.deepEqual(r.result,computed)
    normalized=numeric(computed.exact)
   }else assert.equal(r.result,null)
  }
  assert.equal(r.normalized,normalized);assert.equal(r.pass,r.error===null&&normalized===c.expected)
  assert.ok(Number.isFinite(r.ms)&&r.ms>=0)
 }
 assert.deepEqual(run.summary,summarize(lines,frozen.rows));count+=lines.length
}
assert.deepEqual(report.paired,{fast:paired(report.results[0].records,report.results[1].records,frozen.rows),quality:paired(report.results[2].records,report.results[3].records,frozen.rows)})
console.log('Verified '+count+' raw model outputs, model identities, exact outcomes and paired scores')
