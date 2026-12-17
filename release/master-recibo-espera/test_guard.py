import unittest,tempfile,zipfile,tarfile,pathlib,io,guard
class Exact(unittest.TestCase):
 def test_two_master_files_only(self):
  paths=set(guard.AFTER)
  self.assertEqual(paths,{'conferencia/preflight/index.html','conferencia/preflight/master-preview.js'})
  good={p:('new '+p).encode() for p in paths}; original={p:('old '+p).encode() for p in paths}; original['index.html']=b'Home'
  for key in ['BEFORE','AFTER','UNCHANGED','ZIP']: self.addCleanup(setattr,guard,key,getattr(guard,key))
  guard.BEFORE={k:guard.sha(v) for k,v in original.items() if k in paths}
  guard.AFTER={k:guard.sha(v) for k,v in good.items()}
  guard.UNCHANGED={'index.html':guard.sha(b'Home')}
  buf=io.BytesIO()
  with tarfile.open(fileobj=buf,mode='w') as tar:
   for k,v in original.items():
    row=tarfile.TarInfo(k);row.size=len(v);tar.addfile(row,io.BytesIO(v))
  out=io.BytesIO()
  with zipfile.ZipFile(out,'w') as z:z.writestr('artifact.tar',buf.getvalue())
  artifact=out.getvalue();guard.ZIP=guard.sha(artifact)
  with tempfile.TemporaryDirectory() as base:
   r=pathlib.Path(base)
   for k,v in good.items():
    (r/k).parent.mkdir(parents=True,exist_ok=True);(r/k).write_bytes(v)
   product=guard.assemble(artifact,r)
   with tarfile.open(fileobj=io.BytesIO(product)) as t:
    self.assertEqual(t.extractfile('index.html').read(),b'Home')
    for k,v in good.items():self.assertEqual(t.extractfile(k).read(),v)
   (r/next(iter(paths))).write_bytes(b'unreviewed')
   with self.assertRaisesRegex(SystemExit,'candidate bytes'):guard.assemble(artifact,r)
