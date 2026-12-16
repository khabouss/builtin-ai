import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {BuiltinAI, createCalculatorTool, CalculationError} from '../dist/index.js'
import {indices as old} from '../bench/gsm8k-core.mjs'
import {indices as prior} from '../bench/gsm8k-calculator-core.mjs'
import {indices,manifest,prepare,settings} from '../bench/gsm8k-constrained-core.mjs'
import {readFile} from 'node:fs/promises'

test('constrained calculator is explicit, same description/schema, legacy default unchanged',()=>{
 const a=createCalculatorTool(), b=createCalculatorTool({constrained:true})
 assert.equal(a.grammar,undefined);assert.equal(createCalculatorTool({constrained:false}).grammar,undefined)
 assert.equal(a.name,b.name);assert.equal(a.description,b.description);assert.deepEqual(a.schema,b.schema)
 assert.match(b.grammar,/root ::= /);assert.match(b.grammar,/sum ::= /)
 assert.throws(()=>createCalculatorTool({constrained:'true'}),TypeError)
 assert.deepEqual(b.execute({expression:'-(2+3)*-4'}),a.execute({expression:'-(2+3)*-4'}))
 for(const expression of ['1/0','1=1','1*process.exit(0)','9'.repeat(129)])assert.throws(()=>b.execute({expression}),CalculationError)
})
test('grammar reaches custom backend without weakening schema, routing, parser or cancellation',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'constrained-calc-test-'));t.after(()=>rm(dir,{recursive:true,force:true}))
 const modelPath=join(dir,'x.gguf');await writeFile(modelPath,'GGUF')
 let output='{"expression":"3 * (2 + 4)"}',calls=0
 const tool=createCalculatorTool({constrained:true}), options=[], routes=[]
 const ai=new BuiltinAI({modelPath,offline:true,backend:{async generate(path,prompt,o){assert.equal(path,modelPath);options.push(o);calls++;return output},async close(){}},onRoute:x=>routes.push(x)})
 t.after(()=>ai.close())
 const r=await ai.call('calculate',tool)
 assert.equal(r.result.exact,'18');assert.equal(options[0].grammar,tool.grammar);assert.deepEqual(options[0].schema,tool.schema)
 assert.equal(routes[0].reason,'explicit-path')
 output='{"expression":"2+2","extra":true}';await assert.rejects(ai.call('bad',tool),/schema validation/)
 output='{"expression":"2=2"}';await assert.rejects(ai.call('bad',tool),CalculationError)
 output='{"expression":2}';await assert.rejects(ai.call('bad',tool),/schema validation/)
 output='{"expression":"2+2"}';await ai.call('legacy',createCalculatorTool());assert.equal(options.at(-1).grammar,undefined)
 const c=new AbortController();c.abort();const count=calls
 await assert.rejects(ai.call('aborted',tool,{signal:c.signal}),{name:'AbortError'});assert.equal(calls,count)
 await assert.rejects(ai.generate('bad',{grammar:''}),/GBNF/);await assert.rejects(ai.generate('bad',{grammar:'a'.repeat(16385)}),/GBNF/)
 assert.equal(calls,count)
})
test('new grammar holdout is fixed, disjoint and pinned',async()=>{
 const f=JSON.parse(await readFile(new URL('../bench/gsm8k-constrained-manifest.json',import.meta.url),'utf8'))
 const rows=indices();assert.equal(rows.length,20);assert.equal(new Set(rows).size,20)
 assert.ok(rows.every(i=>!old().includes(i)&&!prior().includes(i)))
 assert.deepEqual(rows,f.rows.map(r=>r.index));assert.deepEqual(f.settings,settings)
 assert.equal(f.grammar,createCalculatorTool({constrained:true}).grammar)
 assert.throws(()=>prepare(Buffer.from('wrong')),/hash mismatch/);assert.throws(()=>manifest([]),/Unexpected sample/)
})
