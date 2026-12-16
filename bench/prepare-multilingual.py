"""Freeze bilingual OPUS-100 first-page diagnostic before inference."""
import json,hashlib,unicodedata
from pathlib import Path
root=Path(__file__).resolve().parent
cache=root.parent/'.integration-cache'
def digest(b):return hashlib.sha256(b).hexdigest()
def norm(s):return ' '.join(unicodedata.normalize('NFKC',s).casefold().split())
manifest={}
for config in ('en-fr','ar-en'):
    raw=(cache/f'opus-{config}.json').read_bytes()
    data=json.loads(raw)
    assert len(data['rows'])==100 and data['num_rows_total']==2000
    seen={lang:set() for lang in config.split('-')}
    rows=[]
    excluded=[]
    for i,r in enumerate(data['rows']):
        assert r['row_idx']==i and not r['truncated_cells']
        tr=r['row']['translation']
        if any(not norm(tr[l]) or len(tr[l])>400 or norm(tr[l]) in seen[l] for l in seen):
            excluded.append(i);continue
        for l in seen: seen[l].add(norm(tr[l]))
        rows.append({'id':i,'sha256':{l:digest(tr[l].encode()) for l in seen}})
    manifest[config]={'rawSha256':digest(raw),'rows':rows,'excluded':excluded,'totalSourceRows':data['num_rows_total']}
out=root/'multilingual-manifest.json'
value=json.dumps(manifest,indent=2)+'\n'
if out.exists():assert out.read_text()==value,'Dataset bytes/selection drift'
else:out.write_text(value)
print({k:(len(v['rows']),v['excluded'],v['rawSha256']) for k,v in manifest.items()})
