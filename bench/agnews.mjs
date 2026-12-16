import {readFile,writeFile,appendFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {BuiltinAI,routes} from '../dist/index.js'
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
const manifest=JSON.parse(await readFile('bench/agnews-manifest.json','utf8'))
const cases=JSON.parse(await readFile('.integration-cache/agnews-input.json','utf8'))
assert.deepEqual(cases.map(({index,expected,text})=>({index,expected,sha256:createHash('sha256').update(text).digest('hex')})),manifest.cases)
const ai=new BuiltinAI({cacheDir:'.integration-cache',offline:true,threads:2})
const rows=[]
const template='This news article is about {}.'
const log='bench/agnews-v20.jsonl'
await writeFile(log,'',{flag:'wx'})
try{
 await ai.classify('A football match ended in a draw.',manifest.labels)
 for(const [i,c] of cases.entries()){
  for(const mode of i%2?['news','default']:['default','news']){
   const start=performance.now()
   let result=null,error=null
   try{result=await ai.classify(c.text,manifest.labels,mode==='news'?{hypothesisTemplate:template}:{})}catch(e){error=String(e.message)}
   const row={index:c.index,mode,expected:c.expected,result,error,ms:performance.now()-start}
   rows.push(row);await appendFile(log,JSON.stringify(row)+'\n')
  }
 }
 const summary=['default','news'].map(mode=>{const r=rows.filter(x=>x.mode===mode);return {mode,correct:r.filter(x=>x.result?.[0]?.label===x.expected).length,total:r.length,errors:r.filter(x=>x.error!==null).length,meanMs:r.reduce((s,x)=>s+x.ms,0)/r.length}})
 await writeFile('bench/agnews-v20.json',JSON.stringify({model:routes.classify,template,threads:2,node:process.version,platform:process.platform,arch:process.arch,summary,rows},null,2)+'\n')
 console.log(summary)
}finally{await ai.close()}
