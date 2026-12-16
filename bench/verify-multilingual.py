"""Audit raw ranking permutations, complete paired coverage, and summary metrics."""
import math,json
from pathlib import Path
p=Path(__file__).resolve().parent
manifest=json.loads((p/'multilingual-manifest.json').read_text())
expected={}
for config,v in manifest.items():
    assert sorted([r['id'] for r in v['rows']]+v['excluded'])==list(range(100))
    ids={str(r['id']) for r in v['rows']}
    langs=config.split('-')
    for l in langs:expected[(config,l,langs[1-langs.index(l)])]=ids
for mode in ('compact','multilingual'):
    rows=[json.loads(l) for l in (p/f'multilingual-{mode}.jsonl').read_text().splitlines()]
    summary=json.loads((p/f'multilingual-{mode}.json').read_text())
    groups={key:{} for key in expected}
    for r in rows:
        key=(r['config'],r['queryLang'],r['targetLang'])
        assert r['id'] in expected[key] and r['id'] not in groups[key]
        assert len(r['ranking'])==len(expected[key]) and set(r['ranking'])==expected[key]
        assert math.isfinite(r['ms']) and r['ms']>=0
        groups[key][r['id']]=r
    correct=total=0
    for report in summary['runs']:
        key=(report['config'],report['queryLang'],report['targetLang'])
        group=groups.pop(key)
        assert set(group)==expected[key]
        ranks=[r['ranking'].index(i)+1 for i,r in group.items()]
        n=len(ranks); top1=sum(r==1 for r in ranks); top5=sum(r<=5 for r in ranks)
        assert (n,top1,top5)==(report['count'],report['recall1'],report['recall5'])
        assert math.isclose(sum(1/r for r in ranks)/n,report['mrr'])
        assert math.isclose(sum(r['ms'] for r in group.values())/n,report['meanQueryMs'])
        correct+=top1;total+=n
        print(mode,key,top1,n,'recall5',top5,'MRR',report['mrr'])
    assert not groups and len(rows)==total==398
    print(mode,'micro recall@1',correct,total,correct/total)
