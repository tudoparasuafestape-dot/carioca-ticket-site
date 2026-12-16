"""Deploy only the sealed geocadastro delta over active Pages."""
import copy, hashlib, io, json, os, re, subprocess, sys, tarfile, tempfile, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path, PurePosixPath

REPO='tudoparasuafestape-dot/carioca-ticket-site'
BASE='1d48496cb68cc1c2e545a74f48a4c424911a4612'
RUN=49736567249
ART=16969882694
ZIP='20c55679a4901af8ef7944c5de299d2a5f5f0a7fcd2cae562fa17d7a6155839f'
TAR='c5ff8e08afc04c94646ac5a729e3c7a0f00120d9eac996688597baa74f323cb8'
CHECKOUT='checkout/index.html'
EVENT='evento/index.html'
AFTER={'assets/ct-producer-brand.css': '44c1f02cfd7a49f26877766e57a161e64af8e3357bc2fa8fce34ab0a2f0b78cd', 'assets/ct-producer-brand.js': 'fe3078d8ba8007b2d47a325c2c51750f55eada2c76db70dd2cc5a38607cb72f4', 'assets/event-uber.js': '6f9d26af79fd84deade427d14e68bc6ad858eff17339768108a656d77df72530', 'produtor-publico/index.html': '011ee46bd53c4152e369b5618461fac84268783b91dfbaa013d53514ebff3b0c', 'produtor-v2/index.html': '88d52b213f60e978565d3bae47535b53a2d0a35f353742989be89ff9ace5e797'}
BEFORE={'assets/event-uber.js': '9c3875c5a80b30ddd87994aa1a9420410cddbba29c29367ba03d2129e5687fd4', 'produtor-v2/index.html': 'e7fe7f7681d6305ffb2da6c1117b6822e496c226bdf456ac2f859c9adbf0b7c5'}
CHANGES=set(AFTER)|{'release/produtor-marca/guard.py','.github/workflows/ct-produtor-marca-exato.yml'}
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
        for p in AFTER.keys()-BEFORE.keys():
            path=p.removesuffix('index.html') if p.endswith('index.html') else p
            try:get('https://cariocaticket.com.br/'+path+'?ct-marca='+str(time.time_ns()),args)
            except urllib.error.HTTPError as err:require(err.code==404,'new path could not be verified '+path)
            else:require(False,'new path already exists '+path)
        latest=json.loads(api('/deployments?environment=github-pages&per_page=4'))
        while latest and latest[0].get('sha')!=BASE:
            d=latest.pop(0)
            if d.get('sha')=='f99b3d6808640a57107f768c679602a9ba7be28d':
                former=json.loads(api('/deployments/'+str(int(d['id']))+'/statuses?per_page=1'))
                require(former and former[0].get('state') in {'failure','error','inactive'},'previous attempt not confirmed failed')
                continue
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
    require(all(p not in before for p in AFTER.keys()-BEFORE.keys()),'new path already in artifact')
    new={p:(root/p).read_bytes() for p in AFTER}
    require(all(sha(new[p])==digest for p,digest in AFTER.items()),'candidate bytes')
    out=io.BytesIO()
    with tarfile.open(fileobj=io.BytesIO(source)) as src, tarfile.open(fileobj=out,mode='w') as dst:
        for m in src:
            if m.name.removeprefix('./') in new:
                replacement=new[m.name.removeprefix('./')]
                require(m.isfile(),'replacement is not regular')
                entry=copy.copy(m); entry.size=len(replacement)
                dst.addfile(entry,io.BytesIO(replacement))
            else:dst.addfile(m,src.extractfile(m) if m.isfile() else None)
            if m.name.removeprefix('./')=='produtor-v2':
                e=copy.copy(m); e.name='./produtor-publico'; dst.addfile(e)
        for p in sorted(new.keys()-BEFORE.keys()):
            e=tarfile.TarInfo('./'+p);e.size=len(new[p]);e.mode=0o644;e.uid=e.gid=1001;e.uname=e.gname='runner';e.mtime=1794232215;dst.addfile(e,io.BytesIO(new[p]))
    data=out.getvalue()
    with tarfile.open(fileobj=io.BytesIO(data)) as t: after=members(t)
    require(set(after)==set(before)|set(AFTER)|{'produtor-publico'} and after.get('produtor-publico')=='directory' and {p for p in after if before.get(p)!=after[p]}==set(AFTER)|{'produtor-publico'},'unexpected output scope')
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
    print('OK: somente a marca do produtor autorizada no artefato exato.')
if __name__=='__main__':main()
