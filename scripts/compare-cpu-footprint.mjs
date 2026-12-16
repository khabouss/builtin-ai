import {readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const get=name=>readFile(new URL('../bench/'+name,import.meta.url),'utf8').then(JSON.parse)
const standard=await get('package-install-results.json')
const cpu=await get('package-install-cpu-results.json')
assert.equal(standard.installMode,'standard')
assert.equal(cpu.installMode,'cpu')
for(const key of ['node','platform','arch'])assert.equal(standard[key],cpu[key])
const profiles=standard.reports.map(before=>{
 const after=cpu.reports.find(x=>x.profile===before.profile)
 assert.ok(after);assert.equal(before.version,after.version);assert.deepEqual(before.runtimeVersions,after.runtimeVersions);assert.equal(before.typescript,true);assert.equal(after.typescript,true)
 assert.ok(before.installedBytes>0&&after.installedBytes>0)
 if(before.profile!=='tasks')assert.ok(after.installedBytes<before.installedBytes,'CPU profile did not reduce installation footprint')
 const savedBytes=before.installedBytes-after.installedBytes
 return {profile:before.profile,version:before.version,standardBytes:before.installedBytes,cpuBytes:after.installedBytes,savedBytes,reductionPercent:savedBytes/before.installedBytes*100,standardLlamaPackages:before.nativeLlamaBytes,cpuLlamaPackages:after.nativeLlamaBytes}
})
const result={node:cpu.node,platform:cpu.platform,arch:cpu.arch,note:'Same-run measured npm node_modules footprint, excludes weights and npm cache. No claim of RAM savings or cross-platform applicability.',profiles}
await writeFile(new URL('../bench/cpu-footprint-comparison.json',import.meta.url),JSON.stringify(result,null,2)+'\n')
console.log(JSON.stringify(result,null,2))
