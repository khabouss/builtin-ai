import {readFile,writeFile,appendFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {BuiltinAI,routes,manifests} from '../dist/index.js'
const [domain,mode]=process.argv.slice(2)
assert.ok(['news','sentiment'].includes(domain)&&['nli','semantic','semantic-batch'].includes(mode))
const stem='label-ranking-'+domain
const manifest=JSON.parse(await readFile('bench/'+stem+'-manifest.json','utf8'))
const cases=JSON.parse(await readFile('.integration-cache/'+stem+'-input.json','utf8'))
assert.deepEqual(cases.map(({index,expected,text})=>({index,expected,sha256:createHash('sha256').update(text).digest('hex')})),manifest.cases)
const model=mode==='nli'?routes.classify.model:routes.embed.model
const filename='bench/'+stem+'-'+mode
await writeFile(filename+'.jsonl','',{flag:'wx'})
const ai=new BuiltinAI({offline:true,cacheDir:'.integration-cache',threads:2})
const rows=[]
const batchSize=mode==='semantic-batch'?8:1
const rssStart=process.memoryUsage().rss
let rssMax=rssStart
async function run(texts){
 if(mode==='nli')return [await ai.classify(texts[0],manifest.labels.map(l=>l.label),{hypothesisTemplate:manifest.template})]
 if(mode==='semantic')return [await ai.rankLabels(texts[0],manifest.labels)]
 return ai.rankLabelsBatch(texts,manifest.labels)
}
try{
 const start=performance.now();await run([domain==='news'?'A football match ended in a draw.':'I enjoyed the film.'])
 const warmupMs=performance.now()-start
 for(let i=0;i<cases.length;i+=batchSize){
  const group=cases.slice(i,i+batchSize)
  const start=performance.now()
  let results,error=null
  try{results=await run(group.map(c=>c.text))}catch(e){error=String(e.message)}
  const batchMs=performance.now()-start
  for(const [j,c] of group.entries()){
   const row={index:c.index,expected:c.expected,result:results?.[j]??null,error,batch:i/batchSize,batchSize:group.length,batchMs}
   rows.push(row);await appendFile(filename+'.jsonl',JSON.stringify(row)+'\n')
  }
  rssMax=Math.max(rssMax,process.memoryUsage().rss)
 }
 const totalMs=rows.reduce((s,r)=>s+r.batchMs/r.batchSize,0)
 const summary={domain,mode,model,revision:manifests[model].revision,modelBytes:manifests[model].assets.reduce((s,a)=>s+a.bytes,0),threads:2,batchSize,node:process.version,platform:process.platform,arch:process.arch,warmupMs,rssStart,rssMaxSampled:rssMax,correct:rows.filter(r=>r.result?.[0]?.label===r.expected).length,total:rows.length,errors:rows.filter(r=>r.error!==null).length,meanMsPerExample:totalMs/rows.length}
 await writeFile(filename+'.json',JSON.stringify({summary,rows},null,2)+'\n');console.log(summary)
}finally{await ai.close()}
