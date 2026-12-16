"""Deploy only the sealed geocadastro delta over active Pages."""
import copy, hashlib, io, json, os, re, subprocess, sys, tarfile, tempfile, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path, PurePosixPath

REPO='tudoparasuafestape-dot/carioca-ticket-site'
BASE='b5ac39c1558ac4d86a7d1fbcae5877ce046a7894'
RUN=49730175589
ART=16967588101
ZIP='9250879cb83a27cad78466ffded1461818b96a8090289ba9202c71361ba5ed30'
TAR='7b9d373603953f3ea79c4cb52a7223f6e3ee46bbfb50623b50be5b8b2c2a26f2'
CHECKOUT='checkout/index.html'
EVENT='evento/index.html'
AFTER={'eventos-v2/index.html': '5fee9d6539365abc385ca91be62d457e8b7f7764314e1c5f1f96b2a4f2ed482f', 'checkout/index.html': '299c1cb71592695045e937dd927d411ea23a20500494fe1a429b00e4679035b4', 'assets/event-uber.js': '9c3875c5a80b30ddd87994aa1a9420410cddbba29c29367ba03d2129e5687fd4'}
BEFORE={'eventos-v2/index.html': '148c16e9bf725d27895d8b4b771a2bf8ac8d21a151aa0d5e3af2f185323d6c93', 'checkout/index.html': 'e3268b589a672689fea3bfd252f715ff0489b50a67300ab6a1b47a763420b384', 'assets/event-uber.js': 'c93ab308acbcdc0e912312259427c35f9b3464984d7df3add90c2de75f218842'}
CHANGES=set(AFTER)|{'release/portal-geocadastro/guard.py','.github/workflows/ct-portal-geocadastro-exato.yml'}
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
    data=out.getvalue()
    with tarfile.open(fileobj=io.BytesIO(data)) as t: after=members(t)
    require(set(after)==set(before) and {p for p in after if before.get(p)!=after[p]}==set(AFTER),'unexpected output scope')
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
    print('OK: somente a geocodificação autorizada no artefato exato.')
if __name__=='__main__':main()
