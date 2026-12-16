import { models } from './models.js'
import type { Model } from './models.js'
import { routingEvidence } from './routing-evidence.js'
export type RoutingPolicy = 'legacy'|'measured'
export type RoutingGoal = 'accuracy'|'latency'|'memory'
export type GenerationTask = 'generate'|'extract'
export interface RoutingEvidence {correct:number;total:number;meanMs:number;peakRssBytes:number}
export interface GenerationPlan {
 task:GenerationTask
 modelId:string
 reason:'explicit-path'|'explicit-profile'|'legacy-profile'|'measured'|'offline-fallback'
 weightBytes:number|null
 evidence:RoutingEvidence|null
 path?:string
}
/** A small, fixed offline calibration, not a confidence estimate or a universal ranking. */
export function modelEvidence(model:Model,task:GenerationTask):RoutingEvidence|null{
 const row=routingEvidence.find(r=>r.modelId===model.id&&r.task===task)
 return row?{correct:row.correct,total:row.total,meanMs:row.meanMs,peakRssBytes:row.peakRssBytes}:null
}
export function validateGenerationTask(task:GenerationTask){
 if(task!=='generate'&&task!=='extract')throw Error('Unknown generation task')
}
export function rankMeasuredModels(task:GenerationTask,ram:number,maxModelBytes=Infinity,goal:RoutingGoal='accuracy',minAccuracy=0):Model[]{
 validateGenerationTask(task)
 if(!(ram>=0)||!(maxModelBytes>0))throw Error('Invalid routing resource budget')
 if(!['accuracy','latency','memory'].includes(goal)||!Number.isFinite(minAccuracy)||minAccuracy<0||minAccuracy>1)throw Error('Invalid measured routing goal or accuracy floor')
 return Object.values(models).filter(model=>model.minimumFreeRam<=ram&&model.approximateBytes<=maxModelBytes&&(modelEvidence(model,task)?.correct??-1)/(modelEvidence(model,task)?.total??1)>=minAccuracy).sort((a,b)=>{
  const x=modelEvidence(a,task)!,y=modelEvidence(b,task)!
  const quality=y.correct/y.total-x.correct/x.total
  if(goal==='latency')return x.meanMs-y.meanMs||quality||a.approximateBytes-b.approximateBytes
  if(goal==='memory')return x.peakRssBytes-y.peakRssBytes||quality||a.approximateBytes-b.approximateBytes
  return quality||a.approximateBytes-b.approximateBytes||x.meanMs-y.meanMs||x.peakRssBytes-y.peakRssBytes
 })
}
