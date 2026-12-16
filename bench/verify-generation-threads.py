"""Independent check of the local native benchmark JSON and log."""
import json, statistics, pathlib
p=pathlib.Path(__file__).parent
data=json.loads((p/'generation-threads-v19.json').read_text())
rows=data['rows']
assert rows==[json.loads(line) for line in (p/'validation-v19-native.log').read_text().splitlines() if line.startswith('{')]
assert [(x['round'],x['requested']) for x in rows]==[(r,t) for r,order in [(1,[1,4,2,'default']),(2,['default',2,4,1])] for t in order]
for requested in [1,2,4,'default']:
 group=[row for row in rows if row['requested']==requested]
 cold=[row['cold'] for row in group]
 warm=[v for row in group for v in row['warm']]
 assert len(warm)==10
 for v in cold+warm:
  assert v['answer']=='Paris' and v['finishReason']=='stop' and v['ms']>0
  assert (v['evaluatedInputTokens'],v['evaluatedOutputTokens'])==(85,2)
  assert 1<=v['currentThreads']<=v['idealThreads']
  if requested!='default': assert v['idealThreads']==requested
 print(requested,'observed',sorted({v['currentThreads'] for v in cold+warm}),'cold_ms',round(statistics.median(v['ms'] for v in cold),2),'warm_median_ms',round(statistics.median(v['ms'] for v in warm),2),'warm_min/max',round(min(v['ms'] for v in warm),2),round(max(v['ms'] for v in warm),2))
print('Verified 48 native responses and paired order')
