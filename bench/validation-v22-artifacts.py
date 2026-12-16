import tarfile,pathlib,json,hashlib
root=pathlib.Path(__file__).resolve().parent.parent
for name in ('local-ai','local-ai-text','local-ai-tasks'):
 p=root/(name+'-0.22.0.tgz')
 with tarfile.open(p) as tar:
  pkg=json.load(tar.extractfile('package/package.json'))
  assert (pkg['name'],pkg['version'])==(name,'0.22.0')
  assert not any('node_modules' in x or x.endswith(('.gguf','.onnx','.safetensors')) for x in tar.getnames())
  for f in (root/'dist').glob('*'):
   assert tar.extractfile('package/dist/'+f.name).read()==f.read_bytes()
  print(name,p.stat().st_size,hashlib.sha256(p.read_bytes()).hexdigest(),'version and dist verified')
