"""Deploy only the sealed TPSF fechamento delta over active Pages."""
import copy, hashlib, io, json, os, re, subprocess, sys, tarfile, tempfile, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path, PurePosixPath

REPO='tudoparasuafestape-dot/carioca-ticket-site'
BASE='a27bea95a889e271222c2fdfc95bd4f76eb6a1e7'
RUN=49769433998
ART=16982844436
ZIP='a1d283b094b9868c1fff1e6e57313904ecf82f9701bd23e0f8bd50c4bfa481cb'
TAR='00d1259a0eb996ccf9b453ded6d2318b1f12915fa833d0cb07029d0b6fd989a9'
CHECKOUT='checkout/index.html'
EVENT='evento/index.html'
AFTER={'index.html': 'ef14fdf1a1e7dcfe8bc81d77ab0a9de2ecfa8f97b58b7a7043808cdae83cac25', 'assets/public-event-catalog.js': 'd1e62b67e29d0b8563ac7917356f213ea343a23e8a43524c96c5a99b9ac46600', 'evento/index.html': 'c6a398d768230e46827d75b4e5215b16945c7c379e517ce61674976e3db1e292', 'checkout/index.html': 'e75b2ee47ce00c65c69aab40b9e294718cd915f17a09fc5930be4cff70c0762f', 'evento-v2/index.html': '04c232b70170e5db0f50f5af8519e556420611343f9d5bae12381b4e3bded1c9', 'checkout-v2/index.html': 'd40f578b684003459c890858ff7be4378d1a7f0a0a5fe563312d9780b1a7edfc', 'eventos-v2/index.html': '118c0baab077622f76778456fc0a9faaff509f6fe6d472eb0f1cf7b4251b712d', 'assets/ct-producer-cover-attach-v1.js': '833590d57eb4dd43171d473ef36275cbf0a3a57c053444127cce10c527cf2a1e', 'assets/ct-event-cover-4x5-v1.css': '425e075c15ddf44e520d01d3b076483d9d3dfb0b77219dc03dd6ba09af2a23e5', 'assets/ct-event-cover-focus-v1.js': 'ca3b7693088ae261b6df23390e58838c61a371eea5fe4072d4b483b291d47aeb', 'assets/ct-producer-cover-focus-v1.js': '35e83a5819696465d46a01c151d53beff503ef099ccb3856b19b7378f35fb14a'}
BEFORE={'index.html': 'b0ec738dfd69528197db8fc7e367e56a76c7ade7b5a644b10e5c7edc60907283', 'assets/public-event-catalog.js': 'f5e36f33a6b4e8e5cef14098db25a34835f13837a15e27697c0703c0b49efe59', 'evento/index.html': '90b70f9b91670b54b811ce2d22a63cb8ce6f5fa842b863dac916a14012a49cff', 'checkout/index.html': '299c1cb71592695045e937dd927d411ea23a20500494fe1a429b00e4679035b4', 'evento-v2/index.html': '013f09de1ded5f58e09af1048d59f8afc90970baea7524b74da3e781085aa537', 'checkout-v2/index.html': 'a537557d685e841929f69787c514967c7b1e39d460d35813c7bb39fee9e7fa02', 'eventos-v2/index.html': '5fee9d6539365abc385ca91be62d457e8b7f7764314e1c5f1f96b2a4f2ed482f', 'assets/ct-producer-cover-attach-v1.js': 'c5fda36aa279b55f48f9b5ee89882f6dfe2614b57c091515b5fe1587d5007bd2'}
CHANGES={'tests/e2e/public-event-catalog.spec.js', 'release/capa-4x5/overlay/evento/index.html', 'tests/checkout-home-navigation.browser.cjs', 'release/capa-4x5/overlay/assets/ct-producer-cover-attach-v1.js', 'tests/ct-capa-4x5.cjs', 'evento-v2/index.html', 'index.html', 'release/capa-4x5/guard.py', 'tests/checkout-language.browser.cjs', 'release/capa-4x5/overlay/checkout/index.html', 'checkout-v2/index.html', 'assets/ct-producer-cover-focus-v1.js', 'assets/ct-event-cover-4x5-v1.css', 'assets/public-event-catalog.js', '.github/workflows/ct-capa-4x5-exato.yml', 'release/capa-4x5/overlay/evento-v2/index.html', 'eventos-v2/index.html', 'tests/checkout-cover.browser.cjs', 'release/capa-4x5/overlay/assets/public-event-catalog.js', 'assets/ct-event-cover-focus-v1.js', 'release/capa-4x5/overlay/checkout-v2/index.html', 'tests/ct-agenda-malokas.cjs', '.github/workflows/ct-agenda-malokas-transporte-exato.yml', 'release/capa-4x5/overlay/index.html', 'evento/index.html', 'assets/ct-producer-cover-attach-v1.js', 'release/capa-4x5/overlay/eventos-v2/index.html', 'checkout/index.html'}
sha=lambda b:hashlib.sha256(b).hexdigest()
def require(ok,msg):
    if not ok: raise SystemExit(msg)
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
def get(url,headers=None,limit=4000000):
    req=urllib.request.Request(url,headers=headers or {},method='GET')
    with urllib.request.build_opener(NoRedirect).open(req,timeout=35) as r:
        b=r.read(limit+1)
        require(r.status==200 and len(b)<=limit,'HTTP/size check')
        return b
