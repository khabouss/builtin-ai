import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {BuiltinAI} from '../dist/index.js'
test('generation thread preference validates independently of existing ONNX option',async()=>{
 for(const value of [0,-1,129,1.5,NaN,Infinity,'2',null]) assert.throws(()=>new BuiltinAI({generationThreads:value}),/generationThreads/)
 for(const value of [undefined,1,2,128]){const ai=new BuiltinAI({threads:2,generationThreads:value});await ai.close()}
 assert.throws(()=>new BuiltinAI({threads:0,generationThreads:2}),/threads/)
})
test('CLI validates generation threads before inference or cache access',()=>{
 const result=spawnSync(process.execPath,['dist/cli.js','generate','--offline','--generation-threads','0','hello'],{encoding:'utf8'})
 assert.notEqual(result.status,0)
 assert.match(result.stderr,/generationThreads/)
 const help=spawnSync(process.execPath,['dist/cli.js','--help'],{encoding:'utf8'})
 assert.match(help.stdout,/--generation-threads N/)
})
