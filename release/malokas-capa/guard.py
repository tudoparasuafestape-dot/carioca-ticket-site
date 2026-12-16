"""Deploy only the four pre-approved files over the exact previous Pages archive."""
import copy, hashlib, io, json, os, re, subprocess, sys, tarfile, tempfile, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path, PurePosixPath

REPO='tudoparasuafestape-dot/carioca-ticket-site'
BASE='61be453918100b4eb2a5b59d6448e3c13225a9fb'
RUN=49014755013
ART=16633792142
ZIP='ddd5d7207d214ec9c53fd6a494a0c9a981ea0cc240eea8cec06d751e69fa1d5a'
TAR='5e1f3b18badbf1ce606f3991a4280eba79a1c9619b006ef514ba95d2b57ef21e'
COVER='assets/event-covers/1002495545_15_40r2.jpg'
EVENT='evento/index.html'
P='release/malokas-capa/'
AFTER={EVENT:'9811621dab4a5dfab00443b209f6642a0539c8598333ba070c59bedebdc0bc81','checkout/index.html':'9fa6ab81c6e9a2ab65a305d0f4170ab36614d1afb014c746316069fc7c78c2f7','eventos-v2/index.html':'148c16e9bf725d27895d8b4b771a2bf8ac8d21a151aa0d5e3af2f185323d6c93',COVER:'a24e5eda4ad12fb7dca8a0ef70757b3923afaa04fbc452b64389647e1a44a685'}
BEFORE={EVENT:'06c54d0cf3687da7dfabc94dfa8b480ed5e542930db66ff7ade53e59a363e6fd','checkout/index.html':'e4a5a17d36433fdb4414d372de18ea46a548304aaacfe2b443e181b91c71f7bc','eventos-v2/index.html':'f3461002a0fe1a4a92bb6c1eaba00c07a431458cf19f25c11bdfe4ab42172791'}
CHANGES=set(AFTER)|{P+'guard.py',P+'evento.patch','.github/workflows/ct-malokas-capa-exata.yml'}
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
        try:get('https://cariocaticket.com.br/'+COVER+'?ct-capa='+str(time.time_ns()),args)
        except urllib.error.HTTPError as e:require(e.code==404,'unexpected cover response')
        else:raise SystemExit('cover already live: do not redeploy')
        latest=json.loads(api('/deployments?environment=github-pages&per_page=3'))
        while latest and latest[0].get('id')!=8500623812:
            d=latest.pop(0)
            require(d.get('sha')==os.environ.get('GITHUB_SHA') and d.get('ref')=='main','concurrent Pages deployment')
            info=json.loads(api('/deployments/'+str(int(d['id']))+'/statuses?per_page=1'))
            require(not info or info[0].get('state') in {'pending','queued','in_progress'},'this revision was already attempted')
        require(latest and latest[0].get('id')==8500623812 and latest[0].get('sha')==BASE,'Pages deployment changed')
        statuses=json.loads(api('/deployments/8500623812/statuses?per_page=1'))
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
    require(all(before.get(p)==h for p,h in BEFORE.items()) and COVER not in before and 'assets/event-covers' not in before,'artifact preimage')
    updates={p:(root/p).read_bytes() for p in AFTER if p!=EVENT}
    with tarfile.open(fileobj=io.BytesIO(source)) as t, tempfile.TemporaryDirectory() as tmp:
        d=Path(tmp)
        (d/'event.html').write_bytes(t.extractfile('./'+EVENT).read())
        subprocess.run(['patch','--batch','--fuzz=0','event.html','-i',str(root/P/'evento.patch')],cwd=d,check=True)
        updates[EVENT]=(d/'event.html').read_bytes()
    require(all(sha(updates[p])==h for p,h in AFTER.items()),'candidate bytes')
    out=io.BytesIO()
    with tarfile.open(fileobj=io.BytesIO(source)) as src, tarfile.open(fileobj=out,mode='w') as dst:
        for m in src:
            p=m.name.removeprefix('./')
            if p in updates and p!=COVER:
                require(m.isfile(),'replacement is not regular')
                data=updates[p]; entry=copy.copy(m); entry.size=len(data)
                dst.addfile(entry,io.BytesIO(data))
            else:
                dst.addfile(m,src.extractfile(m) if m.isfile() else None)
        d=tarfile.TarInfo('./assets/event-covers');d.mode=0o755;d.type=tarfile.DIRTYPE;dst.addfile(d)
        c=tarfile.TarInfo('./'+COVER);c.mode=0o644;c.size=len(updates[COVER]);dst.addfile(c,io.BytesIO(updates[COVER]))
    data=out.getvalue()
    with tarfile.open(fileobj=io.BytesIO(data)) as t: after=members(t)
    require({p for p in before.keys()|after.keys() if before.get(p)!=after.get(p)}==set(AFTER)|{'assets/event-covers'},'unexpected output scope')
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
    print('OK: escopo exato da capa Malokas.')
if __name__=='__main__':main()
