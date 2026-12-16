// Creates preview npm artifacts; does not publish anything.
import {mkdtemp,cp,writeFile,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
const root=fileURLToPath(new URL('..',import.meta.url))
const base=JSON.parse(await readFile(join(root,'package.json'),'utf8'))
for(const profile of ['text','tasks']){
 const tmp=await mkdtemp(join(tmpdir(),'builtin-ai-profile-'))
 try{
  await cp(join(root,'dist'),join(tmp,'dist'),{recursive:true})
  await cp(join(root,'LICENSE'),join(tmp,'LICENSE'))
  await cp(join(root,'README.md'),join(tmp,'README.md'))
  const name='builtin-ai-'+profile
  const pkg={name,version:base.version,description:base.description+' ('+profile+' edition)',type:base.type,license:base.license,engines:base.engines,files:base.files,bin:{[name]:'./dist/cli.js'},exports:{...base.exports},dependencies:{...base.dependencies}}
  if(profile==='text')delete pkg.dependencies['@huggingface/transformers']
  else {
   delete pkg.dependencies['node-llama-cpp']
   pkg.exports={'.':{types:'./dist/task-profile.d.ts',import:'./dist/task-profile.js'}}
  }
  await writeFile(join(tmp,'package.json'),JSON.stringify(pkg,null,2)+'\n')
  const cmd=spawnSync(process.platform==='win32'?'npm.cmd':'npm',['pack','--ignore-scripts','--pack-destination',root,'--json'],{cwd:tmp,encoding:'utf8',shell:process.platform==='win32'})
  if(cmd.status!==0)throw Error(cmd.stderr)
  console.log(JSON.parse(cmd.stdout)[0].filename)
 }finally{await rm(tmp,{recursive:true,force:true})}
}
