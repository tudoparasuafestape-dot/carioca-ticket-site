"""Overlay only sharing over the verified live Pages artifact."""
import copy, hashlib, io, json, os, re, subprocess, sys, tarfile, tempfile, urllib.error, urllib.parse, urllib.request, zipfile
import runpy
from pathlib import Path, PurePosixPath

REPO='tudoparasuafestape-dot/carioca-ticket-site'
BASE='c658f093f81737cf34f695466dd0b5a8197aa15d'
RUN=50383623800
ART=17264592208
ZIP='b540937ee3f8efb9f98fb11d9f210fb12bd277bb73518a04e143bd9a2bf14cb3'
BASE_PUBLISH_JOB=155443025663
BEFORE={"index.html":"16a5ddf5322af34b12e2c1274eb2e0c8fa5ab9aa336b93f2511f386432c6b044","evento/index.html":"61326886b0fe509e6831dafa8e2ed35ccb839a32c70eb95a131bbf9b3979de26","evento-v2/index.html":"82210c81ca2399cdac725fe7c0667fd815f88a1026761c1367266595decd493a","checkout/index.html":"f574f06ee706f34b0dafafbb43cd260de48dbac1c0e728ed033d34375777ca19","checkout-v2/index.html":"ff3cf3dcb33bc8487ba2183433e304aa9be2372197f0214058e84ec0953df660","assets/public-event-catalog.js":"312d43596e7a3c611981e02f660dcfcec680f22c75c41145d87b4c4fb156073a","assets/social-event-pages.json":"3a4fd9441393b1883bb063c5e1eba71af442395a529b46b1142cebae881b27e3"}
AFTER={"index.html":"63ff21738dcba25a677a90beb9fdbf359b47c8f83461f12d6cf78f8f4f47f031","evento/index.html":"d5410c89f3b82a5c4067f05aa532bf2bc471eac9431e329fb9a6919a0c6d9076","evento-v2/index.html":"16c7b7aac50c5d295c5d614862344ed1deb26ff742088b02f015083930d4d357","checkout/index.html":"5a953086edfe3a96b8a8a9f01d155cc802c7c4ec2480f478f6d2a5d69ea1c194","checkout-v2/index.html":"18f918f06fc2a794be0e2f548f8932acd05f3c38c19e977534b0068b593d674e","assets/public-event-catalog.js":"b645b962bdfacf3486866cd5f775630047c8728a292db467070be1e8f41453af","assets/ct-cover-c4a01050bede01e6cc99501336cc87ad7ee144ca9b3b352db33b88ec4137e5c6.jpg":"c4a01050bede01e6cc99501336cc87ad7ee144ca9b3b352db33b88ec4137e5c6","assets/ct-cover-83b869a423a09856d2eb880f77de7142a66bfcad98c8c0a83c4e28e2ce418f8c.jpg":"83b869a423a09856d2eb880f77de7142a66bfcad98c8c0a83c4e28e2ce418f8c","assets/social-event-pages.json":"7a809dffb487304dabf357dc930818f8ce2a23aac05fbd62f643661ce40dd768","assets/event-cover-contract.css":"29410e044a059eaf999dc4d6c51a32c5d311674148b8404ba820d5c0968e80f7","assets/event-cover-contract.js":"5908a70bd305247ffaf0c060530ffce5666d5a7f4545fd1f1e1e675f40919ba2","assets/event-cover-public.json":"9b69f1d2bad352cc2fea28a03095ca2dc309188ee0d7c914c9e3958838215316","compartilhar/EVT-14022027-BLOCO-MALOKAS-ANO-5-6C9170AC/index.html":"9a80ef459763570834515041266c9036be3d2db222a2738759b26dcb69722a4d","compartilhar/EVT-17012027-BSW-FOLIA-BAF8C779/index.html":"7c629dcce83641dc4d26fac384d7e842d786c721f6ab2bf5ce7e3823a94348f3"}
UNCHANGED={"assets/event-covers/1002495545_15_40r2.jpg":"a24e5eda4ad12fb7dca8a0ef70757b3923afaa04fbc452b64389647e1a44a685","assets/event-covers/sha256-67242631695f60852a34d249e6198ab3b98b5790a39789c40b02f0fb5cdffee5.png":"67242631695f60852a34d249e6198ab3b98b5790a39789c40b02f0fb5cdffee5","assets/public-share.js":"42700dba310b95696e6aa0951a2dd774a337dcad8c14d4a56e2ae4ce70f19e31","assets/public-share-index.js":"31cc031691472735c1bcd9da90a25fae7ecf28fd3a3df8a8e4c5b018c4c969c3"}
CHANGES=set(AFTER)-set(["index.html","evento/index.html","evento-v2/index.html","checkout/index.html","checkout-v2/index.html","assets/public-event-catalog.js"])
TOOLING=set([".github/workflows/ct-publicar-capa-publica.yml","release/capa-publica/guard.py","release/capa-publica/patch.py","release/capa-publica/social.py","tests/event-cover-contract.test.cjs"])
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
    require(re.fullmatch('[0-9a-f]{40}',ref) and os.environ.get('GITHUB_REPOSITORY')==REPO and os.environ.get('GITHUB_REF')=='refs/heads/main' and os.environ.get('GITHUB_RUN_ATTEMPT')=='1' and os.environ.get('GITHUB_EVENT_NAME')=='push','workflow identity')
    require(subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()==ref,'checkout mismatch')
    actual=set(subprocess.check_output(['git','diff','--name-only',BASE,ref],text=True).splitlines())
    require(actual==TOOLING|CHANGES,'unexpected merge files')
    require(subprocess.check_output(['git','merge-base',BASE,ref],text=True).strip()==BASE,'baseline #369 moved')
    parents=subprocess.check_output(['git','rev-list','--parents','-n','1',ref],text=True).split()
    require(len(parents)==2 and parents[1]==BASE,'not the reviewed single squash over baseline')
    require(all(sha(subprocess.check_output(['git','show',ref+':'+p]))==AFTER[p] for p in AFTER if p not in BEFORE or p=='assets/social-event-pages.json'),'approved cover/media bytes')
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
        # The baseline is the verified selective publication from #369.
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
    patch=runpy.run_path(str(root/'release/capa-publica/patch.py'))
    new={p:(root/p).read_bytes() for p in AFTER if p not in BEFORE or p=='assets/social-event-pages.json'}
    kinds={'index.html':'home','evento/index.html':'evento','evento-v2/index.html':'evento-v2','checkout/index.html':'checkout','checkout-v2/index.html':'checkout-v2'}
    with tarfile.open(fileobj=io.BytesIO(source)) as t:
        for m in t:
            p=m.name.removeprefix('./')
            if p not in kinds and p!='assets/public-event-catalog.js': continue
            raw=t.extractfile(m).read().decode()
            new[p]=(patch['patch_home'](raw) if p=='assets/public-event-catalog.js' else patch['apply'](raw,kinds[p])).encode()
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
    print('OK: somente as capas e prévias; demais arquivos intactos.')
if __name__=='__main__':main()

