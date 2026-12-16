"""Seal only producer, checkout and ticket presentation over the approved Pages deployment."""
import copy, hashlib, io, json, os, re, subprocess, sys, tarfile, tempfile, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path, PurePosixPath

REPO='tudoparasuafestape-dot/carioca-ticket-site'
BASE='b495fb129d30b55c3a6627f1efef1cbfd8471f88'
RUN=49774455162
ART=16987216007
ZIP='32689d20bed177e375476fe1d6fd7b87dea7c7160cc5d26fcbdce3ccc29532ea'
TAR='ebca57c299bc7e5394b3a630b8bacfbbca576e1310593f7fa9264292a41d49cc'
CHECKOUT='checkout/index.html'
EVENT='evento/index.html'
AFTER={'checkout/index.html': '75c6a86a1b089d12d99b51158a1ef1bf994ee8514faea5baa5cdcc2fb422cadd', 'checkout-v2/index.html': '114d325883730816e938e12f6e14e61fe4f37557add8ab76ff5cf5f286e1b71d', 'produtor/ingressos/index.html': '8257a0dac27e47f4b686c610b3953eeebb3ef53f835e5bb4ed96e447ac3b9de9', 'ingresso/index.html': '690a1463cc34cba3c36bd70fa419d0d8a66dfcbd210f914e57f1b36a0aff190f'}
BEFORE={'checkout/index.html': 'e75b2ee47ce00c65c69aab40b9e294718cd915f17a09fc5930be4cff70c0762f', 'checkout-v2/index.html': 'd40f578b684003459c890858ff7be4378d1a7f0a0a5fe563312d9780b1a7edfc', 'produtor/ingressos/index.html': '70d41a24e0b0ea0e8216a7eb45fb0337cb506cec24e460e940ac250732072638', 'ingresso/index.html': '5e66158b037f7c5eaabfa03db86a6f417b60907a82a923477639d73fa6900da2'}
CHANGES={'release/grade-vestuario/overlay/checkout/index.html', 'produtor/ingressos/index.html', 'checkout-v2/index.html', 'release/grade-vestuario/overlay/checkout-v2/index.html', 'ingresso/index.html', '.github/workflows/ct-grade-vestuario-exato.yml', 'release/grade-vestuario/guard.py', 'tests/checkout-ticket-status.browser.cjs', 'tests/checkout-grade.browser.cjs', 'release/grade-vestuario/overlay/ingresso/index.html', 'release/grade-vestuario/overlay/produtor/ingressos/index.html', 'checkout/index.html'}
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
        data=get('https://cariocaticket.com.br/'+path+'?ct-grade='+str(time.time_ns()),args)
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
    new={p:(root/('release/grade-vestuario/overlay/'+p if p in BEFORE else p)).read_bytes() for p in AFTER}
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
    print('OK: somente cadastro, checkouts e ingresso no artefato exato.')
if __name__=='__main__':main()
