"""Deploy approved dropoff assets over the current Pages archive."""
import copy, hashlib, io, json, os, re, subprocess, sys, tarfile, tempfile, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path, PurePosixPath

REPO='tudoparasuafestape-dot/carioca-ticket-site'
BASE='4093a43007d0732ad3a4a838486680a9e2ccf303'
RUN=49722422671
ART=16964776997
ZIP='9f0e093a186dcaa4d1492835afeec683dda3cd058642e989cb257ad39e833f50'
TAR='4820930ab984d2fd2c7a101a87d4a5db438608820ab9af84a08aee2d981d8a09'
CHECKOUT='checkout/index.html'
EVENT='evento/index.html'
AFTER={'checkout/index.html': 'd77e18f579a97a513685da834288e02b5df50bd552d5986706340dfa65adc5a2', 'assets/event-uber.js': 'c93ab308acbcdc0e912312259427c35f9b3464984d7df3add90c2de75f218842', 'assets/event-ride-location.js': '13ca957fe4b1ca1a435be139f7df41d1f752af54cc2a9212e7d7e905cd687cb0', 'assets/event-dropoff-catalog.js': '7a54546db399acc033c45e545a21e49ac7d1419761f1670ee5c368163673b1be', 'evento/index.html': '1b19045b377405d174302bcdc56c47a9d9869a4a896077805b45b677f696d84f'}
BEFORE={'checkout/index.html': 'da5cafab7a00010e5ce36cd89a36ce90bf1590695989fd23cde948c1cb535a48', 'evento/index.html': '90b70f9b91670b54b811ce2d22a63cb8ce6f5fa842b863dac916a14012a49cff', 'assets/event-uber.js': '37e1248fd9e14d1031b4b05cd04024200f0c1bceb530b8b028b54a427c00e79b'}
ADDED=['assets/event-ride-location.js', 'assets/event-dropoff-catalog.js']
CHANGES=set(AFTER)|{'release/event-dropoff/guard.py','.github/workflows/ct-event-dropoff-exato.yml'}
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
    with tarfile.open(fileobj=io.BytesIO(source)) as src:
        public_event=src.extractfile('./'+EVENT).read()
    old=b'  <script src="/assets/event-uber.js?v=20261030-pin1"></script>'
    second=b'return before[key]===next[key];}))return;'
    require(public_event.count(old)==public_event.count(second)==1,'event preimage')
    new={p:(root/p).read_bytes() for p in AFTER if p!=EVENT}
    new[EVENT]=public_event.replace(old,b'  <script src="/assets/event-ride-location.js?v=20261216-dropoff1"></script>\n  <script src="/assets/event-dropoff-catalog.js?v=20261216-dropoff1"></script>\n  <script src="/assets/event-uber.js?v=20261216-dropoff1"></script>').replace(second,b'return before[key]===next[key];})&&JSON.stringify(before.dropoff||null)===JSON.stringify(next.dropoff||null))return;')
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
        for p in sorted(ADDED):
            require(p not in before,'new asset already exists')
            entry=tarfile.TarInfo('./'+p);entry.size=len(new[p]);entry.mode=0o644
            dst.addfile(entry,io.BytesIO(new[p]))
    data=out.getvalue()
    with tarfile.open(fileobj=io.BytesIO(data)) as t: after=members(t)
    require(set(after)==set(before)|set(ADDED) and {p for p in after if before.get(p)!=after[p]}==set(AFTER),'unexpected output scope')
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
    print('OK: somente a localizacao autorizada no artefato exato.')
if __name__=='__main__':main()
