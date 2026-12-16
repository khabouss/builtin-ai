import collections,json,pathlib,math
base=pathlib.Path('bench')
for domain in ('news','trec'):
 stem='prepared-ranker-'+domain
 m=json.loads((base/(stem+'-manifest.json')).read_text())
 expected={x['index']:x['expected'] for x in m['cases']}
 labels={x['label'] for x in m['labels']}
 assert len(expected)==(100 if domain=='news' else 500)
 if domain=='news':
  assert collections.Counter(expected.values())==dict.fromkeys(labels,25)
  assert not set(expected)&{x['index'] for p in ['agnews-manifest.json','agnews-holdout-manifest.json','label-ranking-news-manifest.json'] for x in json.loads((base/p).read_text())['cases']}
 else:assert set(expected)==set(range(500))
 raw={}
 for mode in ('joint-single','joint-batch','prepared-single','prepared-batch'):
  p=base/(stem+'-'+mode);d=json.loads(p.with_suffix('.json').read_text());rows=d['rows'];s=d['summary']
  assert rows==[json.loads(x) for x in p.with_suffix('.jsonl').read_text().splitlines()]
  assert len(rows)==len(expected) and {x['index']:x['expected'] for x in rows}==expected
  batches=collections.defaultdict(list);conf=collections.Counter();correct=0
  for x in rows:
   batches[x['batch']].append(x);assert math.isfinite(x['batchMs']) and x['batchMs']>=0
   if x['error'] is None:
    r=x['result'];assert len(r)==len(labels) and {y['label'] for y in r}==labels
    assert all(math.isfinite(y['similarity']) and -1<=y['similarity']<=1 for y in r)
    assert all(a['similarity']>=b['similarity'] for a,b in zip(r,r[1:]));pred=r[0]['label']
   else:pred='ERROR'
   correct+=pred==x['expected'];conf[x['expected'],pred]+=1
  for b in batches.values():assert all(x['batchSize']==len(b) and x['batchMs']==b[0]['batchMs'] for x in b)
  assert len(batches)==math.ceil(len(expected)/s['batchSize'])
  assert correct==s['correct'] and sum(x['error'] is not None for x in rows)==s['errors']
  elapsed=sum(b[0]['batchMs'] for b in batches.values())
  assert abs(elapsed/len(expected)-s['meanMsPerExample'])<1e-8
  assert abs((elapsed+s['prepareMs'])/len(expected)-s['meanMsWithPreparation'])<1e-8
  print(domain,mode,s)
  print('correct by class',{l:(conf[l,l],sum(v for (y,_),v in conf.items() if y==l)) for l in sorted(labels)})
  raw[mode]={x['index']:x for x in rows}
 for suffix in ('single','batch'):
  a,b=raw['joint-'+suffix],raw['prepared-'+suffix]
  pairs=[(a[i]['result'],b[i]['result'],expected[i]) for i in expected if a[i]['result'] and b[i]['result']]
  print('paired',suffix,collections.Counter((x[0]['label']==e,y[0]['label']==e) for x,y,e in pairs),'top agreement',sum(x[0]['label']==y[0]['label'] for x,y,e in pairs),'/',len(pairs))
 pairs=[(raw['prepared-single'][i]['result'],raw['prepared-batch'][i]['result']) for i in expected if raw['prepared-single'][i]['result'] and raw['prepared-batch'][i]['result']]
 print('prepared single/batch agreement',sum(x[0]['label']==y[0]['label'] for x,y in pairs),'/',len(pairs),'max score difference',max(abs({z['label']:z['similarity'] for z in x}[v['label']]-v['similarity']) for x,y in pairs for v in y))
