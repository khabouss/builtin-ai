import {BuiltinAI} from '../dist/index.js'
import {performance} from 'node:perf_hooks'
const cases=[
 {input:'What is the capital of Morocco? Reply with only the city name.',expected:'Rabat'},
 {input:'What is 7 multiplied by 6? Reply with only the number.',expected:'42'},
 {input:'If all roses are flowers, and some flowers are red, must all roses be red? Reply yes or no.',expected:'no'},
 {input:'Order these numbers from smallest to largest: 5, 2, 9, 1. Reply with numbers separated by commas only.',expected:'1,2,5,9'},
 {input:'In the sentence "The dog chased the cat", what is the subject? Reply with only the noun.',expected:'dog'},
 {input:'If today is Saturday, what day is three days later? Reply with only the day.',expected:'Tuesday'}
]
const objects=[
 {input:'The customer ordered 3 blue shirts.',schema:{type:'object',properties:{quantity:{type:'integer'},color:{type:'string'}},required:['quantity','color'],additionalProperties:false},expected:{quantity:3,color:'blue'}},
 {input:'The hotel reservation is for Alice and 2 guests.',schema:{type:'object',properties:{name:{type:'string'},guests:{type:'integer'}},required:['name','guests'],additionalProperties:false},expected:{name:'Alice',guests:2}},
 {input:'The payment has not been completed.',schema:{type:'object',properties:{paid:{type:'boolean'}},required:['paid'],additionalProperties:false},expected:{paid:false}}
]
const norm=s=>s.toLowerCase().trim().replace(/[.!?]$/,'').replace(/\s/g,'')
const same=(a,b)=>Object.keys(b).every(k=>a[k]===b[k])
const results=[]
for(const profile of ['fast','quality']){
 const ai=new BuiltinAI({performance:profile,cacheDir:process.env.BUILTIN_AI_TEST_CACHE,offline:process.env.BUILTIN_AI_TEST_OFFLINE==='1'})
 await ai.prepare()
 const records=[]
 try{
   for(const c of cases){const then=performance.now();let output,error;try{output=await ai.generate(c.input,{temperature:0,maxTokens:32})}catch(e){error=e.message}records.push({input:c.input,expected:c.expected,output,error,pass:typeof output==='string'&&norm(output)===norm(c.expected),ms:Math.round(performance.now()-then)})}
   for(const c of objects){const then=performance.now();let output,error;try{output=await ai.extract(c.input,c.schema,{temperature:0,maxTokens:64})}catch(e){error=e.message}records.push({input:c.input,expected:c.expected,output,error,pass:output!==undefined&&same(output,c.expected),ms:Math.round(performance.now()-then)})}
 }finally{await ai.close()}
 results.push({profile,model:ai.model.id,correct:records.filter(x=>x.pass).length,total:records.length,records})
}
console.log(JSON.stringify({note:'Small hand-written exact-match diagnostic. Not a representative benchmark; formatting failures count as failures, results are hardware-specific.',results},null,2))
