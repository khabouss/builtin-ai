import {BuiltinAI} from '../dist/index.js'
import assert from 'node:assert/strict'
import {availableParallelism,cpus,totalmem} from 'node:os'
import {performance} from 'node:perf_hooks'
import {writeFile} from 'node:fs/promises'
const rows=[]
const cacheDir=process.env.BUILTIN_AI_TEST_CACHE
if(!cacheDir)throw Error('BUILTIN_AI_TEST_CACHE required')
const prompt='What is the capital of France? Reply with just the city name.'
for(const [round,order] of [[1,[1,4,2,undefined]],[2,[undefined,2,4,1]]]){
 for(const generationThreads of order){
  const ai=new BuiltinAI({cacheDir,offline:true,gpu:false,performance:'fast',generationThreads,contextSize:512})
  try{
   const run=async()=>{let meta;const start=performance.now();const answer=await ai.generate(prompt,{temperature:0,maxTokens:12,onComplete:m=>meta=m});return {answer,ms:performance.now()-start,...meta}}
   const cold=await run()
   const warm=[]
   for(let i=0;i<5;i++)warm.push(await run())
   const row={round,requested:generationThreads??'default',cold,warm}
   rows.push(row);console.log(JSON.stringify(row))
   await writeFile('bench/generation-threads-v19.json',JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,cpu:cpus()[0].model,parallelism:availableParallelism(),totalmem:totalmem(),rows},null,2)+'\n')
   for(const result of [cold,...warm]){
    assert.match(result.answer,/Paris/i)
    assert.ok(result.idealThreads>=1&&result.currentThreads>=1)
    if(generationThreads!==undefined){assert.equal(result.idealThreads,generationThreads);assert.ok(result.currentThreads<=generationThreads)}
   }
  }finally{await ai.close()}
 }
}
