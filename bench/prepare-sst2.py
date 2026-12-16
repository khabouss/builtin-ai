"""Frozen balanced sample from a public sentiment test TSV mirror."""
import csv, hashlib, json, pathlib, sys, collections
p=pathlib.Path(sys.argv[1])
sha=hashlib.sha256(p.read_bytes()).hexdigest()
assert sha=='831169c7e2e429d6026e1bdbb542f33b636e3e596caad9602ebc953c205928b7'
rows=list(csv.reader(p.open(encoding='utf-8',newline=''),delimiter='\t'))
assert len(rows)==1821 and collections.Counter(r[1] for r in rows)=={'0':912,'1':909}
labels=['negative','positive']
indices=sorted(i for label in '01' for i in sorted((i for i,r in enumerate(rows) if r[1]==label),key=lambda i:hashlib.sha256(f'local-ai-sst2-v1:{i}'.encode()).digest())[:50])
cases=[{'index':i,'expected':labels[int(rows[i][1])],'text':rows[i][0]} for i in indices]
manifest={'source':'https://raw.githubusercontent.com/clairett/pytorch-sentiment-classification/master/data/SST2/test.tsv','sha256':sha,'rows':len(rows),'labels':labels,'selection':'50 per class, lowest SHA256(local-ai-sst2-v1:<index>), sorted by index','cases':[{'index':r['index'],'expected':r['expected'],'sha256':hashlib.sha256(r['text'].encode()).hexdigest()} for r in cases]}
dest=pathlib.Path('bench/sst2-manifest.json')
if dest.exists():assert json.loads(dest.read_text())==manifest
else:dest.write_text(json.dumps(manifest,indent=2)+'\n')
pathlib.Path('.integration-cache/sst2-input.json').write_text(json.dumps(cases)+'\n')
print('frozen',len(cases))
