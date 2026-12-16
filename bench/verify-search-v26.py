"""Independently recompute benchmark summaries and full case coverage."""
import json,math,statistics
from pathlib import Path
root=Path(__file__).resolve().parent
heap=json.loads((root/'search-heap-results.json').read_text())
assert heap['reference']=='v0.25.0'
seen=set()
for r in heap['results']:
    key=(r['count'],r['limit'])
    assert key not in seen;seen.add(key)
    assert r['dimension']==384 and r['queries']==r['exactParity']==60
    for prefix in ('old','new'):
        xs=r[prefix+'Ms'];assert len(xs)==60 and all(math.isfinite(x) and x>=0 for x in xs)
        assert math.isclose(statistics.mean(xs),r[prefix+'MeanMs'])
        assert r[prefix+'MedianMs']==sorted(xs)[30]
    print(key, 'median ratio', r['oldMedianMs']/r['newMedianMs'])
assert seen=={(n,k) for n in (100,1000,5000,10000) for k in (1,5,100)}
manifest=json.loads((root/'multilingual-manifest.json').read_text())
for mode in ('compact','multilingual'):
    expected={}
    for config,spec in manifest.items():
        langs=config.split('-')
        for l in langs:expected[(config,l,langs[1-langs.index(l)])]={str(x['id']) for x in spec['rows']}
    groups={key:{} for key in expected}
    summary=json.loads((root/f'search-batch-real-{mode}.json').read_text())
    for line in (root/f'search-batch-real-{mode}.jsonl').read_text().splitlines():
        r=json.loads(line);key=(r['config'],r['queryLang'],r['targetLang'])
        assert r['id'] in expected[key] and r['id'] not in groups[key]
        for field in ('single','batch'):
            h=r[field];ids=[x['id'] for x in h]
            assert len(ids)==len(set(ids))==5 and set(ids)<=expected[key]
            scores=[x['score'] for x in h];assert all(math.isfinite(x) and -1<=x<=1 for x in scores) and scores==sorted(scores,reverse=True)
        groups[key][r['id']]=r
    totals=dict(count=0,singleCorrect=0,batchCorrect=0,top1Agree=0,top5Agree=0,singleMs=0,batchMs=0)
    for r in summary['reports']:
        key=(r['config'],r['queryLang'],r['targetLang']);g=groups.pop(key);assert set(g)==expected[key];assert len(g)==r['count']
        a=b=c=d=0;diff=0
        for i,row in g.items():
            s,t=row['single'],row['batch']
            a+=s[0]['id']==i;b+=t[0]['id']==i;c+=s[0]['id']==t[0]['id'];d+=[x['id'] for x in s]==[x['id'] for x in t]
            for x in s:
                for y in t:
                    if x['id']==y['id']:diff=max(diff,abs(x['score']-y['score']))
        assert (a,b,c,d)==tuple(r[k] for k in ('singleCorrect','batchCorrect','top1Agree','top5Agree'))
        assert math.isclose(diff,r['maxCommonScoreDiff'])
        for k in totals:totals[k]+=r[k]
        print(mode,key,'correct single/batch',a,b,'top1 agree',c,'top5 agree',d,'ms',r['singleMs'],r['batchMs'])
    assert not groups and totals['count']==398
    print(mode,'total',totals)
