"""Publish only the approved audit runtime bytes over the proven Pages artifact."""
import copy, hashlib, io, json, os, re, subprocess, sys, tarfile, tempfile, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path, PurePosixPath

REPO='tudoparasuafestape-dot/carioca-ticket-site'
BASE='dd70fdcc8849c0f98479d34261f7e4e34abed872'
RUN=50207241691
ART=17186477271
ZIP='6f3166ca0542ab8f829a3942264c3fc31b046e62b0f950d8fb21a842932cb617'
BASE_PUBLISH_JOB=154842823656
BEFORE={"checkout/index.html":"b53db0c38946c1b4cbcee38005a6ac67d221b02864afd2f588a814f844204e6d","checkout-v2/index.html":"f6998b737728bd3e3ec57901cfefb45ab86bb7409a0947926250f20f5eb2835d","evento/index.html":"7e2e4c3874b8a51c873c3c9995d9959188d156ce038040de11d243edb584ea2f","evento-v2/index.html":"d96b25e6e87fd67e377275b51a1f998c3c7ce357034c02d1da872fdb3b6b23a7","assets/event-directions.js":"7df374bf1ae66383f15c831df2e907c09fe9e78b25b0cb0dafd6a3bb696f1738"}
AFTER={"checkout/index.html":"620339b78d32610703ebae04991c1281ebe4f1375831c63bcca7a941c9e75677","checkout-v2/index.html":"e5091843d63be149af2a18292fc792cab3d9e2dd7021207119c8f06d3d354033","evento/index.html":"483d68ee3e6e8521395590bd06a5d543eabc8e43aa361588c2c8cf8567a4f8a7","evento-v2/index.html":"d1d53bc33d19379a04ec4ad4a515ee5591e09fd4977f0fad1c586af94649030c","assets/event-directions.js":"f21eab34f5f2bca80951bbe4dca68365d5a51c9b9ed57f87e3e8173485bd62a7"}
UNCHANGED={"index.html":"6397a71b075296a662852b7760f242a7684f384ee24aa22ae74233c30fab5de1","assets/public-event-catalog.js":"e422df0849b5837da8f4bff6613f2e781bf00b1f96181f51bf77e54c4190bb84","sw.js":"c391e6be72803e635a2c8fb5f7ba354e35199cf5a6bcbf84a2235c95bd8341e8","assets/event-covers/1002495545_15_40r2.jpg":"a24e5eda4ad12fb7dca8a0ef70757b3923afaa04fbc452b64389647e1a44a685","assets/event-covers/malokas-editorial-v1.webp":"e6beef7db62aefe46ae0e7c73da72b199738bb71a29c07521342c3b8217ec129","eventos-v2/index.html":"7e67eaa7e6d0a7d35407540d45ed39c77a2cfb1a72ffa0134ddad62c4685ea8a","conferencia/bsw-folia-0952aa61/index.html":"386f5dd37e700a918b98c1f8b1ab591d572df86cbc4cfda28d0f106ec095b5b7","conferencia/bsw-folia-0952aa61/capa-oficial.jpg":"c219045cbc73238efc3c9630550de94c512c37bc0b0b77e3497cb66ddd48e3d7","assets/event-covers/sha256-67242631695f60852a34d249e6198ab3b98b5790a39789c40b02f0fb5cdffee5.png":"67242631695f60852a34d249e6198ab3b98b5790a39789c40b02f0fb5cdffee5","conferencia/preflight/renderers.json":"d2ab76e9e5ad7a1d867ad1f75144d617c364eb503d57ba1e657828618845e10d","conferencia/preflight/home.gz.b64":"a7a1b5b080a323baa73c0e9a09291e9abb85be3ecb3b98a2225783daa4e0e8c4","conferencia/preflight/evento-v2.gz.b64":"c5d615f689eb4249a36f3fe039cbae751c18c2f2d02d6b6da4dc32a1cea18cf9","conferencia/preflight/checkout-v2.gz.b64":"04d0bae602df06614a54286a1231f98e630ec360c0640ccbee9d6ea1e61243e6","conferencia/preflight/evento.gz.b64":"4e3bd286aaad6136308a8daa469d5d9eb27bc4c8fca4c1521ae9c696394c8d57","conferencia/preflight/checkout.gz.b64":"f3520db0d97a8e33f8c98688b15032a2be550a1aed4f3fc3ba1cc9699d49a9c2","conferencia/preflight/index.html":"8f379214bd5be15e76bb23f5ff93faa061ce29b47c8b58d1c07237e774e313a6","backoffice/eventos/index.html":"0609f3bea9cf767d37af6f2ff9832b99bc75eb2c5de559ca669fb615265698d3","conferencia/preflight/master-preview.js":"9bc08529f0665e2e991f9215f10dd6af5e88368a4effb78ef8469c718bf6c9c8"}
CHANGES=set(AFTER)
TOOLING={".github/workflows/ct-publicar-auditoria-bsw.yml", "release/auditoria-bsw/guard.py", "tests/advance-sales-closure.browser.cjs", "tests/checkout-era-beauty.browser.js", "tests/checkout-era-beauty.dom.js", "tests/checkout-grade.browser.cjs", "tests/checkout-home-navigation.browser.cjs", "tests/checkout-language.browser.cjs", "tests/checkout-language.dom.cjs", "tests/checkout-ticket-status.browser.cjs", "tests/event-directions-automatic.test.cjs", "tests/event-directions-contract.cjs", "tests/helpers/public-pages-offline.cjs", "tests/e2e/p0-polling-checkout.spec.js", "tests/e2e/p0-ticket-open-after-payment.spec.js"}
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
    require(subprocess.check_output(['git','merge-base',BASE,ref],text=True).strip()==BASE,'baseline #362 moved')
    require(all(sha(subprocess.check_output(['git','show',ref+':'+p]))==d for p,d in AFTER.items()),'approved audit runtime bytes')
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
        require(latest and latest[0].get('sha')==BASE and latest[0].get('ref')=='main','Pages baseline changed')
        st=json.loads(api('/deployments/'+str(int(latest[0]['id']))+'/statuses?per_page=1'))
        require(st and st[0].get('state')=='success','baseline deployment is not successful')
        # The baseline is the verified selective publication from #359.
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
    print('OK: somente os cinco arquivos públicos revisados; demais superfícies preservadas.')
if __name__=='__main__':main()

