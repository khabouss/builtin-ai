import collections,json,pathlib,math,statistics,sys
base=pathlib.Path('bench')
dataset=sys.argv[1] if len(sys.argv)>1 else 'agnews-holdout'
assert dataset in ('agnews-holdout','sst2')
manifest=json.loads((base/f'{dataset}-manifest.json').read_text())
old=json.loads((base/'agnews-manifest.json').read_text())
expected={x['index']:x['expected'] for x in manifest['cases']}
assert len(expected)==100
if dataset=='agnews-holdout':assert not set(expected)&{x['index'] for x in old['cases']}
assert collections.Counter(expected.values())==dict.fromkeys(manifest['labels'],100//len(manifest['labels']))
out={}
for model in ('compact','larger'):
 p=base/f'{dataset}-{model}'
 r=json.loads(p.with_suffix('.json').read_text()); rows=r['rows']; summary=r['summary']
 assert rows==[json.loads(line) for line in p.with_suffix('.jsonl').read_text().splitlines()]
 assert len(rows)==len(expected) and {x['index']:x['expected'] for x in rows}==expected
 correct={}; cf=collections.Counter()
 for x in rows:
  assert math.isfinite(x['ms']) and x['ms']>=0
  if x['error'] is None:
   assert len(x['result'])==len(manifest['labels'])
   assert {y['label'] for y in x['result']}==set(manifest['labels'])
   assert all(math.isfinite(y['score']) and 0<=y['score']<=1 for y in x['result'])
   assert all(a['score']>=b['score'] for a,b in zip(x['result'],x['result'][1:]))
   assert abs(sum(y['score'] for y in x['result'])-1)<1e-5
   pred=x['result'][0]['label']
  else:pred='ERROR'
  correct[x['index']]=pred==x['expected'];cf[x['expected'],pred]+=1
 assert sum(correct.values())==summary['correct'] and summary['total']==100
 assert sum(x['error'] is not None for x in rows)==summary['errors']
 assert abs(statistics.mean(x['ms'] for x in rows)-summary['meanMs'])<1e-8
 print(model,summary)
 print('confusion:',{label:{pred:cf[label,pred] for pred in manifest['labels']+['ERROR']} for label in manifest['labels']})
 out[model]=correct
print('paired both/default-only/larger-only/neither',collections.Counter((out['compact'][i],out['larger'][i]) for i in expected))
