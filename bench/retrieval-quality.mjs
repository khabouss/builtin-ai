import {BuiltinAI} from '../dist/index.js'
import {documents,queries} from './retrieval-fixtures.mjs'
import {writeFile} from 'node:fs/promises'
const ai=new BuiltinAI({cacheDir:process.env.BUILTIN_AI_TEST_CACHE,offline:true,threads:2})
const stop=new Set('a an the i how can do to of in on for with at is are my me where when what should by from be and this it'.split(' '))
const tokens=text=>(text.toLowerCase().match(/[a-z0-9]+/g)??[]).filter(t=>!stop.has(t))
const lexicalDocs=documents.map(d=>({id:d.id,tokens:tokens(d.text)}))
const avgLength=lexicalDocs.reduce((a,d)=>a+d.tokens.length,0)/lexicalDocs.length
function lexical(query){
 const q=new Set(tokens(query)),N=lexicalDocs.length,k1=1.2,b=.75
 return lexicalDocs.map(d=>{
  let score=0
  for(const term of q){
   const df=lexicalDocs.filter(doc=>doc.tokens.includes(term)).length,tf=d.tokens.filter(t=>t===term).length
   const idf=Math.log(1+(N-df+.5)/(df+.5))
   score+=idf*(tf*(k1+1))/(tf+k1*(1-b+b*d.tokens.length/avgLength))
  }
  return {documentId:d.id,score}
 }).sort((a,b)=>b.score-a.score||(a.documentId<b.documentId?-1:1))
}
const metric=(rankings)=>({top1:rankings.filter(r=>r===1).length,top3:rankings.filter(r=>r>0&&r<=3).length,mrr:rankings.reduce((s,r)=>s+(r?1/r:0),0)/rankings.length})
try{
 const index=ai.createIndex()
 const started=performance.now();await index.upsert(documents);const indexMs=performance.now()-started
 const results=[]
 for(const {query,expected} of queries){
  const t=performance.now();const hits=await index.search(query,{limit:documents.length});const ms=performance.now()-t
  const baseline=lexical(query)
  results.push({query,expected,semanticRank:hits.findIndex(h=>h.documentId===expected)+1,lexicalRank:baseline.findIndex(h=>h.documentId===expected)+1,semanticTop:hits[0].documentId,lexicalTop:baseline[0].documentId,score:hits[0].score,ms})
 }
 const report={model:index.embeddingId,node:process.version,platform:process.platform,arch:process.arch,threads:2,documents:documents.length,queries:queries.length,indexMs,semantic:metric(results.map(r=>r.semanticRank)),lexical:metric(results.map(r=>r.lexicalRank)),meanQueryMs:results.reduce((sum,r)=>sum+r.ms,0)/results.length,note:'Hand-written small English diagnostic, one relevant document per query; BM25 lexical baseline (k1=1.2, b=.75; English stopwords, no stemming); not a representative benchmark.',results}
 await writeFile(new URL('retrieval-quality-results.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify({semantic:report.semantic,lexical:report.lexical,indexMs:report.indexMs,meanQueryMs:report.meanQueryMs},null,2))
}finally{await ai.close()}
