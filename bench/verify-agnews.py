import collections, json, pathlib, math
p=pathlib.Path('bench')
m=json.loads((p/'agnews-manifest.json').read_text())
r=json.loads((p/'agnews-v20.json').read_text())
assert r['rows']==[json.loads(x) for x in (p/'agnews-v20.jsonl').read_text().splitlines()]
assert len(m['cases'])==40 and len(r['rows'])==80
expected={x['index']:x['expected'] for x in m['cases']}
assert collections.Counter(expected.values())==dict.fromkeys(m['labels'],10)
scores={}
for mode in ('default','news'):
 rows=[x for x in r['rows'] if x['mode']==mode]
 assert len(rows)==40 and set(x['index'] for x in rows)==set(expected)
 for x in rows:
  assert x['expected']==expected[x['index']] and x['error'] is None and x['ms']>0
  assert set(y['label'] for y in x['result'])==set(m['labels']) and len(x['result'])==4
  s=[y['score'] for y in x['result']]
  assert all(math.isfinite(y) and 0<=y<=1 for y in s) and s==sorted(s,reverse=True) and abs(sum(s)-1)<1e-5
 scores[mode]={x['index']:x['result'][0]['label']==x['expected'] for x in rows}
 print(mode, sum(scores[mode].values()), '/40', {label:sum(scores[mode][i] for i in expected if expected[i]==label) for label in m['labels']})
 print('mean ms',sum(x['ms'] for x in rows)/40)
print('paired both/default-only/news-only/neither',collections.Counter((scores['default'][i],scores['news'][i]) for i in expected))
