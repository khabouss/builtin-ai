import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {BuiltinAI} from '../dist/index.js'
import {documents} from '../bench/retrieval-fixtures.mjs'
test('real cached MiniLM semantic retrieval, persistence and source provenance', {timeout:180000},async t=>{
 const ai=new BuiltinAI({cacheDir:process.env.BUILTIN_AI_TEST_CACHE,offline:process.env.BUILTIN_AI_TEST_OFFLINE==='1',threads:2})
 const dir=await mkdtemp(join(tmpdir(),'builtin-ai-retrieval-'));t.after(async()=>{await ai.close();await rm(dir,{recursive:true,force:true})})
 const index=ai.createIndex();await index.upsert(documents)
 assert.equal(index.stats.dimension,384);assert.equal(index.stats.documents,documents.length)
 const hit=(await index.search('How can I arrange to see a doctor?',{limit:1}))[0]
 assert.equal(hit.documentId,'medical');assert.equal(hit.text,documents.find(d=>d.id==='medical').text.slice(hit.start,hit.end))
 const path=join(dir,'index.json');await index.save(path);const restored=await ai.openIndex(path)
 assert.deepEqual(await restored.search('How can I arrange to see a doctor?',{limit:3}),await index.search('How can I arrange to see a doctor?',{limit:3}))
})
