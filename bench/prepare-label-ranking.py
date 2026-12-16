"""Deterministic held-out samples excluding all earlier measured indices."""
import csv,hashlib,json,pathlib,collections
root=pathlib.Path('bench')
cache=pathlib.Path('.integration-cache')
cfgs=[
 ('news','agnews.csv',',','521465c2428ed7f02f8d6db6ffdd4b5447c1c701962353eb2c40d548c3c85699',['agnews-manifest.json','agnews-holdout-manifest.json'],['world','sports','business','science and technology'],['International news, global politics, diplomacy, wars and world affairs.','Sports news, teams, athletes, games, matches and competitions.','Business news, markets, companies, finance and the economy.','Science and technology news, scientific discoveries, computers, software, research and engineering.'],'This news article is about {}.'),
 ('sentiment','sst2.tsv','\t','831169c7e2e429d6026e1bdbb542f33b636e3e596caad9602ebc953c205928b7',['sst2-manifest.json'],['negative','positive'],['A negative review, criticism, disappointment or dislike of the film.','A positive review, praise, enjoyment or approval of the film.'],'The sentiment expressed in this review is {}.')
]
for name,file,delim,sha,previous,labels,descriptions,template in cfgs:
 p=cache/file;assert hashlib.sha256(p.read_bytes()).hexdigest()==sha
 raw=list(csv.reader(p.open(encoding='utf-8',newline=''),delimiter=delim))
 old=[json.loads((root/f).read_text()) for f in previous]
 exclude={c['index'] for m in old for c in m['cases']}
 rows=[(labels[int(r[0])-1],r[1]+'\n'+r[2]) if name=='news' else (labels[int(r[1])],r[0]) for r in raw]
 indices=sorted(i for label in labels for i in sorted((i for i,(y,_) in enumerate(rows) if y==label and i not in exclude),key=lambda i:hashlib.sha256(f'local-ai-semantic-label-v1:{name}:{i}'.encode()).digest())[:100//len(labels)])
 cases=[dict(index=i,expected=rows[i][0],text=rows[i][1]) for i in indices]
 assert len(indices)==100 and not set(indices)&exclude
 manifest=dict(source=old[0]['source'],sha256=sha,rows=len(raw),selection='Balanced 100, lowest SHA256(local-ai-semantic-label-v1:<domain>:<index>), excludes all previous benchmark indices',labels=[dict(label=l,description=d) for l,d in zip(labels,descriptions)],template=template,cases=[dict(index=c['index'],expected=c['expected'],sha256=hashlib.sha256(c['text'].encode()).hexdigest()) for c in cases])
 dest=root/f'label-ranking-{name}-manifest.json'
 if dest.exists():assert json.loads(dest.read_text())==manifest
 else:dest.write_text(json.dumps(manifest,indent=2)+'\n')
 (cache/f'label-ranking-{name}-input.json').write_text(json.dumps(cases)+'\n')
 print(name,len(cases),'excluded',len(exclude),collections.Counter(c['expected'] for c in cases))
