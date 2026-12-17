"""Publish only the isolated Master preview files; never modify live checkout."""
import copy, hashlib, io, json, os, re, subprocess, sys, tarfile, tempfile, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path, PurePosixPath

REPO='tudoparasuafestape-dot/carioca-ticket-site'
BASE='55eeeb5c36c9e8a45621c131d07e0da40634d89a'
RUN=49969966752
ART=17078012795
ZIP='70a648690ea4c6bc142aaeaf2a6fb98c00131cfa3dbaaf0777a357542524d1e4'
AFTER={'conferencia/bsw-folia-0952aa61/index.html':'386f5dd37e700a918b98c1f8b1ab591d572df86cbc4cfda28d0f106ec095b5b7','conferencia/bsw-folia-0952aa61/capa-oficial.jpg':'c219045cbc73238efc3c9630550de94c512c37bc0b0b77e3497cb66ddd48e3d7'}
PRESERVE_PREVIA=AFTER
AFTER={'conferencia/preflight/evento-v2.gz.b64': '8523ef36164cbbcd03071529ca73fe28253fab6ee350e51d35bfda71b4b151b7', 'conferencia/preflight/evento.gz.b64': '5c8073cb2ea578d04b22a3ffbeded826331dbf8ab472571b600c5cf64f299a81', 'conferencia/preflight/home.gz.b64': '313c82861514a01094d2a96b1a5e201a3f6d50d39cc658f7dec9e30274f9d6aa', 'conferencia/preflight/index.html': 'eaa14de5ea14987ae4dd5023aa667c36445f839930143cda6cf177be79fc6a48', 'conferencia/preflight/master-preview.js': '8f762d131b2d79f04d0263110f31a052e87fe6cd0d148b0b96c9ad198996527a', 'conferencia/preflight/renderers.json': '98d09499de08fd977cd0ffaf2837e96c44c4fff17df72a5ac42f17f7ce8f5bda'}
BEFORE={'conferencia/preflight/index.html': '50134e447cfb60d381ba1462e7ec924d77f939d3538cf492a32222090b6388e1', 'conferencia/preflight/master-preview.js': '4de4a7ea65727718dc2fbc1cfbe03fa1bdbf37d46630d5308e63bae4997c378f', 'conferencia/preflight/renderers.json': 'a2876988a55083d8c7d42cf9482905dff1efaa53e562369e5b58629d5c1ff007'}
UNCHANGED={'index.html': '6397a71b075296a662852b7760f242a7684f384ee24aa22ae74233c30fab5de1', 'assets/public-event-catalog.js': 'e422df0849b5837da8f4bff6613f2e781bf00b1f96181f51bf77e54c4190bb84', 'evento/index.html': 'eaffaea1196fc483d5c9f5562fb3fbec686401feaaf802ce0f9c5c9811cfedcd', 'checkout/index.html': '631bf56f1bd120f268c96c9bb9d9eb4ff052f269593bc737207e9d20152c0597', 'sw.js': 'c391e6be72803e635a2c8fb5f7ba354e35199cf5a6bcbf84a2235c95bd8341e8', 'assets/event-covers/1002495545_15_40r2.jpg': 'a24e5eda4ad12fb7dca8a0ef70757b3923afaa04fbc452b64389647e1a44a685', 'assets/event-covers/malokas-editorial-v1.webp': 'e6beef7db62aefe46ae0e7c73da72b199738bb71a29c07521342c3b8217ec129', 'checkout-v2/index.html': '25190aa70950717e87fa89dd236c87a088f2d9f8bc4f9113f8dcb4ad37738a75'}
UNCHANGED['eventos-v2/index.html']='7e67eaa7e6d0a7d35407540d45ed39c77a2cfb1a72ffa0134ddad62c4685ea8a'
UNCHANGED.update(PRESERVE_PREVIA)
UNCHANGED.update({'conferencia/preflight/checkout-v2.gz.b64': 'e67d34a8fe17d3893fc7af2874dc2e8876696d9e9602b1ea71b6e0650dda4591', 'conferencia/preflight/checkout.gz.b64': '8fcf7fcb09b7fa4e75c46f93469d8b43aeeea061efaf0ba42600d27598635e0f'})
UNCHANGED['backoffice/eventos/index.html']='ea2749d3602e5559f5b612fab014fb7e18f1e27572359514c94929507f1fdafd'
CHANGES=set(AFTER)|{'release/master-cinco-telas/guard.py','release/master-cinco-telas/test.cjs','.github/workflows/ct-master-cinco-telas.yml'}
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
    try:return api('/actions/artifacts/'+str(ART)+'/zip',78000000)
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
    require(all(sha(subprocess.check_output(['git','show',ref+':'+p]))==d for p,d in AFTER.items()),'approved isolated preview bytes')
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
                data=get('https://cariocaticket.com.br/'+path+'?ct-preview-master-verify='+str(time.time_ns()),args)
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
        while latest and latest[0].get('sha')!=BASE:
            d=latest.pop(0)
            info=json.loads(api('/deployments/'+str(int(d['id']))+'/statuses?per_page=1'))
            require(d.get('sha')==os.environ.get('GITHUB_SHA') and d.get('ref')=='main','concurrent Pages deployment')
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
    require(all(before.get(p)==digest for p,digest in {**BEFORE, **UNCHANGED}.items()),'artifact preimage')
    new={p:(root/p).read_bytes() for p in AFTER}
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
        assemble(Path(sys.argv[2]).read_bytes(),Path.cwd())
    elif phase=='prepare':
        identity();live('before')
        Path(sys.argv[2]).write_bytes(assemble(artifact(),Path.cwd()))
        identity()
    elif phase=='recheck':
        identity();live('before');require(Path(sys.argv[2]).read_bytes()==assemble(artifact(),Path.cwd()),'artifact modified');identity()
    elif phase=='post':
        import time
        for attempt in range(8):
            try:live('post');break
            except (SystemExit,urllib.error.URLError):
                if attempt==7:raise
                time.sleep(6)
    else:raise SystemExit('invalid phase')
    print('OK: apenas a prévia sem compra foi adicionada; checkouts oficiais intactos.')
if __name__=='__main__':main()

