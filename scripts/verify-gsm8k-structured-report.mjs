// Verify persisted benchmark evidence without a model or network.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {indices} from '../bench/gsm8k-core.mjs'
import {normalize,paired,summarize,protocol,maxTokens,schema,system} from '../bench/gsm8k-structured-core.mjs'
import {models} from '../dist/index.js'
const dir=resolve(process.argv[2]??'bench/gsm8k-structured-v15')
const read=p=>readFile(p,'utf8').then(JSON.parse)
const manifest=await read(new URL('../bench/gsm8k-structured-manifest.json',import.meta.url))
const report=await read(join(dir,'report.json'))
assert.equal(manifest.protocol,protocol);assert.equal(manifest.maxTokens,maxTokens)
assert.deepEqual(manifest.schema,schema);assert.equal(manifest.system,system)
assert.deepEqual(report.schema,schema);assert.equal(report.system,system)
assert.equal(report.maxTokens,maxTokens)
assert.deepEqual(manifest.rows.map(r=>r.index),indices())
assert.equal(report.protocol,protocol);assert.equal(report.results.length,2)
for(const [i,profile] of ['fast','quality'].entries()){
 const result=report.results[i],model=i===0?models.small:models.medium
 assert.equal(result.profile,profile);assert.equal(result.model,model.id);assert.equal(result.sha256,model.sha256);assert.equal(result.weightBytes,model.approximateBytes)
 assert.deepEqual(await read(join(dir,profile+'.json')),result)
 const lines=(await readFile(join(dir,profile+'.jsonl'),'utf8')).trim().split('\n').map(JSON.parse)
 assert.deepEqual(lines,result.records)
 for(const [j,row] of lines.entries()){
  assert.equal(row.promptHash,manifest.rows[j].promptHash);assert.equal(row.index,manifest.rows[j].index);assert.equal(row.expected,manifest.rows[j].expected)
  assert.equal(row.normalized,normalize(row.response));assert.equal(row.pass,row.error===null&&row.normalized===row.expected)
  assert.ok(Number.isFinite(row.ms)&&row.ms>=0)
 }
 assert.deepEqual(summarize(lines),result.summary)
}
assert.deepEqual(paired(...report.results.map(r=>r.records)),report.paired)
console.log('Verified',report.results.reduce((n,r)=>n+r.records.length,0),'persisted responses, model identities, exact labels, score summaries, and paired counts.')
