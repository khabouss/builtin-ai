import {test} from 'node:test'
import assert from 'node:assert/strict'
import {BuiltinAI} from '../dist/index.js'
test('real CPU GGUF generation', {timeout: 600_000}, async t => {
  const ai=new BuiltinAI({performance:'fast',modelPath:process.env.BUILTIN_AI_TEST_MODEL,contextSize:512})
  t.after(()=>ai.close())
  let streamed=''
  const result=await ai.generate('Reply with only the word hello.',{maxTokens:16,onText:chunk=>streamed+=chunk})
  assert.ok(result.trim().length>0)
  assert.equal(streamed,result)
})
