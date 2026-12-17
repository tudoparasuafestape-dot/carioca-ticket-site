"""Selective Pages publication: replace exactly six Master preview artifacts; preserve all public pages."""
import copy, hashlib, io, json, os, re, subprocess, sys, tarfile, tempfile, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path, PurePosixPath

REPO='tudoparasuafestape-dot/carioca-ticket-site'
BASE='7b285c76cda34a4501124a9cc10b3b97b1dae7dd'
RUN=50125807016
ART=17148887714
ZIP='f61374c8c2b98c0522d6e7cc245479cc9a0efb73646819313b5abb0eccf4037c'
BASE_DEPLOYMENT=8641614883
BASE_PUBLISH_JOB=154559932979
BEFORE={'conferencia/preflight/renderers.json': '98d09499de08fd977cd0ffaf2837e96c44c4fff17df72a5ac42f17f7ce8f5bda', 'conferencia/preflight/home.gz.b64': '313c82861514a01094d2a96b1a5e201a3f6d50d39cc658f7dec9e30274f9d6aa', 'conferencia/preflight/evento-v2.gz.b64': '8523ef36164cbbcd03071529ca73fe28253fab6ee350e51d35bfda71b4b151b7', 'conferencia/preflight/checkout-v2.gz.b64': 'e67d34a8fe17d3893fc7af2874dc2e8876696d9e9602b1ea71b6e0650dda4591', 'conferencia/preflight/evento.gz.b64': '5c8073cb2ea578d04b22a3ffbeded826331dbf8ab472571b600c5cf64f299a81', 'conferencia/preflight/checkout.gz.b64': '8fcf7fcb09b7fa4e75c46f93469d8b43aeeea061efaf0ba42600d27598635e0f'}
AFTER={'conferencia/preflight/renderers.json': 'd2ab76e9e5ad7a1d867ad1f75144d617c364eb503d57ba1e657828618845e10d', 'conferencia/preflight/home.gz.b64': 'a7a1b5b080a323baa73c0e9a09291e9abb85be3ecb3b98a2225783daa4e0e8c4', 'conferencia/preflight/evento-v2.gz.b64': 'c5d615f689eb4249a36f3fe039cbae751c18c2f2d02d6b6da4dc32a1cea18cf9', 'conferencia/preflight/checkout-v2.gz.b64': '04d0bae602df06614a54286a1231f98e630ec360c0640ccbee9d6ea1e61243e6', 'conferencia/preflight/evento.gz.b64': '4e3bd286aaad6136308a8daa469d5d9eb27bc4c8fca4c1521ae9c696394c8d57', 'conferencia/preflight/checkout.gz.b64': 'f3520db0d97a8e33f8c98688b15032a2be550a1aed4f3fc3ba1cc9699d49a9c2'}
UNCHANGED={'index.html': '6397a71b075296a662852b7760f242a7684f384ee24aa22ae74233c30fab5de1', 'assets/public-event-catalog.js': 'e422df0849b5837da8f4bff6613f2e781bf00b1f96181f51bf77e54c4190bb84', 'sw.js': 'c391e6be72803e635a2c8fb5f7ba354e35199cf5a6bcbf84a2235c95bd8341e8', 'assets/event-covers/1002495545_15_40r2.jpg': 'a24e5eda4ad12fb7dca8a0ef70757b3923afaa04fbc452b64389647e1a44a685', 'assets/event-covers/malokas-editorial-v1.webp': 'e6beef7db62aefe46ae0e7c73da72b199738bb71a29c07521342c3b8217ec129', 'eventos-v2/index.html': '7e67eaa7e6d0a7d35407540d45ed39c77a2cfb1a72ffa0134ddad62c4685ea8a', 'conferencia/bsw-folia-0952aa61/index.html': '386f5dd37e700a918b98c1f8b1ab591d572df86cbc4cfda28d0f106ec095b5b7', 'conferencia/bsw-folia-0952aa61/capa-oficial.jpg': 'c219045cbc73238efc3c9630550de94c512c37bc0b0b77e3497cb66ddd48e3d7', 'backoffice/eventos/index.html': 'ea2749d3602e5559f5b612fab014fb7e18f1e27572359514c94929507f1fdafd', 'conferencia/preflight/index.html': '8e06b1618d4180c2814e3b6a465c3e0a7fef24b85f904a18e39bfab6eb1d905c', 'conferencia/preflight/master-preview.js': '99afa6a5773ce98674706b8c7a2d2c3b8566d36f3ecc9b2eb2ad0a8b99091535', 'assets/event-covers/sha256-67242631695f60852a34d249e6198ab3b98b5790a39789c40b02f0fb5cdffee5.png': '67242631695f60852a34d249e6198ab3b98b5790a39789c40b02f0fb5cdffee5', 'checkout/index.html': 'b53db0c38946c1b4cbcee38005a6ac67d221b02864afd2f588a814f844204e6d', 'checkout-v2/index.html': 'd4fdc3058499815972bd729e82084addb0c78ca7695ea6ed3e58fcb7143b61a2', 'evento/index.html': '7e2e4c3874b8a51c873c3c9995d9959188d156ce038040de11d243edb584ea2f', 'evento-v2/index.html': 'd96b25e6e87fd67e377275b51a1f998c3c7ce357034c02d1da872fdb3b6b23a7', 'assets/event-directions.js': '7df374bf1ae66383f15c831df2e907c09fe9e78b25b0cb0dafd6a3bb696f1738'}
CHANGES=set(AFTER)
TOOLING={'.github/workflows/ct-site-previa-v468-exata.yml',
 '.github/workflows/ct-testar-previa-v468-exata.yml',
 'release/site-previa-v468/guard.py','release/site-previa-v468/test_guard.py'}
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
    actual=set(subprocess.check_output(['git','diff','--name-only',ref+'^1',ref],text=True).splitlines())
    require(actual==CHANGES|TOOLING,'main includes unexpected files')
    require(all(sha(subprocess.check_output(['git','show',ref+':'+p]))==d for p,d in AFTER.items()),'six approved preview files')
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
                data=get('https://cariocaticket.com.br/'+path+'?ct-352-verify='+str(time.time_ns()),args)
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
        while latest and latest[0].get('id')!=BASE_DEPLOYMENT:
            d=latest.pop(0)
            info=json.loads(api('/deployments/'+str(int(d['id']))+'/statuses?per_page=1'))
            require(d.get('sha')==ref and d.get('ref')=='main','concurrent Pages deployment')
            require(not info or info[0].get('state') in {'pending','queued','in_progress'},'unexpected deployment state')
        require(latest and latest[0].get('sha')==BASE,'Pages baseline changed')
        # The baseline is #352, including its completed public bytes check.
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
        identity()
        import time
        for attempt in range(8):
            try:live('post');break
            except (SystemExit,urllib.error.URLError):
                if attempt==7:raise
                time.sleep(6)
    else:raise SystemExit('invalid phase')
    print('OK: somente seis arquivos da prévia Master; páginas públicas preservadas.')
if __name__=='__main__':main()