def api(p,limit=4000000):
    return get('https://api.github.com/repos/'+REPO+p,{'Authorization':'Bearer '+os.environ['GH_TOKEN'],'Accept':'application/vnd.github+json'},limit)
def artifact():
    a=json.loads(api('/actions/artifacts/'+str(ART)))
    w=a.get('workflow_run') or {}
    require(a.get('expired') is False and a.get('id')==ART and a.get('name')=='github-pages' and w.get('id')==RUN and w.get('head_sha')==BASE and w.get('head_branch')=='main','artifact provenance')
    try:return api('/actions/artifacts/'+str(ART)+'/zip',70000000)
    except urllib.error.HTTPError as e:
        u=urllib.parse.urlsplit(e.headers.get('Location',''))
        require(e.code==302 and u.scheme=='https' and u.hostname and u.port is None and not u.username and not u.password and not u.fragment and (u.hostname.endswith('.blob.core.windows.net') or u.hostname.endswith('.githubusercontent.com')),'unexpected artifact host')
        return get(u.geturl(),limit=70000000)
def identity():
    ref=os.environ.get('GITHUB_SHA','')
    require(re.fullmatch('[0-9a-f]{40}',ref) and os.environ.get('GITHUB_REPOSITORY')==REPO and os.environ.get('GITHUB_REF')=='refs/heads/main' and os.environ.get('GITHUB_RUN_ATTEMPT')=='1' and os.environ.get('GITHUB_EVENT_NAME') in ('push','workflow_dispatch'),'workflow identity')
    require(subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()==ref,'checkout mismatch')
    actual=set(subprocess.check_output(['git','diff','--name-only',BASE,ref],text=True).splitlines())
    require(actual==CHANGES,'main includes unexpected files')
    require(json.loads(api('/git/ref/heads/main'))['object']['sha']==ref,'main moved')
    cfg=json.loads(api('/pages'))
    require(cfg.get('build_type')=='workflow' and cfg.get('cname')=='cariocaticket.com.br','Pages identity')
def live(mode):
    import time
    args={'Cache-Control':'no-cache','Accept-Encoding':'identity'}
    for p,h in (AFTER if mode=='post' else BEFORE).items():
        path=p.removesuffix('index.html') if p.endswith('index.html') else p
        data=get('https://cariocaticket.com.br/'+path+'?ct-capa='+str(time.time_ns()),args)
        require(sha(data)==h,'public bytes: '+path)
    if mode!='post':
        latest=json.loads(api('/deployments?environment=github-pages&per_page=3'))
        while latest and latest[0].get('sha')!=BASE:
            d=latest.pop(0)
            require(d.get('sha')==os.environ.get('GITHUB_SHA') and d.get('ref')=='main','concurrent Pages deployment')
            info=json.loads(api('/deployments/'+str(int(d['id']))+'/statuses?per_page=1'))
            require(not info or info[0].get('state') in {'pending','queued','in_progress'},'this revision was already attempted')
        require(latest and latest[0].get('sha')==BASE,'Pages deployment changed')
        statuses=json.loads(api('/deployments/'+str(int(latest[0]['id']))+'/statuses?per_page=1'))
        require(len(statuses)==1 and statuses[0].get('state')=='success','baseline deployment not confirmed')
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
    require(all(before.get(p)==digest for p,digest in BEFORE.items()),'artifact preimage')
    new={p:(root/('release/capa-4x5/overlay/'+p if p in BEFORE else p)).read_bytes() for p in AFTER}
    extras=set(AFTER)-set(BEFORE)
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
        for p in sorted(extras):
            obj=tarfile.TarInfo('./'+p);obj.size=len(new[p]);obj.mode=0o644
            dst.addfile(obj,io.BytesIO(new[p]))
    data=out.getvalue()
    with tarfile.open(fileobj=io.BytesIO(data)) as t: after=members(t)
    require(set(after)==set(before)|extras and {p for p in after if before.get(p)!=after[p]}==set(AFTER),'unexpected output scope')
    require(sha(data)==TAR,'sealed TAR digest')
    return data
def main():
    phase=sys.argv[1]
    if phase=='offline':
        assemble(Path(sys.argv[2]).read_bytes(),Path.cwd())
    elif phase=='prepare':
        identity();live('before')
        Path(sys.argv[2]).write_bytes(assemble(artifact(),Path.cwd()))
        identity()
    elif phase=='recheck':
        identity();live('before');require(sha(Path(sys.argv[2]).read_bytes())==TAR,'artifact modified')
    elif phase=='post':
        import time
        for attempt in range(8):
            try:live('post');break
            except (SystemExit,urllib.error.URLError):
                if attempt==7:raise
                time.sleep(6)
    else:raise SystemExit('invalid phase')
    print('OK: somente home e catálogo público do incidente Malokas no artefato exato.')
if __name__=='__main__':main()
