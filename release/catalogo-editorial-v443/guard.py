"""Pages only: GET-only guard, no checkout/RPC/Asaas, six fixed files."""
import hashlib,io,json,os,re,subprocess,sys,tarfile,tempfile,urllib.error,urllib.parse,urllib.request,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parent
M=json.loads((ROOT/'seal.json').read_text())
S=M['site']
REPO='tudoparasuafestape-dot/carioca-ticket-site'
BASE='https://cariocaticket.com.br'
BASE_RUN=47736400624
BASE_ID=16024545703
BASE_MAIN='fd89ee2131c136d17238452ddc36ffa1e93a611e'
EXPECTED={'index.html','assets/home-event-rail.js','assets/public-event-catalog.js','backoffice/eventos/index.html','evento/index.html','evento-v2/index.html'}
READ_ONLY={'checkout/index.html','checkout-v2/index.html'}
hash_=lambda b:hashlib.sha256(b).hexdigest()
def must(ok, msg):
    if not ok: raise SystemExit(msg)
def members(blob):
    with tarfile.open(fileobj=io.BytesIO(blob)) as t:
        entries={}
        for m in t:
            n=m.name.removeprefix('./')
            must(not n.startswith('/') and '..' not in n.split('/') and (m.isfile() or m.isdir()),'unsafe archive')
            if m.isfile():
                must(n not in entries,'duplicate archive member')
                entries[n]=hash_(t.extractfile(m).read())
    return entries
def archive(zipbytes,temp):
    must(set(S)==EXPECTED,'unexpected file scope')
    must(hash_(zipbytes)==M['site_base_artifact']['zip_sha256'],'rollback ZIP digest')
    must(hash_((ROOT/'site.patch').read_bytes())==M['site_patch_sha256'],'patch digest')
    with zipfile.ZipFile(io.BytesIO(zipbytes)) as z:
        must(z.namelist()==['artifact.tar'],'unexpected ZIP member'); old=z.read('artifact.tar')
    must(hash_(old)==M['archive_before'],'rollback TAR digest')
    before=members(old)
    with tarfile.open(fileobj=io.BytesIO(old)) as z:
        for f in z:
            n=f.name.removeprefix('./')
            if n not in S: continue
            a=temp/n; a.parent.mkdir(parents=True,exist_ok=True); a.write_bytes(z.extractfile(f).read())
            must(hash_(a.read_bytes())==S[n]['before'],'before hash '+n)
    for args in (['--check'],[]):
        subprocess.run(['git','apply',*args,str(ROOT/'site.patch')],cwd=temp,check=True)
    for n in EXPECTED:
        must(hash_((temp/n).read_bytes())==S[n]['after'],'after hash '+n)
    out=io.BytesIO()
    with tarfile.open(fileobj=io.BytesIO(old)) as src,tarfile.open(fileobj=out,mode='w') as dst:
        for f in src:
            if f.isdir():dst.addfile(f);continue
            n=f.name.removeprefix('./')
            b=(temp/n).read_bytes() if n in S else src.extractfile(f).read()
            f.size=len(b); dst.addfile(f,io.BytesIO(b))
    new=out.getvalue(); after=members(new)
    must(hash_(new)==M['archive_after'],'candidate TAR digest')
    must(before.keys()==after.keys() and {k for k in before if before[k]!=after[k]}==EXPECTED,'unexpected changed files')
    return old,new,before,after
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
def fetch(url,headers,limit):
    req=urllib.request.Request(url,headers=headers,method='GET')
    with urllib.request.build_opener(NoRedirect).open(req,timeout=30) as r:
        b=r.read(limit+1);must(r.status==200 and len(b)<=limit,'unexpected HTTP response')
        return b
def get_api(path,limit=4_000_000):
    return fetch('https://api.github.com/repos/'+REPO+path,{'Authorization':'Bearer '+os.environ['GH_TOKEN'],'Accept':'application/vnd.github+json'},limit)
def artifact():
    a=json.loads(get_api('/actions/artifacts/'+str(BASE_ID)))
    w=a.get('workflow_run') or {}
    must(a.get('expired') is False and a.get('id')==BASE_ID and a.get('name')=='github-pages' and w.get('id')==BASE_RUN and w.get('head_sha')==BASE_MAIN and w.get('head_branch')=='main','rollback artifact provenance')
    try: return get_api('/actions/artifacts/'+str(BASE_ID)+'/zip',70_000_000)
    except urllib.error.HTTPError as e:
        u=urllib.parse.urlsplit(e.headers.get('Location',''))
        must(e.code==302 and u.scheme=='https' and u.hostname and u.port is None and not u.username and not u.password and not u.fragment and (u.hostname.endswith('.blob.core.windows.net') or u.hostname.endswith('.githubusercontent.com')),'artifact download redirect')
        return fetch(u.geturl(),{},70_000_000)
def origin_path(name):
    return '/'+name.removesuffix('index.html') if name.endswith('index.html') else '/'+name
def assert_live(expected):
    for name in sorted(EXPECTED|READ_ONLY):
        # HTML/JS are read as static bytes only; no checkout is executed.
        b=fetch(BASE+origin_path(name),{'Cache-Control':'no-cache','Accept-Encoding':'identity'},4_000_000)
        must(hash_(b)==expected[name],'served bytes mismatch: '+origin_path(name))
def assert_identity():
    ref=os.environ.get('CT_REVIEWED_SHA','')
    must(re.fullmatch('[0-9a-f]{40}',ref) and os.environ.get('GITHUB_SHA')==ref and os.environ.get('GITHUB_REPOSITORY')==REPO and os.environ.get('GITHUB_REF')=='refs/heads/main' and os.environ.get('GITHUB_RUN_ATTEMPT')=='1' and os.environ.get('GITHUB_EVENT_NAME')=='workflow_dispatch','workflow identity mismatch')
    must(json.loads(get_api('/git/ref/heads/main')).get('object',{}).get('sha')==ref,'main changed')
    cfg=json.loads(get_api('/pages'))
    must(cfg.get('build_type')=='workflow' and cfg.get('cname')=='cariocaticket.com.br','Pages configuration mismatch')
def run():
    op,act,out=sys.argv[1:]
    must(op in {'inspect','prepare','verify'} and act in {'promote','rollback'},'operation invalid')
    assert_identity()
    expect='PUBLICAR_SO_CATALOGO_EDITORIAL' if act=='promote' else 'REVERTER_SO_CATALOGO_EDITORIAL'
    must(os.environ.get('CT_RELEASE_SCOPE')==expect,'acknowledgment mismatch')
    with tempfile.TemporaryDirectory() as d:
        old,new,before,after=archive(artifact(),Path(d))
    assert_live((before if act=='promote' else after) if op!='verify' else (after if act=='promote' else before))
    if op=='prepare':
        p=Path(out);p.mkdir(parents=True,exist_ok=True);(p/'artifact.tar').write_bytes(new if act=='promote' else old)
    assert_identity()
    print('OK: seis arquivos autorizados, checkouts inalterados, arquivo de reversão conferido.')
if __name__=='__main__':run()
