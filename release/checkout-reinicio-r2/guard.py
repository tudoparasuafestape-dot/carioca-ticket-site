"""Publish only the card-restart checkout patch over the proven Pages artifact (#385)."""
import copy, hashlib, io, json, os, re, subprocess, sys, tarfile, tempfile, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path, PurePosixPath

REPO='tudoparasuafestape-dot/carioca-ticket-site'
BASE='aa321ef49f62aedac4bc651eb5b1cb9a893cfb2a'
BEFORE={'checkout/index.html':'08fa2785d64d07a42a61cf69e9caf3640cf312cee9eb45f164f2b5b8221d8852'}
UNCHANGED={'compartilhar/EVT-17012027-BSW-FOLIA-BAF8C779/r2/index.html': '0dfae66096478152b509ecf3226a7b7f9cb0f60d8970c669a5a48f463e4aec9c', 'assets/ct-social-09be3bc23fc168f1492d.jpg': '09be3bc23fc168f1492dcced5c610f9a4896ca398b10b064383a5cae8ef11b87', 'compartilhar/EVT-14022027-BLOCO-MALOKAS-ANO-5-6C9170AC/r2/index.html': '81fe6e814b753a4a27a320444513e169776d2908efe441a1fa93785b41143bc8', 'assets/ct-social-26d5ab7a2e92d75b5e0a.jpg': '26d5ab7a2e92d75b5e0ac8742c4bf58b12fef7475d69baa24e0993c6ca4ce195', 'assets/ct-checkout-catalog-clock-overlap-r1.js':'7c09900bef5a740ae8d4f9e55ee651bc8c10fb0a3a64a94b87fe7dffd64ae297', 'assets/public-share-index.js': '31cc031691472735c1bcd9da90a25fae7ecf28fd3a3df8a8e4c5b018c4c969c3', 'assets/public-event-catalog.js': 'b645b962bdfacf3486866cd5f775630047c8728a292db467070be1e8f41453af', 'assets/public-share.js': '42700dba310b95696e6aa0951a2dd774a337dcad8c14d4a56e2ae4ce70f19e31', 'evento-v2/index.html': '16c7b7aac50c5d295c5d614862344ed1deb26ff742088b02f015083930d4d357', 'sw.js': 'c391e6be72803e635a2c8fb5f7ba354e35199cf5a6bcbf84a2235c95bd8341e8', 'checkout-v2/index.html': '18f918f06fc2a794be0e2f548f8932acd05f3c38c19e977534b0068b593d674e', 'index.html': '63ff21738dcba25a677a90beb9fdbf359b47c8f83461f12d6cf78f8f4f47f031', 'evento/index.html': 'd5410c89f3b82a5c4067f05aa532bf2bc471eac9431e329fb9a6919a0c6d9076'}
PATCH='release/checkout-reinicio-r2/checkout.patch'
PATCH_SHA='7324a74b7cf89f402d497bc3ac6197c19de65770dbf12d77b9c9f2b883477123'
MAIN_SHA='6e815cb85159b982f43e58483509ccf8bdd612ab4953fe58c64a9a1c660cf42e'
CHANGES={PATCH,'release/checkout-reinicio-r2/guard.py','.github/workflows/ct-publicar-reinicio-checkout-r2.yml','.github/workflows/ct-rollback-reinicio-checkout-r2.yml'}
TOOLING={'checkout/index.html','tests/checkout-era-beauty.dom.js'}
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
    data=json.loads(api('/actions/artifacts?name=github-pages&per_page=100'))
    cands=[a for a in data.get('artifacts',[]) if not a.get('expired') and a.get('name')=='github-pages' and (a.get('workflow_run') or {}).get('head_sha')==BASE and (a.get('workflow_run') or {}).get('head_branch')=='main']
    require(cands,'baseline artifact not found')
    a=max(cands,key=lambda x:x['id'])
    try:return api('/actions/artifacts/'+str(a['id'])+'/zip',78000000)
    except urllib.error.HTTPError as e:
        u=urllib.parse.urlsplit(e.headers.get('Location',''))
        require(e.code==302 and u.scheme=='https' and u.hostname and u.port is None and not u.username and not u.password and not u.fragment and (u.hostname.endswith('.blob.core.windows.net') or u.hostname.endswith('.githubusercontent.com')),'unexpected artifact host')
        return get(u.geturl(),limit=70000000)
def identity():
    ref=os.environ.get('GITHUB_SHA','')
    require(re.fullmatch('[0-9a-f]{40}',ref) and os.environ.get('GITHUB_REPOSITORY')==REPO and os.environ.get('GITHUB_REF')=='refs/heads/main' and os.environ.get('GITHUB_RUN_ATTEMPT')=='1' and os.environ.get('GITHUB_EVENT_NAME') in ('workflow_dispatch','push') and os.environ.get('CT_MAIN_REVISADO')==ref,'workflow identity')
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
    for p,h in ({**UNCHANGED} if mode=='post' else {**BEFORE, **UNCHANGED}).items():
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
    if mode=='post':
        data=get('https://cariocaticket.com.br/checkout/?ct-master-cache-verify='+str(__import__('time').time_ns()),args)
        require(b"['PIX','CREDIT_CARD']" in data and b'Continuar para pagamento com cart' in data,'published checkout markers')
        require(sha(data)!=BEFORE['checkout/index.html'],'checkout unchanged after deploy')
    if mode!='post':
        latest=json.loads(api('/deployments?environment=github-pages&per_page=3'))
        ref=os.environ['GITHUB_SHA']
        while latest and latest[0].get('sha')!=BASE:
            d=latest.pop(0)
            info=json.loads(api('/deployments/'+str(int(d['id']))+'/statuses?per_page=1'))
            require(d.get('sha')==ref and d.get('ref')=='main','concurrent Pages deployment')
            require(not info or info[0].get('state') in {'pending','queued','in_progress'},'unexpected deployment state')
        require(latest and latest[0].get('sha')==BASE and latest[0].get('ref')=='main','Pages baseline changed')
        st=json.loads(api('/deployments/'+str(int(latest[0]['id']))+'/statuses?per_page=1'))
        require(st and st[0].get('state')=='success','baseline deployment is not successful')
def members(t):
    out={}
    for m in t:
        p=m.name.removeprefix('./')
        if p in ('','.'):continue
        require(not PurePosixPath(p).is_absolute() and '..' not in PurePosixPath(p).parts and p not in out and (m.isfile() or m.isdir()),'unsafe tar entry')
        out[p]=sha(t.extractfile(m).read()) if m.isfile() else 'directory'
    return out
def assemble(blob,root):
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
        new_checkout=f.read_bytes()
    require(b"['PIX','CREDIT_CARD']" in new_checkout,'patched markers')
    out=io.BytesIO()
    with tarfile.open(fileobj=io.BytesIO(source)) as src, tarfile.open(fileobj=out,mode='w') as dst:
        for m in src:
            if m.name.removeprefix('./')=='checkout/index.html':
                require(m.isfile(),'replacement is not regular')
                entry=copy.copy(m); entry.size=len(new_checkout)
                dst.addfile(entry,io.BytesIO(new_checkout))
            else:dst.addfile(m,src.extractfile(m) if m.isfile() else None)
    data=out.getvalue()
    with tarfile.open(fileobj=io.BytesIO(data)) as t: after=members(t)
    require(set(after)==set(before) and {p for p in after if before.get(p)!=after[p]}=={'checkout/index.html'},'unexpected output scope')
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
    print('OK: somente checkout/index.html (reinício cartão); demais superfícies preservadas.')
if __name__=='__main__':main()

