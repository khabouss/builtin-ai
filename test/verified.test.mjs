import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,readFile,rm,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {VerifiedStore,checkAsset,OnnxBackend,BuiltinAI,translationModel} from '../dist/index.js'
const repo='test/model',revision='a'.repeat(40)
const weights=Buffer.from('some weights'),config=Buffer.from('{"name":"test"}')
const assets=[
 {path:'onnx/model.onnx',bytes:weights.length,hash:createHash('sha256').update(weights).digest('hex'),algorithm:'sha256'},
 {path:'config.json',bytes:config.length,hash:createHash('sha1').update('blob '+config.length+'\0').update(config).digest('hex'),algorithm:'git-sha1'}
]
const catalog={[repo]:{revision,assets}}
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'builtin-ai-verified-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir}
test('verified store pins revision, deduplicates downloads and verifies both hash algorithms',async t=>{
 const dir=await fixture(t);let calls=[]
 const store=new VerifiedStore(dir,false,undefined,async url=>{calls.push(url);return new Response(url.endsWith('config.json')?config:weights)},catalog)
 const [a,b]=await Promise.all([store.prepare(repo),store.prepare(repo)])
 assert.equal(a,b);assert.equal(calls.length,2);assert.ok(calls.every(url=>url.includes('/resolve/'+revision+'/')))
 assert.equal((await store.status(repo)).complete,true)
 assert.equal(await checkAsset(join(a,'config.json'),assets[1]),true)
 assert.equal(await store.prepare(repo),a);assert.equal(calls.length,2)
})
test('corrupted downloads fail closed and leave no partial weights',async t=>{
 const dir=await fixture(t)
 const store=new VerifiedStore(dir,false,undefined,async()=>new Response(Buffer.alloc(weights.length,1)),catalog)
 await assert.rejects(store.prepare(repo),/integrity mismatch/)
 const root=join(dir,'verified',repo,revision,'onnx')
 assert.deepEqual(await readdir(root),[])
 assert.equal((await store.status(repo)).complete,false)
})
test('offline legacy migration verifies old files before copying',async t=>{
 const dir=await fixture(t);const old=join(dir,repo)
 await mkdir(join(old,'onnx'),{recursive:true});await writeFile(join(old,'onnx/model.onnx'),weights);await writeFile(join(old,'config.json'),config)
 const store=new VerifiedStore(dir,true,undefined,async()=>{throw new Error('NETWORK MUST NOT BE USED')},catalog)
 const root=await store.prepare(repo);assert.deepEqual(await readFile(join(root,'onnx/model.onnx')),weights)
 await writeFile(join(root,'onnx/model.onnx'),Buffer.alloc(weights.length,2))
 assert.equal((await store.status(repo)).complete,false)
 await store.prepare(repo);assert.equal((await store.status(repo)).complete,true)
 await writeFile(join(old,'onnx/model.onnx'),Buffer.alloc(weights.length,2))
 await writeFile(join(root,'onnx/model.onnx'),Buffer.alloc(weights.length,2))
 await assert.rejects(store.prepare(repo),/offline mode/)
})
test('oversized assets and path traversal are rejected',async t=>{
 const dir=await fixture(t)
 const store=new VerifiedStore(dir,false,undefined,async()=>new Response(Buffer.alloc(weights.length+1)),catalog)
 await assert.rejects(store.prepare(repo),/exceeds pinned/)
 const unsafe=new VerifiedStore(dir,true,undefined,undefined,{[repo]:{revision,assets:[{...assets[0],path:'../bad'}]}})
 await assert.rejects(unsafe.prepare(repo),/Invalid model asset path/)
})
test('unknown models require explicit trust and invalid threads are rejected',async t=>{
 const dir=await fixture(t);const backend=new OnnxBackend(dir,true)
 await assert.rejects(backend.prepare('embed',{model:'unknown/model'}),/allowUnverifiedModel/)
 assert.deepEqual(await backend.prepare('embed',{model:'unknown/model',allowUnverifiedModel:true}),{path:'unknown/model',verified:false})
 assert.throws(()=>new BuiltinAI({threads:0}),/threads/)
})

test('translation routing promotes only measured language pairs',()=>{
  assert.equal(translationModel('English','French'),'Xenova/opus-mt-en-fr')
  assert.equal(translationModel('en','ar'),'Xenova/m2m100_418M')
  assert.equal(translationModel('fr','en'),'Xenova/m2m100_418M')
})
