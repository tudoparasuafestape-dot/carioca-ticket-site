"""Publish only the approved original checkout bytes over the proven Pages artifact."""
import copy, hashlib, io, json, os, re, subprocess, sys, tarfile, tempfile, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path, PurePosixPath

REPO='tudoparasuafestape-dot/carioca-ticket-site'
BASE='df6991cbabb65a5eba8138e37ac51a6a701a450c'
RUN=50651653924
ART=17376968986
ZIP='8d87971385a4240f6919c1d416683dc57b17e2b33ddc10f72e5518939740b314'
BASE_PUBLISH_JOB=156300431785
BEFORE={'checkout/index.html':'7f2a8a94a53c4de48a6f99ecf5a5bf17ec27d3d5ad02be65b5cb3a5ccbaf05ec'}
AFTER={'checkout/index.html':'08fa2785d64d07a42a61cf69e9caf3640cf312cee9eb45f164f2b5b8221d8852'}
UNCHANGED={'assets/ct-checkout-catalog-clock-overlap-r1.js':'7c09900bef5a740ae8d4f9e55ee651bc8c10fb0a3a64a94b87fe7dffd64ae297', 'assets/public-share-index.js': '31cc031691472735c1bcd9da90a25fae7ecf28fd3a3df8a8e4c5b018c4c969c3', 'assets/public-event-catalog.js': 'b645b962bdfacf3486866cd5f775630047c8728a292db467070be1e8f41453af', 'assets/public-share.js': '42700dba310b95696e6aa0951a2dd774a337dcad8c14d4a56e2ae4ce70f19e31', 'evento-v2/index.html': '16c7b7aac50c5d295c5d614862344ed1deb26ff742088b02f015083930d4d357', 'sw.js': 'c391e6be72803e635a2c8fb5f7ba354e35199cf5a6bcbf84a2235c95bd8341e8', 'checkout-v2/index.html': '18f918f06fc2a794be0e2f548f8932acd05f3c38c19e977534b0068b593d674e', 'index.html': '63ff21738dcba25a677a90beb9fdbf359b47c8f83461f12d6cf78f8f4f47f031', 'evento/index.html': 'd5410c89f3b82a5c4067f05aa532bf2bc471eac9431e329fb9a6919a0c6d9076'}
PATCH='release/checkout-reinicio-r1/checkout.patch'
PATCH_SHA='6c6420ea11bfcf86aa3edf6682ba29dc70eb3a33cb50c1bc5a61d6b9e0051ac5'
CHANGES={PATCH,'release/checkout-reinicio-r1/guard.py','.github/workflows/ct-publicar-reinicio-checkout-r1.yml'}
TOOLING={'checkout/index.html', 'tests/advance-sales-closure.browser.cjs', 'tests/checkout-era-beauty.browser.js', 'tests/checkout-era-beauty.dom.js', 'tests/checkout-home-navigation.browser.cjs', 'tests/checkout-language.dom.cjs', 'tests/temporal-integrated-pages.test.cjs', 'tests/temporal-pr222-coexistence.test.cjs'}
MAIN_SHA='9ee5bff5dae44b2be9c675614837ca8ea1172c03e3b89302ba027b0a09c614d0'
sha=lambda b:hashlib.sha256(b).hexdigest()
def require(ok,msg):
    if not ok: raise SystemExit(msg)
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
def get(url,headers=None,limit=4000000):
    req=urllib.request.Request(url,headers=headers or {},method='GET')
    with urllib.request.build_opener(NoRedirect).open(req,timeout=35) as r:
        if urllib.parse.urlsplit(url).path == '/assets/event-covers/sha256-67242631695f60852a34d249e6198ab3b98b5790a39789c40b02f0fb5cdffee5.png':
            require(r.headers.get_content_type()=='image/png','wrong media type')
        b=r.read(limit+1)
        require(r.status==200 and len(b)<=limit,'HTTP/size check')
        return b
def api(p,limit=4000000):
    return get('https://api.github.com/repos/'+REPO+p,{'Authorization':'Bearer '+os.environ['GH_TOKEN'],'Accept':'application/vnd.github+json'},limit)
