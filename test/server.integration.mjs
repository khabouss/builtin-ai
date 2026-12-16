import {test} from 'node:test'
import assert from 'node:assert/strict'
import {BuiltinAI} from '../dist/index.js'
import {serve} from '../dist/server.js'
test('real cached models through loopback HTTP API', {timeout:180000,skip:process.env.BUILTIN_AI_FULL_TEST!=='1'}, async t=>{
 const engine=new BuiltinAI({performance:'fast',cacheDir:process.env.BUILTIN_AI_TEST_CACHE,offline:true})
 const server=await serve({engine,port:0,token:'integration-test'})
 t.after(()=>server.close())
 const headers={authorization:'Bearer integration-test','content-type':'application/json'}
 const post=(path,body)=>fetch(server.url+path,{method:'POST',headers,body:JSON.stringify(body)})
 const chat=await post('/v1/chat/completions',{model:'builtin-ai',messages:[{role:'user',content:'What is the capital of France? Reply with just the city name.'}],max_tokens:16})
 assert.equal(chat.status,200);const chatBody=await chat.json();assert.match(chatBody.choices[0].message.content,/Paris/i);assert.equal(chatBody.choices[0].finish_reason,'stop');assert.ok(chatBody.usage.prompt_tokens>0);assert.equal(chatBody.usage.total_tokens,chatBody.usage.prompt_tokens+chatBody.usage.completion_tokens)
 const limited=await post('/v1/chat/completions',{messages:[{role:'user',content:'Write a long story about a dragon.'}],max_tokens:1});assert.equal(limited.status,200);const limitedBody=await limited.json();assert.equal(limitedBody.choices[0].finish_reason,'length');assert.ok(limitedBody.usage.completion_tokens>=0)
 const stream=await post('/v1/chat/completions',{model:'builtin-ai',messages:[{role:'user',content:'What is 2+2? Reply with only the number.'}],max_tokens:16,stream:true})
 assert.equal(stream.status,200);const raw=await stream.text();assert.match(raw,/data: \[DONE\]/);assert.match(raw,/"content":/)
 const emb=await post('/v1/embeddings',{model:'local-embedding',input:['hotel near beach','train station']})
 assert.equal(emb.status,200);const result=await emb.json();assert.equal(result.data.length,2);assert.equal(result.data[0].embedding.length,384)
})
