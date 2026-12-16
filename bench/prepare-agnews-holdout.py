"""Freeze an AG News holdout disjoint from v0.20 sample; no article text in release."""
import csv, hashlib, json, pathlib, sys, collections
p=pathlib.Path(sys.argv[1])
sha=hashlib.sha256(p.read_bytes()).hexdigest()
assert sha=='521465c2428ed7f02f8d6db6ffdd4b5447c1c701962353eb2c40d548c3c85699'
rows=list(csv.reader(p.open(encoding='utf-8',newline='')))
assert len(rows)==7600 and collections.Counter(r[0] for r in rows)=={'1':1900,'2':1900,'3':1900,'4':1900}
previous=json.loads(pathlib.Path('bench/agnews-manifest.json').read_text())
exclude={r['index'] for r in previous['cases']}
labels=previous['labels']
indices=sorted(i for label in '1234' for i in sorted((i for i,r in enumerate(rows) if r[0]==label and i not in exclude),key=lambda i:hashlib.sha256(f'local-ai-agnews-v2:{i}'.encode()).digest())[:25])
assert len(indices)==100 and not exclude.intersection(indices)
cases=[{'index':i,'expected':labels[int(rows[i][0])-1],'text':rows[i][1]+'\n'+rows[i][2]} for i in indices]
manifest={'source':previous['source'],'sha256':sha,'rows':7600,'labels':labels,'selection':'25 per class, lowest SHA256(local-ai-agnews-v2:<index>), excluding v0.20 indices, sorted by index','cases':[{'index':r['index'],'expected':r['expected'],'sha256':hashlib.sha256(r['text'].encode()).hexdigest()} for r in cases]}
dest=pathlib.Path('bench/agnews-holdout-manifest.json')
if dest.exists():assert json.loads(dest.read_text())==manifest
else:dest.write_text(json.dumps(manifest,indent=2)+'\n')
pathlib.Path('.integration-cache/agnews-holdout-input.json').write_text(json.dumps(cases)+'\n')
print('frozen',len(cases),'disjoint',len(exclude),'excluded')
