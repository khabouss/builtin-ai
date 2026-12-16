import {BuiltinAI} from '../dist/index.js'
import {performance} from 'node:perf_hooks'
const cases=[
 ['Hello, how are you?',['Bonjour, comment allez-vous ?','Salut, comment vas-tu ?']],
 ['The hotel is near the train station.',['L’hôtel est près de la gare.','L’hôtel est proche de la gare.']],
 ['Your reservation is confirmed.',['Votre réservation est confirmée.']],
 ['Please enter your email address.',['Veuillez saisir votre adresse e-mail.','Veuillez entrer votre adresse électronique.']],
 ['I do not understand the question.',['Je ne comprends pas la question.']],
 ['The train leaves at eight tomorrow morning.',['Le train part demain matin à huit heures.']],
 ['Cancel the order without charging the customer.',['Annulez la commande sans facturer le client.']],
 ['The room has two beds and a private bathroom.',['La chambre dispose de deux lits et d’une salle de bain privée.']]
]
const norm=s=>s.toLowerCase().normalize('NFC').replace(/[’']/g,"'").replace(/\s+/g,' ').replace(/\s([?!.,])/g,'$1').trim()
function score(a,b){a=norm(a);b=norm(b);let v=0;for(let n=1;n<=6;n++){let ac=new Map(),bc=new Map();for(let i=0;i<=a.length-n;i++){const k=a.slice(i,i+n);ac.set(k,(ac.get(k)||0)+1)}for(let i=0;i<=b.length-n;i++){const k=b.slice(i,i+n);bc.set(k,(bc.get(k)||0)+1)}let m=0;for(const[k,c]of ac)m+=Math.min(c,bc.get(k)||0);const p=m/Math.max(1,a.length-n+1),r=m/Math.max(1,b.length-n+1);v+=p+r?5*p*r/(4*p+r):0}return v/6}
let results=[]
for(const model of ['Xenova/m2m100_418M','Xenova/opus-mt-en-fr']){
 const ai=new BuiltinAI({offline:process.env.BUILTIN_AI_TEST_OFFLINE==='1',cacheDir:process.env.BUILTIN_AI_TEST_CACHE,threads:4})
 await ai.prepareTask('translate',{model})
 const examples=[]
 const start=performance.now()
 for(const [input,references] of cases){
   const t=performance.now()
   const output=await ai.translate(input,{from:'en',to:'fr',model,maxTokens:96})
   examples.push({input,references,output,ms:Math.round(performance.now()-t),score:Math.max(...references.map(ref=>score(output,ref)))})
 }
 results.push({model,elapsedMs:Math.round(performance.now()-start),meanChrF:examples.reduce((s,x)=>s+x.score,0)/examples.length,examples});await ai.close()
}
console.log(JSON.stringify({note:'Small hand-written diagnostic, actual SDK single-text calls and verified local weights, 4 ONNX threads; score is character n-gram F beta=2 (whitespace/punctuation normalization and best reference). Not a representative quality benchmark.',results},null,2))
