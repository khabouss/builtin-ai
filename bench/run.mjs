import {performance} from 'node:perf_hooks'
import {BuiltinAI} from '../dist/index.js'
const ai=new BuiltinAI({performance:process.env.BUILTIN_AI_PERFORMANCE??'fast',cacheDir:process.env.BUILTIN_AI_TEST_CACHE,offline:process.env.BUILTIN_AI_TEST_OFFLINE==='1'})
const results=[]
async function measure(task,fn){
 const memoryBefore=process.memoryUsage().rss;const start=performance.now()
 try{const result=await fn();results.push({task,elapsedMs:Math.round(performance.now()-start),rssBeforeMiB:Math.round(memoryBefore/1048576),rssAfterMiB:Math.round(process.memoryUsage().rss/1048576),result})}
 catch(e){results.push({task,error:e.message})}
}
try{
 await measure('generation',()=>ai.generate('What is the capital of France? Reply with just the name.',{maxTokens:32}))
 await measure('generation-warm',()=>ai.generate('What is 2 + 2? Reply with just the answer.',{maxTokens:16}))
 await measure('embedding',async()=>({dimension:(await ai.embed('semantic search')).length}))
 await measure('classification',()=>ai.classify('The team won the match',['sports','cooking']))
 await measure('translation',()=>ai.translate('Good morning. How are you?',{from:'en',to:'fr'}))
 await measure('summarization',()=>ai.summarize('A new park opened Monday. The project took two years. Residents celebrated with a picnic.',{strategy:'specialized',maxTokens:48}))
}finally{await ai.close()}
console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,results},null,2))
