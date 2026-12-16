// Online public dataset preparation; sends only public dataset row indices.
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {protocol,totalRows,source,indices,prepare,verify} from './boolq-core.mjs'
const cache=resolve(process.env.BUILTIN_AI_TEST_CACHE??'.integration-cache')
const manifestPath=new URL('./boolq-manifest.json',import.meta.url)
const old=await readFile(manifestPath,'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return null;throw e})
const ids=indices(),cases=[]
for(let i=0;i<ids.length;i+=6){
 cases.push(...await Promise.all(ids.slice(i,i+6).map(async id=>{
  const r=await fetch(source+'&offset='+id+'&length=1',{signal:AbortSignal.timeout(30000)})
  if(!r.ok)throw Error('Dataset HTTP '+r.status+' for index '+id)
  const data=await r.json()
  if(data.num_rows_total!==totalRows||data.rows.length!==1||data.rows[0].row_idx!==id||data.rows[0].truncated_cells?.length)throw Error('Unexpected/truncated row '+id)
  return prepare(id,data.rows[0].row)
 })))
 console.log('Prepared',cases.length)
}
const manifest={protocol,source,totalRows,rows:verify(cases,old)}
await mkdir(cache,{recursive:true})
await writeFile(join(cache,'boolq-input.json'),JSON.stringify(cases,null,2)+'\n')
if(!old)await writeFile(manifestPath,JSON.stringify(manifest,null,2)+'\n',{flag:'wx'})
console.log('Verified frozen sample of '+cases.length)
