"""Freeze 10 per class from public AG News test CSV by stable content-independent index hashing."""
import csv, hashlib, json, pathlib, sys, collections
source=pathlib.Path(sys.argv[1])
digest=hashlib.sha256(source.read_bytes()).hexdigest()
assert digest=='521465c2428ed7f02f8d6db6ffdd4b5447c1c701962353eb2c40d548c3c85699'
rows=list(csv.reader(source.open(encoding='utf-8',newline='')))
assert len(rows)==7600 and collections.Counter(r[0] for r in rows)=={'1':1900,'2':1900,'3':1900,'4':1900}
labels=['world','sports','business','science and technology']
indices=sorted(i for label in '1234' for i in sorted((i for i,r in enumerate(rows) if r[0]==label),key=lambda i:hashlib.sha256(f'local-ai-agnews-v1:{i}'.encode()).digest())[:10])
cases=[{'index':i,'expected':labels[int(rows[i][0])-1],'text':rows[i][1]+'\n'+rows[i][2]} for i in indices]
manifest={'source':'https://raw.githubusercontent.com/mhjabreel/CharCnn_Keras/master/data/ag_news_csv/test.csv','sha256':digest,'rows':7600,'labels':labels,'selection':'10 per class, lowest SHA256(local-ai-agnews-v1:<index>), sorted by index','cases':[{'index':r['index'],'expected':r['expected'],'sha256':hashlib.sha256(r['text'].encode()).hexdigest()} for r in cases]}
p=pathlib.Path('bench/agnews-manifest.json')
if p.exists():assert json.loads(p.read_text())==manifest
else:p.write_text(json.dumps(manifest,indent=2)+'\n')
pathlib.Path('.integration-cache').mkdir(exist_ok=True)
pathlib.Path('.integration-cache/agnews-input.json').write_text(json.dumps(cases)+'\n')
print('Verified frozen sample',len(cases),indices)
