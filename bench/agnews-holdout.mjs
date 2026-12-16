import {readFile,writeFile,appendFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {BuiltinAI,manifests,classificationModels} from '../dist/index.js'
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
const dataset=process.argv[3]??'agnews-holdout'
assert.ok(['agnews-holdout','sst2'].includes(dataset))
const manifest=JSON.parse(await readFile('bench/'+dataset+'-manifest.json','utf8'))
const cases=JSON.parse(await readFile('.integration-cache/'+dataset+'-input.json','utf8'))
assert.deepEqual(cases.map(({index,expected,text})=>({index,expected,sha256:createHash('sha256').update(text).digest('hex')})),manifest.cases)
const models=classificationModels
const modelKey=process.argv[2]
assert.ok(Object.hasOwn(models,modelKey))
const model=models[modelKey],template=dataset==='sst2'?'The sentiment expressed in this review is {}.':'This news article is about {}.'
const log='bench/'+dataset+'-'+modelKey+'.jsonl'
await writeFile(log,'',{flag:'wx'})
const ai=new BuiltinAI({cacheDir:'.integration-cache',offline:true,threads:2})
const rows=[],startRss=process.memoryUsage().rss
let maxRss=startRss
try{
 const started=performance.now()
 await ai.classify(dataset==='sst2'?'I enjoyed this film.':'A football match ended in a draw.',manifest.labels,{model,hypothesisTemplate:template})
 const warmupMs=performance.now()-started
 for(const c of cases){
  let result=null,error=null
  const start=performance.now()
  try{result=await ai.classify(c.text,manifest.labels,{model,hypothesisTemplate:template})}catch(e){error=String(e.message)}
  const row={index:c.index,expected:c.expected,result,error,ms:performance.now()-start}
  rows.push(row);await appendFile(log,JSON.stringify(row)+'\n')
  maxRss=Math.max(maxRss,process.memoryUsage().rss)
 }
 const summary={model,revision:manifests[model].revision,modelBytes:manifests[model].assets.reduce((s,a)=>s+a.bytes,0),template,threads:2,node:process.version,platform:process.platform,arch:process.arch,warmupMs,startRss,maxSampledRss:maxRss,correct:rows.filter(x=>x.result?.[0]?.label===x.expected).length,total:rows.length,errors:rows.filter(x=>x.error!==null).length,meanMs:rows.reduce((s,x)=>s+x.ms,0)/rows.length}
 await writeFile('bench/'+dataset+'-'+modelKey+'.json',JSON.stringify({summary,rows},null,2)+'\n')
 console.log(summary)
}finally{await ai.close()}
