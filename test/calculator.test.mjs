import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,mkdtemp,writeFile,rm,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync,spawnSync} from 'node:child_process'
import {calculate,CalculationError,calculatorLimits,createCalculatorTool,BuiltinAI} from '../dist/index.js'
import {calculate as taskCalculate} from '../dist/task-profile.js'

test('exact rational arithmetic, signs, associativity, precision and canonical form',()=>{
 const cases=[
  ['12.5 * (3 + 1)','50'],['0.1 + 0.2','3/10'],['1 / 3 + 1 / 6','1/2'],
  ['2+3*4','14'],['(2+3)*4','20'],['12/3/2','2'],['8-3-2','3'],
  ['-(2+3)*-2','10'],['-0.0','0'],['3/-4','-3/4'],['.25 + .75','1'],
  ['9007199254740993 + 1','9007199254740994'],['1/7*7','1'],['1 - -2','3'],
  ['  0012.500\n /\t 2.5  ','5'],['-(-(-5))','-5'],['1/(2/3)','3/2']
 ]
 for(const [expr,expected] of cases)assert.equal(calculate(expr).exact,expected,expr)
 assert.deepEqual(calculate('2/-4'),{exact:'-1/2',numerator:'-1',denominator:'2'})
 assert.deepEqual(taskCalculate('1/3'),calculate('1/3'))
})
test('300 differential fixtures against independent Python Fraction oracle',async()=>{
 const rows=JSON.parse(await readFile(new URL('./fixtures/calculator-oracle.json',import.meta.url),'utf8'))
 assert.equal(rows.length,300)
 for(const row of rows)assert.equal(calculate(row.expression).exact,row.exact,row.expression)
})
test('rejects malformed syntax, executable text, implicit multiplication and zero denominators',()=>{
 for(const expr of ['', ' ', '1/0','1/(2-2)','1+', '()', '(1','1)','2(3)','2 3','1e3','1.2.3','1.','NaN','Infinity','2**8','2^8','2%3','1//2','1,000','１+２','1\u00a0+2','x=1','process.exit(0)','Math.pow(2,3)','1;2','1/*comment*/2','\0',null,42]){
  assert.throws(()=>calculate(expr),e=>e instanceof CalculationError&&e.code==='BUILTIN_AI_CALCULATION_ERROR',String(expr))
 }
})
test('all expression/resource limits enforced and maximum legitimate literal works',()=>{
 assert.equal(calculate('9'.repeat(calculatorLimits.maxLiteralDigits)).exact,'9'.repeat(calculatorLimits.maxLiteralDigits))
 for(const [expr,pattern] of [[' '.repeat(1024)+'1',/character limit/],['9'.repeat(129),/digit limit/],['1+'.repeat(129)+'1',/token limit/],['('.repeat(33)+'1'+')'.repeat(33),/nesting limit/],['-'.repeat(33)+'1',/nesting limit/],[(('9'.repeat(128))+'*').repeat(4)+'9'.repeat(128),/result limit/]])assert.throws(()=>calculate(expr),pattern)
 assert.equal(calculate('('.repeat(32)+'1'+')'.repeat(32)).exact,'1')
})
test('explicit call validates generated arguments, rejects malicious expressions without executing code',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'calculator-test-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 const path=join(dir,'test.gguf');await writeFile(path,'GGUF-fixture')
 let response='{"expression":"42 * 2"}'
 const routes=[]
 const ai=new BuiltinAI({modelPath:path,offline:true,backend:{async generate(){return response},async close(){}},onRoute:p=>routes.push(p)})
 t.after(()=>ai.close())
 const tool=createCalculatorTool()
 const got=await ai.call('double 42',tool)
 assert.deepEqual(got.arguments,{expression:'42 * 2'})
 assert.equal(got.result.exact,'84')
 assert.equal(routes[0].reason,'explicit-path')
 response='{"expression":"process.exit(0)"}'
 await assert.rejects(ai.call('bad input',tool),CalculationError)
 response='{"expression":42}'
 await assert.rejects(ai.call('invalid schema',tool),/schema validation/)
 response='{"expression":"1 + 1","extra":true}'
 await assert.rejects(ai.call('extra property',tool),/schema validation/)
})
test('CLI calculation works with empty cache and transport blocked; invalid expressions fail',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'calculator-cli-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 // --import needs a file:// URL; a bare Windows path (D:\...) is read as a URL scheme.
 const guard=new URL('./offline-guard.mjs',import.meta.url).href
 const cli=fileURLToPath(new URL('../dist/cli.js',import.meta.url))
 const env={...process.env,BUILTIN_AI_OFFLINE:'1',BUILTIN_AI_CACHE_DIR:dir}
 const args=['--import',guard,cli,'calculate','--offline','--']
 const out=execFileSync(process.execPath,[...args,'-2.5 * 4'],{env,encoding:'utf8'})
 assert.deepEqual(JSON.parse(out),{exact:'-10',numerator:'-10',denominator:'1'})
 assert.deepEqual(await readdir(dir),[])
 const bad=spawnSync(process.execPath,[...args,'1/0'],{env,encoding:'utf8'})
 assert.notEqual(bad.status,0);assert.match(bad.stderr,/Division by zero/)
})
