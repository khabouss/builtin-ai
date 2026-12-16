import collections,json,pathlib,math,statistics
base=pathlib.Path('bench')
for domain,prev in [('news',['agnews-manifest.json','agnews-holdout-manifest.json']),('sentiment',['sst2-manifest.json'])]:
 stem='label-ranking-'+domain
 m=json.loads((base/(stem+'-manifest.json')).read_text())
 expected={x['index']:x['expected'] for x in m['cases']}
 labelset={l['label'] for l in m['labels']}
 assert len(expected)==100 and collections.Counter(expected.values())==dict.fromkeys(labelset,100//len(labelset))
 assert not set(expected)&{x['index'] for p in prev for x in json.loads((base/p).read_text())['cases']}
 bymode={};rawmode={}
 for mode in ['nli','semantic','semantic-batch']:
  p=base/(stem+'-'+mode)
  r=json.loads(p.with_suffix('.json').read_text())
  rows=r['rows'];s=r['summary']
  assert rows==[json.loads(l) for l in p.with_suffix('.jsonl').read_text().splitlines()]
  assert len(rows)==100 and {x['index']:x['expected'] for x in rows}==expected
  correct={};conf=collections.Counter();batches=collections.defaultdict(list)
  for x in rows:
   batches[x['batch']].append(x)
   assert math.isfinite(x['batchMs']) and x['batchMs']>=0
   if x['error'] is None:
    scores=x['result'];key='score' if mode=='nli' else 'similarity'
    assert len(scores)==len(labelset) and {y['label'] for y in scores}==labelset
    assert all(math.isfinite(y[key]) and (-1 if mode!='nli' else 0)<=y[key]<=1 for y in scores)
    assert all(a[key]>=b[key] for a,b in zip(scores,scores[1:]))
    if mode=='nli':assert abs(sum(y[key] for y in scores)-1)<1e-5
    pred=scores[0]['label']
   else:pred='ERROR'
   correct[x['index']]=pred==x['expected'];conf[x['expected'],pred]+=1
  for batch,group in batches.items():
   assert all(x['batchSize']==len(group) and x['batchMs']==group[0]['batchMs'] for x in group)
  assert len(batches)==(13 if mode=='semantic-batch' else 100)
  assert sum(correct.values())==s['correct'] and sum(x['error'] is not None for x in rows)==s['errors']
  assert abs(sum(g[0]['batchMs'] for g in batches.values())/100-s['meanMsPerExample'])<1e-8
  bymode[mode]=correct;rawmode[mode]={x["index"]:x for x in rows}
  print(domain,mode,s)
  print('confusion',{label:{pred:conf[label,pred] for pred in sorted(labelset)+['ERROR']} for label in sorted(labelset)})
 for mode in ['semantic','semantic-batch']:
  print('paired NLI vs',mode,collections.Counter((bymode['nli'][i],bymode[mode][i]) for i in expected))
 print('semantic batch agreement',sum(bymode['semantic'][i]==bymode['semantic-batch'][i] for i in expected),'correctness flags')

 paired=[(rawmode['semantic'][i]['result'],rawmode['semantic-batch'][i]['result']) for i in expected if rawmode['semantic'][i]['result'] and rawmode['semantic-batch'][i]['result']]
 print('semantic batch top-label agreement',sum(a[0]['label']==b[0]['label'] for a,b in paired),'/',len(paired))
 print('max absolute cosine score delta',max((abs({v['label']:v['similarity'] for v in a}[w['label']]-w['similarity']) for a,b in paired for w in b),default=None))