def artifact():
    a=json.loads(api('/actions/artifacts/'+str(ART)))
    w=a.get('workflow_run') or {}
    require(a.get('expired') is False and a.get('id')==ART and a.get('name')=='github-pages' and w.get('id')==RUN and w.get('head_sha')==BASE and w.get('head_branch')=='main','artifact provenance')
    try:return api('/actions/artifacts/'+str(ART)+'/zip',78000000)
    except urllib.error.HTTPError as e:
        u=urllib.parse.urlsplit(e.headers.get('Location',''))
        require(e.code==302 and u.scheme=='https' and u.hostname and u.port is None and not u.username and not u.password and not u.fragment and (u.hostname.endswith('.blob.core.windows.net') or u.hostname.endswith('.githubusercontent.com')),'unexpected artifact host')
        return get(u.geturl(),limit=70000000)
def identity():
    ref=os.environ.get('GITHUB_SHA','')
    require(re.fullmatch('[0-9a-f]{40}',ref) and os.environ.get('GITHUB_REPOSITORY')==REPO and os.environ.get('GITHUB_REF')=='refs/heads/main' and os.environ.get('GITHUB_RUN_ATTEMPT')=='1' and os.environ.get('GITHUB_EVENT_NAME')=='workflow_dispatch' and os.environ.get('CT_MAIN_REVISADO')==ref,'workflow identity')
    require(subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()==ref,'checkout mismatch')
    actual=set(subprocess.check_output(['git','diff','--name-only',BASE,ref],text=True).splitlines())
    require(actual==TOOLING|CHANGES,'unexpected merge files')
    require(subprocess.check_output(['git','merge-base',BASE,ref],text=True).strip()==BASE,'review baseline moved')
    require(sha(subprocess.check_output(['git','show',ref+':'+PATCH]))==PATCH_SHA,'patch hash')
    require(sha(subprocess.check_output(['git','show',ref+':checkout/index.html']))==MAIN_SHA,'reviewed checkout source')
    require(json.loads(api('/git/ref/heads/main'))['object']['sha']==ref,'main moved')
    cfg=json.loads(api('/pages'))
    require(cfg.get('build_type')=='workflow' and cfg.get('cname')=='cariocaticket.com.br','Pages identity')
def live(mode):
    import time
    args={'Cache-Control':'no-cache','Accept-Encoding':'identity'}
    for p,h in ({**(AFTER if mode=='post' else BEFORE), **UNCHANGED}).items():
        path=p.removesuffix('index.html') if p.endswith('index.html') else p
        for attempt, delay in enumerate((0, 2, 5), 1):
            if delay: time.sleep(delay)
            try:
                data=get('https://cariocaticket.com.br/'+path+'?ct-master-cache-verify='+str(time.time_ns()),args)
                break
            except urllib.error.HTTPError as exc:
                print(f'Probe /{path}: HTTP {exc.code}, tentativa {attempt}/3', flush=True)
                if exc.code not in (502, 503, 504) or attempt==3: raise
            except (TimeoutError, urllib.error.URLError):
                print(f'Probe /{path}: transporte indisponível, tentativa {attempt}/3', flush=True)
                if attempt==3: raise
        require(sha(data)==h,'public bytes: '+path)
    if mode!='post':
        latest=json.loads(api('/deployments?environment=github-pages&per_page=3'))
        ref=os.environ['GITHUB_SHA']
        while latest and latest[0].get('sha')!=BASE:
            d=latest.pop(0)
            info=json.loads(api('/deployments/'+str(int(d['id']))+'/statuses?per_page=1'))
            require(d.get('sha')==ref and d.get('ref')=='main','concurrent Pages deployment')
            require(not info or info[0].get('state') in {'pending','queued','in_progress'},'unexpected deployment state')
        require(latest and latest[0].get('id')==8708061678 and latest[0].get('sha')==BASE and latest[0].get('ref')=='main','Pages baseline changed')
        st=json.loads(api('/deployments/'+str(int(latest[0]['id']))+'/statuses?per_page=1'))
        require(st and st[0].get('state')=='success','baseline deployment is not successful')
        # The exact successful #383 production artifact is the immutable base.
        job=json.loads(api('/actions/jobs/'+str(BASE_PUBLISH_JOB)))
        require(job.get('id')==BASE_PUBLISH_JOB and job.get('run_id')==RUN and job.get('head_sha')==BASE and job.get('conclusion')=='success' and
            any('deploy-pages@' in x.get('name','') and x.get('conclusion')=='success' for x in job.get('steps',[])), 'prior artifact not proven published')
