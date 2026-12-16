// Explicit maintainer action: rebuild the bundled calibration from a completed benchmark.
// Review the diagnostic, especially the held-out split, before publishing the result.
import {readFile,writeFile} from 'node:fs/promises'
import {models} from '../dist/models.js'
const report=JSON.parse(await readFile(new URL('../bench/routing-quality-results.json',import.meta.url),'utf8'))
const evidence=[]
for(const model of Object.values(models)){
 const run=report.results.find(x=>x.model===model.id)
 if(!run||run.weightBytes!==model.approximateBytes||!Number.isFinite(run.peakRssBytes)||run.peakRssBytes<=0)throw Error('Invalid calibration model '+model.id)
 for(const task of ['generate','extract']){
  const records=run.records.filter(x=>x.task===task&&x.split==='calibration')
  if(records.length!==8||records.some(x=>typeof x.pass!=='boolean'||!Number.isFinite(x.ms)||x.ms<0))throw Error('Invalid calibration records')
  evidence.push({modelId:model.id,task,correct:records.filter(x=>x.pass).length,total:records.length,meanMs:Math.round(records.reduce((s,x)=>s+x.ms,0)/records.length*100)/100,peakRssBytes:run.peakRssBytes})
 }
}
await writeFile(new URL('../src/routing-evidence.ts',import.meta.url),'// Generated from bench/routing-quality-results.json calibration rows only.\nexport const routingEvidence: readonly {modelId:string;task:\'generate\'|\'extract\';correct:number;total:number;meanMs:number;peakRssBytes:number}[]='+JSON.stringify(evidence,null,2)+'\n')
console.log(evidence)
