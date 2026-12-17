import unittest, tempfile, zipfile, tarfile, pathlib, io, guard
class Exact(unittest.TestCase):
    def setup_payload(self, extra=None):
        master=next(iter(guard.AFTER))
        self.before=guard.BEFORE.copy();self.after=guard.AFTER.copy();self.unchanged=guard.UNCHANGED.copy();self.digest=guard.ZIP
        self.addCleanup(setattr,guard,'BEFORE',self.before);self.addCleanup(setattr,guard,'AFTER',self.after)
        self.addCleanup(setattr,guard,'UNCHANGED',self.unchanged);self.addCleanup(setattr,guard,'ZIP',self.digest)
        self.assertEqual(set(self.after),{'conferencia/preflight/master-preview.js'})
        guard.BEFORE={master:guard.sha(b'before')}
        guard.AFTER={master:guard.sha(b'after')}
        companions={'checkout/index.html':b'checkout original','index.html':b'home original','conferencia/preflight/renderers.json':b'preview kit original'}
        guard.UNCHANGED={k:guard.sha(v) for k,v in companions.items()}
        x=io.BytesIO()
        with tarfile.open(fileobj=x,mode='w') as a:
            for p,v in {master:b'before',**companions,**(extra or {})}.items():
                i=tarfile.TarInfo(p);i.size=len(v);a.addfile(i,io.BytesIO(v))
        z=io.BytesIO()
        with zipfile.ZipFile(z,'w') as o:o.writestr('artifact.tar',x.getvalue())
        value=z.getvalue();guard.ZIP=guard.sha(value)
        return master,companions,value
    def test_only_master_replaced(self):
        p,c,z=self.setup_payload()
        with tempfile.TemporaryDirectory() as tmp:
            r=pathlib.Path(tmp);(r/p).parent.mkdir(parents=True);(r/p).write_bytes(b'after')
            a=guard.assemble(z,r)
            with tarfile.open(fileobj=io.BytesIO(a)) as tar:
                self.assertEqual(tar.extractfile(p).read(),b'after')
                for k,v in c.items():self.assertEqual(tar.extractfile(k).read(),v)
            (r/p).write_bytes(b'unreviewed')
            with self.assertRaisesRegex(SystemExit,'candidate bytes'):guard.assemble(z,r)
    def test_traversal_refused(self):
        _,_,z=self.setup_payload({'../outside':b'x'})
        with self.assertRaisesRegex(SystemExit,'unsafe tar entry'):guard.assemble(z,pathlib.Path('.'))
