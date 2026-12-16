import {BuiltinAI} from '../dist/index.js'
import {performance} from 'node:perf_hooks'
const rows=[]
for(const threads of [undefined,1,2,4,8]){
 const ai=new BuiltinAI({cacheDir:process.env.BUILTIN_AI_TEST_CACHE,offline:process.env.BUILTIN_AI_TEST_OFFLINE==='1',threads})
 const t=performance.now();const v=await ai.embed('A test document describing a local artificial intelligence engine.');const cold=performance.now()-t
 const times=[]
 for(let i=0;i<12;i++){const start=performance.now();await ai.embed('A different document for embedding '+i);times.push(performance.now()-start)}
 times.sort((a,b)=>a-b)
 rows.push({threads:threads??'runtime-default',coldMs:Math.round(cold),medianWarmMs:+((times[5]+times[6])/2).toFixed(3),p90WarmMs:+times[10].toFixed(3),dimension:v.length})
 await ai.close()
}
console.log(JSON.stringify({note:'One process, model weights cached, small sequential embedding tasks; not a portable performance claim.',rows},null,2))
