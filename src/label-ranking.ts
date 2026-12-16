/** A caller-supplied category and its descriptive text for semantic matching. */
export interface SemanticLabel { label:string; description:string }
/** Cosine similarity, not a calibrated probability or an NLI confidence score. */
export interface SemanticLabelMatch { label:string; similarity:number }
/** Labeled local examples used to form a normalized embedding centroid. */
export interface ExampleLabel { label:string; examples:string[] }

/** Prepared descriptions stored in memory, bound to the originating engine and embedding options. */
export interface PreparedLabelRanker {
 rank(text:string,signal?:AbortSignal):Promise<SemanticLabelMatch[]>
 rankBatch(texts:string[],signal?:AbortSignal):Promise<SemanticLabelMatch[][]>
}
export function copyRankingTexts(texts:string[]):string[]{
 if(!Array.isArray(texts)||texts.length<1||texts.length>16||Array.from(texts).some(t=>typeof t!=='string'||!t.trim()||t.length>32768))throw Error('Expected 1–16 non-empty texts, at most 32768 characters each')
 return [...texts]
}
export function copySemanticLabels(labels:SemanticLabel[]):SemanticLabel[]{
 if(!Array.isArray(labels)||labels.length<2||labels.length>32)throw Error('Expected 2–32 semantic labels')
 const copied=Array.from(labels,l=>{
  if(!l||typeof l.label!=='string'||!l.label.trim()||l.label.length>256||typeof l.description!=='string'||!l.description.trim()||l.description.length>2048)throw Error('Semantic label requires a non-empty label (max 256 characters) and description (max 2048 characters)')
  return {label:l.label,description:l.description}
 })
 if(new Set(copied.map(l=>l.label)).size!==copied.length)throw Error('Semantic labels must be distinct')
 return copied
}
export function prepareLabelRanking(texts:string[],labels:SemanticLabel[]){
 const queries=copyRankingTexts(texts),copied=copySemanticLabels(labels)
 return {input:[...queries,...copied.map(l=>l.description)],labels:copied,queryCount:queries.length}
}

function normalizeVectors(vectors:number[][],count:number,expectedDimension?:number):number[][]{
 if(!Array.isArray(vectors)||vectors.length!==count)throw Error('Invalid semantic label embedding count')
 const dim=expectedDimension??vectors[0]?.length
 if(!dim||dim>8192)throw Error('Invalid semantic label embedding dimension')
 return Array.from(vectors,v=>{
  if(!Array.isArray(v)||v.length!==dim||Array.from(v).some(x=>typeof x!=='number'||!Number.isFinite(x)))throw Error('Invalid semantic label embedding dimension or values')
  const norm=Math.hypot(...v)
  if(!Number.isFinite(norm)||norm===0)throw Error('Invalid semantic label embedding norm')
  return v.map(x=>x/norm)
 })
}
function rankNormalized(queries:number[][],labelVectors:number[][],labels:readonly {label:string}[]):SemanticLabelMatch[][]{
 const dim=labelVectors[0].length
 return queries.map(query=>labels.map((l,i)=>{
  const other=labelVectors[i]
  let similarity=0
  for(let j=0;j<dim;j++)similarity+=query[j]*other[j]
  return {label:l.label,similarity:Math.max(-1,Math.min(1,similarity))}
 }).sort((a,b)=>b.similarity-a.similarity))
}
export function rankLabelVectors(vectors:number[][],labels:SemanticLabel[],queryCount:number):SemanticLabelMatch[][]{
 const normalized=normalizeVectors(vectors,queryCount+labels.length)
 return rankNormalized(normalized.slice(0,queryCount),normalized.slice(queryCount),labels)
}
/** Internal factory. Label vectors are copied and normalized once, then not exposed. */
export function prepareLabelVectorRanker(labels:readonly {label:string}[],vectors:number[][],embed:(texts:string[],signal?:AbortSignal)=>Promise<number[][]>):PreparedLabelRanker{
 const normalized=normalizeVectors(vectors,labels.length)
 const rankBatch=async(texts:string[],signal?:AbortSignal)=>{
  const queries=copyRankingTexts(texts)
  signal?.throwIfAborted()
  const embedded=await embed(queries,signal)
  signal?.throwIfAborted()
  return rankNormalized(normalizeVectors(embedded,queries.length,normalized[0].length),normalized,labels)
 }
 return Object.freeze({rank:async(text:string,signal?:AbortSignal)=>(await rankBatch([text],signal))[0],rankBatch})
}

/** Validate and snapshot the entire labeled dataset before starting inference. */
export function copyExampleLabels(labels:ExampleLabel[]):ExampleLabel[]{
 if(!Array.isArray(labels)||labels.length<2||labels.length>32)throw Error('Expected 2–32 example labels')
 const examplesSeen=new Set<string>(),ids=new Set<string>()
 const copied=Array.from(labels,l=>{
  if(!l||typeof l.label!=='string'||!l.label.trim()||l.label.length>256||ids.has(l.label))throw Error('Example labels must be distinct non-empty IDs (max 256 characters)')
  ids.add(l.label)
  if(!Array.isArray(l.examples)||l.examples.length<1||l.examples.length>16)throw Error('Expected 1–16 examples per label')
  const examples=Array.from(l.examples,e=>{
   if(typeof e!=='string'||!e.trim()||e.length>4096)throw Error('Example must be non-empty and at most 4096 characters')
   const key=e.trim()
   if(examplesSeen.has(key))throw Error('Duplicate example text')
   examplesSeen.add(key)
   if(examplesSeen.size>128)throw Error('At most 128 total examples')
   return e
  })
  return {label:l.label,examples}
 })
 return copied
}
/** Each example contributes equally after L2 normalization. The final ranker normalizes the centroid. */
export function exampleCentroid(vectors:number[][],count:number):number[]{
 const rows=normalizeVectors(vectors,count)
 const center=Array(rows[0].length).fill(0) as number[]
 for(const row of rows)for(let i=0;i<center.length;i++)center[i]+=row[i]/count
 // A zero centroid cannot provide a cosine score.
 return normalizeVectors([center],1)[0]
}
