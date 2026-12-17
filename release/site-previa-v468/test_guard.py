import io,json,gzip,base64,runpy,tarfile,tempfile,unittest,zipfile,hashlib
from pathlib import Path
g=runpy.run_path(str(Path(__file__).with_name('guard.py')))
sha=lambda b:hashlib.sha256(b).hexdigest()
ROOT=Path.cwd()
class GuardTests(unittest.TestCase):
 def test_manifest_and_templates(self):
  import os
  local=os.environ.get('CT_PREVIEW_TEST_KIT')
  d=Path(local) if local else ROOT/'conferencia/preflight'
  manifest=json.loads((d/'renderers.json').read_text())
  self.assertEqual(set(manifest),{'home','evento','evento-v2','checkout','checkout-v2'})
  for name,e in manifest.items():
   file=e['file'];self.assertEqual(file,name+'.gz.b64')
   self.assertEqual(sha((d/file).read_bytes()),g['AFTER']['conferencia/preflight/'+file])
   html=gzip.decompress(base64.b64decode((d/file).read_bytes(),validate=True)).decode()
   self.assertEqual(sha(html.encode()),e['sha'])
   self.assertEqual(html.count('/*__CT_PREVIA_INPUT__*/null'),1)
   self.assertIn("connect-src 'none'; form-action 'none'; frame-src 'none'",html)
  self.assertEqual(sha((d/'renderers.json').read_bytes()),g['AFTER']['conferencia/preflight/renderers.json'])
 def test_copy_only_expected_files_and_refuse_wrong_bytes(self):
  target='conferencia/preflight/home.gz.b64'; other='checkout/index.html'
  source=io.BytesIO()
  with tarfile.open(fileobj=source,mode='w') as tf:
   for k,v in {target:b'before',other:b'untouched'}.items():
    entry=tarfile.TarInfo(k);entry.size=len(v);tf.addfile(entry,io.BytesIO(v))
  package=io.BytesIO()
  with zipfile.ZipFile(package,'w') as z:z.writestr('artifact.tar',source.getvalue())
  blob=package.getvalue(); fn=g['assemble']; ctx=fn.__globals__
  prior={k:ctx[k] for k in ('BEFORE','AFTER','UNCHANGED','ZIP')}
  try:
   ctx.update(BEFORE={target:sha(b'before')},AFTER={target:sha(b'next')},UNCHANGED={other:sha(b'untouched')},ZIP=sha(blob))
   with tempfile.TemporaryDirectory() as td:
    root=Path(td);f=root/target;f.parent.mkdir(parents=True);f.write_bytes(b'next')
    patched=fn(blob,root)
    with tarfile.open(fileobj=io.BytesIO(patched)) as tf:
     self.assertEqual(tf.extractfile(target).read(),b'next')
     self.assertEqual(tf.extractfile(other).read(),b'untouched')
    f.write_bytes(b'wrong')
    with self.assertRaises(SystemExit):fn(blob,root)
    with self.assertRaises(SystemExit):fn(blob+b'wrong',root)
  finally:ctx.update(prior)
if __name__=='__main__':unittest.main()
