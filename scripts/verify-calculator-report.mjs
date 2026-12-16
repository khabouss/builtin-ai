// Verify persisted raw outputs, exact answers, model identities and scores.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {calculate,models} from '../dist/index.js'
import {cases} from '../bench/calculator-fixtures.mjs'
const dir=resolve(process.argv[2]??'bench/calculator-v16')
const read=p=>readFile(p,'utf8').then(JSON.parse)
const report=await read(join(dir,'report.json'))
assert.equal(report.protocol,'calculator-synthetic-v1');assert.deepEqual(report.cases,cases)
assert.equal(report.results.length,4)
let count=0
for(const [i,profile] of ['fast','quality'].entries())for(const [j,mode] of ['direct','tool'].entries()){
 const row=report.results[i*2+j],model=i===0?models.small:models.medium
 assert.equal(row.model,model.id);assert.equal(row.sha256,model.sha256);assert.equal(row.weightBytes,model.approximateBytes)
 assert.equal(row.profile,profile);assert.equal(row.mode,mode)
 const stem=profile+'-'+mode
 assert.deepEqual(await read(join(dir,stem+'.json')),row)
 const lines=(await readFile(join(dir,stem+'.jsonl'),'utf8')).trim().split('\n').map(JSON.parse)
 assert.deepEqual(lines,row.records);assert.equal(lines.length,cases.length)
 for(const [k,r] of lines.entries()){
  const c=cases[k];assert.equal(r.id,c.id);assert.equal(r.group,c.group);assert.equal(r.expected,c.expected)
  assert.equal(calculate(c.expression).exact,c.expected)
  let normalized=null
  if(r.error===null){
   if(mode==='tool'){assert.equal(r.response,null);normalized=calculate(r.expression).exact}
   else{
    assert.equal(r.expression,null)
    if(typeof r.response==='string'&&/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:\s*\/\s*[+-]?\d+)?$/.test(r.response.trim())){
     try{normalized=calculate(r.response.trim()).exact}catch{}
    }
   }
  }
  assert.equal(r.normalized,normalized);assert.equal(r.pass,r.error===null&&normalized===c.expected)
  assert.ok(Number.isFinite(r.ms)&&r.ms>=0)
 }
 const summary={total:lines.length,correct:lines.filter(r=>r.pass).length,invalid:lines.filter(r=>r.normalized===null).length,errors:lines.filter(r=>r.error!==null).length,meanMs:lines.reduce((s,r)=>s+r.ms,0)/lines.length,groups:Object.fromEntries(['expression','word'].map(group=>[group,{total:lines.filter(r=>r.group===group).length,correct:lines.filter(r=>r.group===group&&r.pass).length}]))}
 assert.deepEqual(row.summary,summary);count+=lines.length
}
console.log('Verified '+count+' model outputs, exact results, expected labels, model identities and scores')
