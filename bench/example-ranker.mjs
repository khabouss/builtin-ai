import {readFile,writeFile,appendFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {BuiltinAI,routes,manifests} from '../dist/index.js'
const [domain,mode]=process.argv.slice(2)
assert.ok(['trec','sentiment'].includes(domain)&&['description','seed1','seed2','seed3','nli'].includes(mode))
assert.ok(mode!=='nli'||domain==='sentiment')
const stem='example-ranker-'+domain
const manifest=JSON.parse(await readFile('bench/'+stem+'-manifest.json','utf8'))
const input=JSON.parse(await readFile('.integration-cache/'+stem+'-input.json','utf8'))
const digest=text=>createHash('sha256').update(text).digest('hex')
assert.deepEqual(input.cases.map(({index,expected,text})=>({index,expected,sha256:digest(text)})),manifest.cases.map(({index,expected,sha256})=>({index,expected,sha256})))
const seed=mode.startsWith('seed')?mode.slice(4):null
if(seed)assert.deepEqual(input.examples[seed].map(x=>({label:x.label,hashes:x.examples.map(digest)})),manifest.training[seed].map(x=>({label:x.label,hashes:x.examples.map(e=>e.sha256)})))
const filename='bench/'+stem+'-'+mode
await writeFile(filename+'.jsonl','',{flag:'wx'})
const ai=new BuiltinAI({offline:true,cacheDir:'.integration-cache',threads:2})
const batchSize=mode==='nli'?1:8,rows=[]
const model=mode==='nli'?routes.classify.model:routes.embed.model
const warmup=domain==='trec'?'How many meters are in a kilometer?':'I enjoyed the film.'
let maxSampledRss=process.memoryUsage().rss
try{
 const warmStart=performance.now()
 if(mode==='nli')await ai.classify(warmup,manifest.labels.map(l=>l.label),{hypothesisTemplate:'The sentiment expressed in this review is {}.'})
 else await ai.embed(warmup)
 const modelWarmupMs=performance.now()-warmStart
 const pstart=performance.now()
 const ranker=mode==='nli'?null:seed?await ai.prepareExampleRanker(input.examples[seed]):await ai.prepareLabelRanker(manifest.labels)
 const prepareMs=mode==='nli'?0:performance.now()-pstart
 const query=async texts=>mode==='nli'?[await ai.classify(texts[0],manifest.labels.map(l=>l.label),{hypothesisTemplate:'The sentiment expressed in this review is {}.'})]:ranker.rankBatch(texts)
 await query([warmup])
 for(let i=0;i<input.cases.length;i+=batchSize){
  const group=input.cases.slice(i,i+batchSize),start=performance.now()
  let result,error=null
  try{result=await query(group.map(c=>c.text))}catch(e){error=String(e.message)}
  const batchMs=performance.now()-start
  for(const [j,c] of group.entries()){
   const row={index:c.index,expected:c.expected,result:result?.[j]??null,error,batch:i/batchSize,batchSize:group.length,batchMs}
   rows.push(row);await appendFile(filename+'.jsonl',JSON.stringify(row)+'\n')
  }
  maxSampledRss=Math.max(maxSampledRss,process.memoryUsage().rss)
 }
 const totalMs=rows.reduce((s,r)=>s+r.batchMs/r.batchSize,0)
 const summary={domain,mode,model,revision:manifests[model].revision,modelBytes:manifests[model].assets.reduce((s,a)=>s+a.bytes,0),threads:2,batchSize,node:process.version,platform:process.platform,arch:process.arch,modelWarmupMs,prepareMs,maxSampledRss,correct:rows.filter(r=>r.result?.[0]?.label===r.expected).length,total:rows.length,errors:rows.filter(r=>r.error!==null).length,meanMsPerExample:totalMs/rows.length,meanMsWithPreparation:(totalMs+prepareMs)/rows.length}
 await writeFile(filename+'.json',JSON.stringify({summary,rows},null,2)+'\n');console.log(summary)
}finally{await ai.close()}
