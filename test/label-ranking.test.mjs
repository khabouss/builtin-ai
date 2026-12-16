import {test} from 'node:test'
import assert from 'node:assert/strict'
import {BuiltinAI} from '../dist/index.js'
import {BuiltinAI as TasksAI} from '../dist/task-profile.js'
const labels=[{label:'first',description:'first descriptor'},{label:'second',description:'second descriptor'}]
test('rankLabelsBatch embeds texts and descriptions exactly once, preserves explicit options and ranks signed cosine',async()=>{
 const calls=[]
 const ai=new TasksAI({offline:true,taskBackend:{async run(...args){calls.push(args);return {tolist:()=>[[2,0],[0,-3],[5,0],[0,4]]}},async close(){}}})
 try{
  const options={model:'custom/embedding',dtype:'fp32',revision:'some-revision',allowUnverifiedModel:true}
  const rows=await ai.rankLabelsBatch(['q1','q2'],labels,options)
  assert.deepEqual(rows,[[{label:'first',similarity:1},{label:'second',similarity:0}],[{label:'first',similarity:0},{label:'second',similarity:-1}]])
  assert.deepEqual(calls,[['embed',['q1','q2','first descriptor','second descriptor'],{pooling:'mean',normalize:true},options]])
 }finally{await ai.close()}
})
test('rankLabels rejects malformed inputs and vectors and preserves stable tie order',async()=>{
 let calls=0, vectors=[[1,0],[0,1],[0,1]]
 const ai=new BuiltinAI({offline:true,taskBackend:{async run(){calls++;return {tolist:()=>vectors}},async close(){}}})
 try{
  for(const bad of [[],[labels[0]],[...labels,labels[0]],[labels[0],{label:'bad',description:''}],Array(2),null,Array(33).fill(labels[0])])await assert.rejects(ai.rankLabels('query',bad),/label/i)
  await assert.rejects(ai.rankLabelsBatch(Array(17).fill('text'),labels),/texts/)
  await assert.rejects(ai.rankLabels(' ',labels),/texts/)
  assert.equal(calls,0)
  assert.deepEqual(await ai.rankLabels('query',labels),[{label:'first',similarity:0},{label:'second',similarity:0}])
  for(const bad of [[[1,0],[0,0],[0,1]],[[1,0],[1],[0,1]],[[1,0],[NaN,1],[0,1]],[[1,0],[1,0]]]){
   vectors=bad;await assert.rejects(ai.rankLabels('query',labels),/embedding/i)
  }
  const controller=new AbortController();controller.abort(new Error('cancelled'))
  const before=calls;await assert.rejects(ai.rankLabels('query',labels,{signal:controller.signal}),/cancelled/)
  assert.equal(calls,before)
 }finally{await ai.close()}
 await assert.rejects(ai.rankLabels('query',labels),/closed/)
})

