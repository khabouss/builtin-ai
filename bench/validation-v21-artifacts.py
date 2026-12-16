import tarfile, pathlib, json, hashlib
root=pathlib.Path(__file__).resolve().parent.parent
for name in ('local-ai','local-ai-text','local-ai-tasks'):
 path=root/(name+'-0.21.0.tgz')
 with tarfile.open(path) as tar:
  members=tar.getnames()
  pkg=json.load(tar.extractfile('package/package.json'))
  assert pkg['name']==name and pkg['version']=='0.21.0'
  assert not any('node_modules' in x or x.endswith(('.gguf','.onnx','.safetensors')) for x in members)
  for f in (root/'dist').glob('*'):
   assert tar.extractfile('package/dist/'+f.name).read()==f.read_bytes()
  print(name,path.stat().st_size,'bytes; SHA256',hashlib.sha256(path.read_bytes()).hexdigest(),'version and dist verified')