def members(t):
    out={}
    for m in t:
        p=m.name.removeprefix('./')
        if p in ('','.'):continue
        require(not PurePosixPath(p).is_absolute() and '..' not in PurePosixPath(p).parts and p not in out and (m.isfile() or m.isdir()),'unsafe tar entry')
        out[p]=sha(t.extractfile(m).read()) if m.isfile() else 'directory'
    return out
def assemble(blob,root):
    require(sha(blob)==ZIP,'ZIP digest')
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        require(z.namelist()==['artifact.tar'],'unexpected ZIP members')
        source=z.read('artifact.tar')
    with tarfile.open(fileobj=io.BytesIO(source)) as t:
        before=members(t)
    require(all(before.get(p)==digest for p,digest in {**BEFORE, **UNCHANGED}.items()),'artifact preimage')
    with tarfile.open(fileobj=io.BytesIO(source)) as t:
        entry=next(m for m in t if m.name.removeprefix('./')=='checkout/index.html')
        original=t.extractfile(entry).read()
    patch=(root/PATCH).read_bytes()
    require(sha(patch)==PATCH_SHA,'patch changed')
    with tempfile.TemporaryDirectory() as temp:
        f=Path(temp)/'checkout.html'
        f.write_bytes(original)
        subprocess.run(['patch','--batch','--forward','--fuzz=0',str(f)],input=patch,check=True,cwd=temp)
        new={'checkout/index.html':f.read_bytes()}
    extras=set(AFTER)-set(BEFORE)
    dirs={str(d) for f in extras for d in PurePosixPath(f).parents if str(d)!='.'}
    require(all(d not in before or before[d]=='directory' for d in dirs),'parent path conflicts')
    new_dirs=dirs-set(before)
    require(not extras.intersection(before),'candidate asset already exists')
    require(all(sha(new[p])==digest for p,digest in AFTER.items()),'candidate bytes')
    out=io.BytesIO()
    with tarfile.open(fileobj=io.BytesIO(source)) as src, tarfile.open(fileobj=out,mode='w') as dst:
        for m in src:
            if m.name.removeprefix('./') in BEFORE:
                replacement=new[m.name.removeprefix('./')]
                require(m.isfile(),'replacement is not regular')
                entry=copy.copy(m); entry.size=len(replacement)
                dst.addfile(entry,io.BytesIO(replacement))
            else:dst.addfile(m,src.extractfile(m) if m.isfile() else None)
        for parent in sorted(new_dirs,key=lambda p:(p.count('/'),p)):
            entry=tarfile.TarInfo('./'+parent);entry.type=tarfile.DIRTYPE;entry.mode=0o755
            dst.addfile(entry)
        for p in sorted(extras):
            obj=tarfile.TarInfo('./'+p);obj.size=len(new[p]);obj.mode=0o644
            dst.addfile(obj,io.BytesIO(new[p]))
    data=out.getvalue()
    with tarfile.open(fileobj=io.BytesIO(data)) as t: after=members(t)
    require(set(after)==set(before)|extras|new_dirs and {p for p in after if before.get(p)!=after[p]}==set(AFTER)|new_dirs,'unexpected output scope')
    return data
def main():
    phase=sys.argv[1]
    if phase=='offline':
        data=assemble(Path(sys.argv[2]).read_bytes(),Path.cwd())
        if len(sys.argv)==4:Path(sys.argv[3]).write_bytes(data)
    elif phase=='prepare':
        identity();live('before')
        Path(sys.argv[2]).write_bytes(assemble(artifact(),Path.cwd()))
        identity()
    elif phase=='recheck':
        identity();live('before');require(Path(sys.argv[2]).read_bytes()==assemble(artifact(),Path.cwd()),'artifact modified');identity()
    elif phase=='post':
        identity()
        import time
        for attempt in range(8):
            try:live('post');break
            except (SystemExit,urllib.error.URLError):
                if attempt==7:raise
                time.sleep(6)
    else:raise SystemExit('invalid phase')
    print('OK: somente o checkout original; demais superfícies preservadas.')
if __name__=='__main__':main()

