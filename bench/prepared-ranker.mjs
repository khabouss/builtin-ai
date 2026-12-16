import {readFile,writeFile,appendFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {BuiltinAI,routes,manifests} from '../dist/index.js'
const [domain,mode]=process.argv.slice(2)
assert.ok(['news','trec'].includes(domain)&&['joint-single','joint-batch','prepared-single','prepared-batch'].includes(mode))
const stem='prepared-ranker-'+domain
const manifest=JSON.parse(await readFile('bench/'+stem+'-manifest.json','utf8'))
const cases=JSON.parse(await readFile('.integration-cache/'+stem+'-input.json','utf8'))
assert.deepEqual(cases.map(({index,expected,text})=>({index,expected,sha256:createHash('sha256').update(text).digest('hex')})),manifest.cases)
const filename='bench/'+stem+'-'+mode
await writeFile(filename+'.jsonl','',{flag:'wx'})
const ai=new BuiltinAI({offline:true,cacheDir:'.integration-cache',threads:2})
const rows=[],batchSize=mode.endsWith('-batch')?8:1
const prepared=mode.startsWith('prepared')
let ranker,maxSampledRss=process.memoryUsage().rss
const model=routes.embed.model
const warmup=domain==='news'?'A football match ended in a draw.':'How many meters are in a kilometer?'
try{
 const warmStart=performance.now();await ai.embed(warmup);const modelWarmupMs=performance.now()-warmStart
 const pstart=performance.now()
 if(prepared)ranker=await ai.prepareLabelRanker(manifest.labels)
 const prepareMs=prepared?performance.now()-pstart:0
 const query=async texts=>prepared?ranker.rankBatch(texts):ai.rankLabelsBatch(texts,manifest.labels)
 const qstart=performance.now();await query([warmup]);const queryWarmupMs=performance.now()-qstart
 for(let i=0;i<cases.length;i+=batchSize){
  const group=cases.slice(i,i+batchSize),start=performance.now()
  let result,error=null
  try{result=await query(group.map(c=>c.text))}catch(e){error=String(e.message)}
  const batchMs=performance.now()-start
  for(const [j,c] of group.entries()){
   const row={index:c.index,expected:c.expected,result:result?.[j]??null,error,batch:i/batchSize,batchSize:group.length,batchMs}
   rows.push(row);await appendFile(filename+'.jsonl',JSON.stringify(row)+'\n')
  }
  maxSampledRss=Math.max(maxSampledRss,process.memoryUsage().rss)
 }
 // Fixed single-input consistency, with another query interleaved. No timing contamination.
 let repeatMaxScoreDelta=null
 if(prepared){
  const first=await ranker.rank(cases[0].text);await ranker.rank(cases[1].text)
  const again=await ranker.rank(cases[0].text)
  assert.deepEqual(first.map(x=>x.label),again.map(x=>x.label))
  repeatMaxScoreDelta=Math.max(...first.map((x,i)=>Math.abs(x.similarity-again[i].similarity)))
 }
 const totalMs=rows.reduce((s,r)=>s+r.batchMs/r.batchSize,0)
 const summary={domain,mode,model,revision:manifests[model].revision,threads:2,batchSize,node:process.version,platform:process.platform,arch:process.arch,modelWarmupMs,prepareMs,queryWarmupMs,maxSampledRss,correct:rows.filter(r=>r.result?.[0]?.label===r.expected).length,total:rows.length,errors:rows.filter(r=>r.error!==null).length,meanMsPerExample:totalMs/rows.length,meanMsWithPreparation:(totalMs+prepareMs)/rows.length,repeatMaxScoreDelta}
 await writeFile(filename+'.json',JSON.stringify({summary,rows},null,2)+'\n');console.log(summary)
}finally{await ai.close()}
