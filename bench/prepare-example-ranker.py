"""Select fixed training prototypes and test cases without looking at inference outputs."""
import pathlib,json,csv,hashlib,collections
base=pathlib.Path('bench');cache=pathlib.Path('.integration-cache')
hashes={'trec-train.jsonl':'2ccf359da160a8e461c4d85cc4b20aafe5defc3175489fc4f93e9ede20f0f215','trec-test.jsonl':'fafc3f4576ccfb08a8d8e95a3a93041ebf61deaa8a020e26963617f171bdc6e6','sst2-train.tsv':'ec192f833a64da08f475488a77b0d0b47db47acd0f458bd18433fc793b569920','sst2-test.tsv':'831169c7e2e429d6026e1bdbb542f33b636e3e596caad9602ebc953c205928b7'}
def digest(x):return hashlib.sha256(x.encode()).hexdigest()
def key(x):return ' '.join(x.casefold().split())
for f,h in hashes.items():assert hashlib.sha256((cache/f).read_bytes()).hexdigest()==h
def read(d,split):
 if d=='trec':return [(x['label_coarse_original'],x['text']) for x in map(json.loads,(cache/f'trec-{split}.jsonl').read_text().splitlines())]
 return [('negative' if r[1]=='0' else 'positive',r[0]) for r in csv.reader((cache/f'sst2-{split}.tsv').open(encoding='utf-8',newline=''),delimiter='\t')]
for domain,prev in [('trec','prepared-ranker-trec-manifest.json'),('sentiment','label-ranking-sentiment-manifest.json')]:
 old=json.loads((base/prev).read_text());labels=old['labels']
 train,test=[read('trec' if domain=='trec' else 'sentiment',s) for s in ('train','test')]
 assert (len(train),len(test))==((5452,500) if domain=='trec' else (6920,1821))
 testkeys={key(t) for _,t in test}
 if domain=='trec':indices=list(range(len(test)))
 else:
  excluded={x['index'] for p in ('sst2-manifest.json','label-ranking-sentiment-manifest.json') for x in json.loads((base/p).read_text())['cases']}
  assert len(excluded)==200
  indices=sorted(i for label in labels for i in sorted((i for i,(y,t) in enumerate(test) if y==label['label'] and i not in excluded),key=lambda i:digest(f'local-ai-fewshot-v1:{domain}:test:{i}'))[:100])
 cases=[dict(index=i,expected=test[i][0],text=test[i][1]) for i in indices]
 selections={};example_sets={}
 for seed in (1,2,3):
  used=set();examples=[];selection=[]
  for label in labels:
   y=label['label'];chosen=[]
   for i in sorted((i for i,(l,t) in enumerate(train) if l==y and key(t) not in testkeys and 0<len(t)<=4096 and t.strip()),key=lambda i:digest(f'local-ai-fewshot-v1:{domain}:{seed}:{i}')):
    text=train[i][1];k=key(text)
    if k in used:continue
    used.add(k);chosen.append(dict(index=i,sha256=digest(text),normalizedSha256=digest(k)))
    if len(chosen)==8:break
   assert len(chosen)==8
   selection.append(dict(label=y,examples=chosen))
   examples.append(dict(label=y,examples=[train[x['index']][1] for x in chosen]))
  selections[str(seed)]=selection;example_sets[str(seed)]=examples
 m=dict(domain=domain,labels=labels,source=old['source'],trainSource=('https://huggingface.co/datasets/SetFit/TREC-QC/resolve/0a34640b3cac3affef6f0abdfb81e3d0ecffcf92/train.jsonl' if domain=='trec' else 'https://raw.githubusercontent.com/clairett/pytorch-sentiment-classification/master/data/SST2/train.tsv'),sourceHashes={f:h for f,h in hashes.items() if f.startswith('trec' if domain=='trec' else 'sst2')},trainCount=len(train),testCount=len(test),selection='Three predetermined seeds, 8 unique examples per label from train by SHA256(local-ai-fewshot-v1:<domain>:<seed>:<train-index>), exclude all normalized test texts; full TREC test or 200 fresh balanced SST2 cases.',training=selections,cases=[dict(index=c['index'],expected=c['expected'],sha256=digest(c['text']),normalizedSha256=digest(key(c['text']))) for c in cases])
 p=base/f'example-ranker-{domain}-manifest.json'
 if p.exists():assert json.loads(p.read_text())==m
 else:p.write_text(json.dumps(m,indent=2)+'\n')
 (cache/f'example-ranker-{domain}-input.json').write_text(json.dumps(dict(cases=cases,examples=example_sets))+'\n')
 print(domain,len(cases),collections.Counter(c['expected'] for c in cases),[(s,len(es)*8) for s,es in selections.items()])
