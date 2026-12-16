"""Freeze a disjoint AG News sample and entire pinned TREC-QC test split."""
import csv,json,hashlib,pathlib,collections
base=pathlib.Path('bench');cache=pathlib.Path('.integration-cache')
def write(name,source,sha,cases,labels,selection,total):
 m=dict(source=source,sha256=sha,rows=total,selection=selection,labels=labels,cases=[dict(index=c['index'],expected=c['expected'],sha256=hashlib.sha256(c['text'].encode()).hexdigest()) for c in cases])
 p=base/f'prepared-ranker-{name}-manifest.json'
 if p.exists():assert json.loads(p.read_text())==m
 else:p.write_text(json.dumps(m,indent=2)+'\n')
 (cache/f'prepared-ranker-{name}-input.json').write_text(json.dumps(cases)+'\n')
 print(name,len(cases),collections.Counter(x['expected'] for x in cases))
news=cache/'agnews.csv';sha=hashlib.sha256(news.read_bytes()).hexdigest()
assert sha=='521465c2428ed7f02f8d6db6ffdd4b5447c1c701962353eb2c40d548c3c85699'
prior=[json.loads((base/p).read_text()) for p in ['agnews-manifest.json','agnews-holdout-manifest.json','label-ranking-news-manifest.json']]
excluded={c['index'] for m in prior for c in m['cases']}
assert len(excluded)==240
labels=prior[-1]['labels'];ids=[x['label'] for x in labels]
rows=list(csv.reader(news.open(encoding='utf-8',newline='')))
indices=sorted(i for label in range(4) for i in sorted((i for i,r in enumerate(rows) if int(r[0])-1==label and i not in excluded),key=lambda i:hashlib.sha256(f'local-ai-prepared-label-v1:{i}'.encode()).digest())[:25])
assert len(indices)==100 and not set(indices)&excluded
write('news',prior[0]['source'],sha,[dict(index=i,expected=ids[int(rows[i][0])-1],text=rows[i][1]+'\n'+rows[i][2]) for i in indices],labels,'25 per class lowest SHA256(local-ai-prepared-label-v1:<index>), excluding 240 previously evaluated indices',len(rows))
p=cache/'trec-test.jsonl';sha=hashlib.sha256(p.read_bytes()).hexdigest()
assert sha=='fafc3f4576ccfb08a8d8e95a3a93041ebf61deaa8a020e26963617f171bdc6e6'
rows=[json.loads(x) for x in p.read_text().splitlines()]
labels=[
 {'label':'DESC','description':'A question asking for a definition, description, explanation, reason, or abstract concept.'},
 {'label':'ENTY','description':'A question asking for an entity, object, animal, plant, substance, product, event or other thing.'},
 {'label':'ABBR','description':'A question asking for an abbreviation, acronym or what initials stand for.'},
 {'label':'HUM','description':'A question asking for a person, individual, group of people, title or human identity.'},
 {'label':'NUM','description':'A question asking for a number, amount, date, duration, count, measurement, price or quantity.'},
 {'label':'LOC','description':'A question asking for a place, city, country, state, geographical location or geographic feature.'}
]
assert len(rows)==500 and collections.Counter(x['label_coarse_original'] for x in rows)=={'DESC':138,'NUM':113,'ENTY':94,'LOC':81,'HUM':65,'ABBR':9}
write('trec','https://huggingface.co/datasets/SetFit/TREC-QC/resolve/0a34640b3cac3affef6f0abdfb81e3d0ecffcf92/test.jsonl',sha,[dict(index=i,expected=x['label_coarse_original'],text=x['text']) for i,x in enumerate(rows)],labels,'Entire test split, original order; coarse labels',len(rows))
