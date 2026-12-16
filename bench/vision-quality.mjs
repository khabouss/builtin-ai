// Reproduce with scikit-image 0.26.0 sample photos; no photos redistributed here.
// python3 -m pip install scikit-image==0.26.0 pillow
// python3 bench/vision-fixtures.py /tmp/local-ai-vision
// BUILTIN_AI_TEST_CACHE=/path/to/cache npm run bench:vision -- /tmp/local-ai-vision
import {BuiltinAI,visionModels} from '../dist/index.js'
import {join} from 'node:path'
import {writeFile} from 'node:fs/promises'
const dir=process.argv[2]
if(!dir)throw new Error('Supply directory containing astronaut.png, coffee.png, cat.png')
const cases=[{name:'astronaut',expected:'astronaut or spacesuit',pattern:/astronaut|space\s*suit/i},{name:'coffee',expected:'coffee',pattern:/coffee/i},{name:'cat',expected:'cat',pattern:/\bcat\b/i}]
const compare=async(model,dtype)=>{
 const ai=new BuiltinAI({cacheDir:process.env.BUILTIN_AI_TEST_CACHE,offline:true,threads:4})
 const results=[]
 try{
  for(const {name,expected,pattern} of cases){
   const start=performance.now(),caption=await ai.describe(join(dir,name+'.png'),{model})
   const row={name,expected,caption,keywordMatch:pattern.test(caption),ms:Math.round(performance.now()-start)}
   results.push(row);console.log(model,row)
  }
 }finally{await ai.close()}
 return {model,dtype,matches:results.filter(x=>x.keywordMatch).length,results}
}
const report={threads:4,node:process.version,platform:process.platform,arch:process.arch,source:'scikit-image 0.26.0 data.astronaut(), data.coffee(), data.chelsea()',note:'Keyword check only; false extra details are not detected by the metric. First latency includes loading. Not a representative benchmark.',models:[await compare(visionModels.fast,'q8'),await compare(visionModels.detailed,'q4')]}
await writeFile(new URL('./vision-quality-results.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
