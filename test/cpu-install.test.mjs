import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {cpuNativeDependencies} from '../scripts/cpu-install-plan.mjs'
test('CPU-only recipe is explicit, profile-aware and rejects unvalidated platforms',()=>{
 const deps=profile=>cpuNativeDependencies(profile,'linux','x64','2.36')
 assert.deepEqual(deps('text'),['@node-llama-cpp/linux-x64@3.22.4'])
 assert.deepEqual(deps('tasks'),['sharp@0.35.6','@img/sharp-linux-x64@0.35.6','@img/sharp-libvips-linux-x64@1.3.5'])
 assert.deepEqual(deps('full'),[...deps('text'),...deps('tasks')])
 for(const [p,a,g] of [['win32','x64','2.36'],['darwin','arm64','2.36'],['linux','arm64','2.36'],['linux','x64','']])assert.throws(()=>cpuNativeDependencies('full',p,a,g),/Linux glibc x64/)
 assert.throws(()=>deps('bad'),/Unknown package profile/)
})
test('CPU native recipe pins match the actual dependency lock and binary compatibility',async()=>{
 const lock=JSON.parse(await readFile(new URL('../package-lock.json',import.meta.url),'utf8')).packages
 for(const spec of cpuNativeDependencies('full','linux','x64','2.36')){
  const at=spec.lastIndexOf('@')
  assert.equal(lock['node_modules/'+spec.slice(0,at)].version,spec.slice(at+1))
 }
 assert.equal(lock['node_modules/node-llama-cpp'].version,lock['node_modules/@node-llama-cpp/linux-x64'].version)
 assert.equal(lock['node_modules/sharp'].optionalDependencies['@img/sharp-linux-x64'],lock['node_modules/@img/sharp-linux-x64'].version)
 assert.equal(lock['node_modules/@img/sharp-linux-x64'].optionalDependencies['@img/sharp-libvips-linux-x64'],lock['node_modules/@img/sharp-libvips-linux-x64'].version)
})
