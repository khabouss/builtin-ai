import collections,json,pathlib,math,statistics
base=pathlib.Path('bench')
for domain in ('trec','sentiment'):
 stem='example-ranker-'+domain
 m=json.loads((base/(stem+'-manifest.json')).read_text())
 expected={x['index']:x['expected'] for x in m['cases']};labels={x['label'] for x in m['labels']}
 assert len(expected)==(500 if domain=='trec' else 200)
 if domain=='trec':assert set(expected)==set(range(500))
 else:
  assert collections.Counter(expected.values())=={'negative':100,'positive':100}
  assert not set(expected)&{x['index'] for p in ['sst2-manifest.json','label-ranking-sentiment-manifest.json'] for x in json.loads((base/p).read_text())['cases']}
 for seed,groups in m['training'].items():
  assert len(groups)==len(labels) and {g['label'] for g in groups}==labels
  examples=[x for g in groups for x in g['examples']]
  assert all(len(g['examples'])==8 for g in groups)
  assert len({x['index'] for x in examples})==len(examples)
  ks={x['normalizedSha256'] for x in examples};assert len(ks)==len(examples) and not ks&{x['normalizedSha256'] for x in m['cases']}
 reports={}
 for mode in ['description','seed1','seed2','seed3']+(['nli'] if domain=='sentiment' else []):
  p=base/(stem+'-'+mode);d=json.loads(p.with_suffix('.json').read_text());rows=d['rows'];s=d['summary']
  assert rows==[json.loads(x) for x in p.with_suffix('.jsonl').read_text().splitlines()]
  assert len(rows)==len(expected) and {x['index']:x['expected'] for x in rows}==expected
  batches=collections.defaultdict(list);conf=collections.Counter();correct=0
  for x in rows:
   batches[x['batch']].append(x);assert math.isfinite(x['batchMs']) and x['batchMs']>=0
   if x['error'] is None:
    r=x['result'];assert len(r)==len(labels) and {y['label'] for y in r}==labels
    score='score' if mode=='nli' else 'similarity'
    assert all(math.isfinite(y[score]) and (-1 if mode!='nli' else 0)<=y[score]<=1 for y in r)
    assert all(a[score]>=b[score] for a,b in zip(r,r[1:]));pred=r[0]['label']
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
  reports[mode]=correct
 seeds=[reports['seed'+str(i)] for i in (1,2,3)]
 print('Across fixed seeds: mean accuracy',statistics.mean(seeds)/len(expected),'range',min(seeds)/len(expected),max(seeds)/len(expected),'baseline',reports['description']/len(expected))