test('prepared ranker embeds label descriptions once and snapshots choices and vectors',async()=>{
 const calls=[],vectors=[[2,0],[0,4]],mutable=labels.map(x=>({...x}))
 const preparation=new AbortController()
 const options={model:'custom/embed',dtype:'fp32',revision:'fixed',allowUnverifiedModel:true,signal:preparation.signal}
 const ai=new TasksAI({taskBackend:{async run(t,input,p,o){calls.push({t,input,p,o});return {tolist:()=>calls.length===1?vectors:input.map(e=>e==='a'?[1,0]:[0,1])}},async close(){}}})
 try{
  const ranker=await ai.prepareLabelRanker(mutable,options)
  assert.ok(Object.isFrozen(ranker))
  mutable[0].label='modified';mutable[1].description='modified';options.model='different';vectors[0][0]=0;preparation.abort()
  assert.deepEqual(await ranker.rank('a'),[{label:'first',similarity:1},{label:'second',similarity:0}])
  assert.deepEqual(await ranker.rankBatch(['a','b']),[[{label:'first',similarity:1},{label:'second',similarity:0}],[{label:'second',similarity:1},{label:'first',similarity:0}]])
  assert.deepEqual(calls.map(c=>c.input),[['first descriptor','second descriptor'],['a'],['a','b']])
  assert.ok(calls.every(c=>c.t==='embed'&&c.o.model==='custom/embed'&&c.o.dtype==='fp32'&&c.o.revision==='fixed'&&c.o.allowUnverifiedModel))
  assert.equal(calls[1].o.signal,undefined)
  const cancelled=new AbortController();cancelled.abort(Error('cancelled query'))
  await assert.rejects(ranker.rank('a',cancelled.signal),/cancelled query/)
  await assert.rejects(ranker.rankBatch([],undefined),/texts/)
  assert.equal(calls.length,3)
  await ai.close();await assert.rejects(ranker.rank('a'),/closed/)
 }finally{await ai.close()}
})
test('prepared ranker rejects invalid label and query vector dimensions',async()=>{
 let vectors=[[1,0],[0,1]],calls=0
 const ai=new BuiltinAI({taskBackend:{async run(){calls++;return {tolist:()=>vectors}},async close(){}}})
 try{
  await assert.rejects(ai.prepareLabelRanker([labels[0]]),/semantic labels/)
  assert.equal(calls,0)
  vectors=[[0,0],[0,1]];await assert.rejects(ai.prepareLabelRanker(labels),/norm/)
  vectors=[[1,0],[0,1]];const ranker=await ai.prepareLabelRanker(labels)
  vectors=[[1,2,3]];await assert.rejects(ranker.rank('a'),/dimension/)
  vectors=[[0,0]];await assert.rejects(ranker.rank('a'),/norm/)
 }finally{await ai.close()}
})

test('few-shot prototypes normalize each vector, average examples, and retain model options',async()=>{
 const calls=[]
 const labels=[{label:'a',examples:['e1','e2']},{label:'b',examples:['e3']}]
 const table={e1:[100,0],e2:[0,1],e3:[-10,0],q1:[1,1],q2:[-1,0]}
 const options={model:'custom/embed',dtype:'fp32',revision:'fixed',allowUnverifiedModel:true}
 const ai=new TasksAI({taskBackend:{async run(t,input,p,o){calls.push({t,input,p,o});return {tolist:()=>input.map(e=>table[e])}},async close(){}}})
 try{
  const r=await ai.prepareExampleRanker(labels,options)
  labels[0].label='changed';labels[0].examples[0]='changed';options.model='changed'
  const results=await r.rankBatch(['q1','q2'])
  assert.equal(results[0][0].label,'a');assert.ok(Math.abs(results[0][0].similarity-1)<1e-12)
  assert.equal(results[1][0].label,'b');assert.equal(results[1][0].similarity,1)
  assert.deepEqual(calls.map(x=>x.input),[['e1','e2'],['e3'],['q1','q2']])
  assert.ok(calls.every(x=>x.t==='embed'&&x.o.model==='custom/embed'&&x.o.dtype==='fp32'&&x.o.revision==='fixed'&&x.o.allowUnverifiedModel))
 }finally{await ai.close()}
})
test('few-shot inputs validated before inference, reject zero centroid and honor cancellation',async()=>{
 let calls=0, mode='normal'
 const controller=new AbortController()
 const ai=new BuiltinAI({taskBackend:{async run(t,input){calls++;if(mode==='abort')controller.abort(Error('stopped'));return {tolist:()=>input.map((_,i)=>mode==='zero'?[i%2?-1:1,0]:[1,0])}},async close(){}}})
 const good=[{label:'a',examples:['e1','e2']},{label:'b',examples:['e3']}]
 try{
  for(const bad of [[],[good[0]], [good[0],{label:'a',examples:['e3']}],[good[0],{label:'b',examples:[' e1 ']}],[good[0],{label:'b',examples:[]}],[good[0],{label:'b',examples:Array(17).fill('e3')}],Array.from({length:9},(_,i)=>({label:String(i),examples:Array.from({length:16},(_,j)=>i+':'+j)}))])await assert.rejects(ai.prepareExampleRanker(bad),/label|example/i)
  assert.equal(calls,0)
  mode='zero';await assert.rejects(ai.prepareExampleRanker(good),/norm/)
  assert.equal(calls,1)
  mode='abort';await assert.rejects(ai.prepareExampleRanker(good,{signal:controller.signal}),/stopped/)
  assert.equal(calls,2)
 }finally{await ai.close()}
})
