"""Release only category and genre presentation, preserving every other published byte."""
import hashlib, io, json, os, pathlib, re, subprocess, sys, tarfile, urllib.error
import urllib.parse, urllib.request, zipfile, tempfile, copy

repo = 'tudoparasuafestape-dot/carioca-ticket-site'
base = '1b0bafe8f41d8844284caf85045915f5a50f0a25'

base_artifact = 15762490852
base_run = 47178345108
base_zip_sha = '77f84a363b17198edcb2db33ea2ed0d0737432d0c2910f1c512429e37f241592'
base_zip_size = 64389258
origin = 'https://cariocaticket.com.br'
scope = 'PUBLICAR_SO_CLASSIFICACAO_CATALOGO'
wf = '.github/workflows/ct-catalogo-taxonomia-exact.yml'
here = 'release/catalogo-taxonomia/guard.py'
targets = {'assets/ct-taxonomia.js': (None, 'f9b6dca06d305003b46179ee8f8d81ce65a1d018beab297977c9df3bbd94e241', 'f9b6dca06d305003b46179ee8f8d81ce65a1d018beab297977c9df3bbd94e241'), 'assets/home-controls.js': ('945614e15fe48e16c0c196e2408bb40cb2c265926a017c8ef660fe18e583e618', 'c602aa405002bf4457523fd369f5977ace00707068f802dcf6c6135a68e9655c', 'c602aa405002bf4457523fd369f5977ace00707068f802dcf6c6135a68e9655c'), 'assets/home-i18n.js': ('43763d196d5039819e2ade47b4e32dde43988cca91644d16441af54390b15109', 'da93ef0c40d20cabf7507fe6af212557840c540606da3569ae9fefc632f47ab4', 'f46a9ddba2cad32451e556707a9fdaf612f3993daa34df26d3ef4ad971851a3f'), 'assets/public-event-catalog.js': ('2477023d03212ff4ab00395fd3a6d5af74cb50b70e6d2fabe0b6ddf1101ba838', '53811d7fde94f6fef5ebbf6ed0a609856faf53fbef21abfa8ebdeb741f8f827a', '3180b6a2d111d04167591c0d6223182898413ca79e30b89c056e3ef1d6790322'), 'evento-v2/index.html': ('ae2bcd5c46a0336204ddfa29c7eff456c868f9dad4bdf6a60ab21e229a6518a5', '7584c07f953a9cfb6f7485adf11edaa7040d3fda87f3039031a6a6a7ee926b15', '7584c07f953a9cfb6f7485adf11edaa7040d3fda87f3039031a6a6a7ee926b15'), 'evento/index.html': ('a3b75683d422cb80b898a725ad4f74a542e0c60da45103ad484eff8b7b4e5dec', '40961bcf93542ae226931fce0fdac840b36924b847cf0a7b462cc65766507668', '40961bcf93542ae226931fce0fdac840b36924b847cf0a7b462cc65766507668'), 'eventos-v2/index.html': ('984e71b0652745ba58dd27b316f1264558aaec5a0bcb2e1d19efd2308d8d0ae0', '830764f262a50fcaf0c15d7d5c4a70117d38beda9ca703b673d693ca44bb76db', '830764f262a50fcaf0c15d7d5c4a70117d38beda9ca703b673d693ca44bb76db'), 'index.html': ('56c226864a62d9b4353bb844ae4f7937cf6ee6bb58a4e19d4dcc27e0f8a1f442', 'c81460dcbfe56358cfc05e3e682713c24e96bf41914258923b3fab3bc8f7989e', '07e6e3d7bc97dbbb533388ece8a44bbfddde818d8f37647b81b7f7878ed2681d')}
special = ['assets/home-i18n.js', 'assets/public-event-catalog.js', 'index.html']
overlay = 'release/catalogo-taxonomia/overlay.patch'
overlay_sha = 'a19f45015f4fec55050710c4f9824cc5ff2f2fae1269d178e3fd26bd7dc5e8a8'
protected = {'/checkout/':'checkout/index.html','/checkout-v2/':'checkout-v2/index.html',
    '/produtor/':'produtor/index.html','/produtor-v2/':'produtor-v2/index.html',
    '/backoffice/eventos/':'backoffice/eventos/index.html'}
def route_for(name):
    if name=='index.html': return '/'
    return '/'+(name[:-len('index.html')] if name.endswith('/index.html') else name)

def check(value,message):
    if not value: raise RuntimeError(message)
def sh(data):
    return hashlib.sha256(data).hexdigest()
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
def request(url,headers=None,max_bytes=4_200_000):
    rq=urllib.request.Request(url,headers=headers or {},method='GET')
    with urllib.request.build_opener(NoRedirect).open(rq,timeout=30) as r:
        data=r.read(max_bytes+1)
        check(r.status==200 and len(data)<=max_bytes,'unexpected HTTP response')
        return data,r.headers.get_content_type()
def api(path):
    check(path.startswith('/') and not path.startswith('//') and '..' not in path,'GitHub read path')
    return json.loads(request('https://api.github.com/repos/'+repo+path,
          {'Authorization':'Bearer '+os.environ['GH_TOKEN'],'Accept':'application/vnd.github+json',
           'X-GitHub-Api-Version':'2022-11-28'})[0])
def archive(artifact):
    try:
        return request('https://api.github.com/repos/'+repo+'/actions/artifacts/'+str(artifact)+'/zip',
            {'Authorization':'Bearer '+os.environ['GH_TOKEN']},70_000_000)[0]
    except urllib.error.HTTPError as e:
        check(e.code==302,'artifact acquisition')
        target=e.headers.get('Location','')
        u=urllib.parse.urlsplit(target)
        check(u.scheme=='https' and u.hostname and not u.username and not u.password and
              not u.fragment and u.port is None and (u.hostname.endswith('.blob.core.windows.net') or
              u.hostname.endswith('.githubusercontent.com')),'unsafe artifact redirect')
        return request(target,None,70_000_000)[0]
def tar_from_zip(z):
    with zipfile.ZipFile(io.BytesIO(z)) as f:
        check(f.namelist()==['artifact.tar'] and f.getinfo('artifact.tar').file_size<70_000_000,'archive content')
        return f.read('artifact.tar')
def readtar(blob):
    values={}
    with tarfile.open(fileobj=io.BytesIO(blob),mode='r:') as tf:
        for m in tf:
            check(m.name not in values and (m.isfile() or m.isdir()),'unexpected archive member')
            values[m.name]=(m,tf.extractfile(m).read() if m.isfile() else None)
    return values
def baseline():
    a=api('/actions/artifacts/'+str(base_artifact))
    w=a.get('workflow_run') or {}
    check(a.get('name')=='github-pages' and not a.get('expired') and
          a.get('digest')=='sha256:'+base_zip_sha and a.get('size_in_bytes')==base_zip_size and
          w.get('id')==base_run and w.get('head_sha')==base and w.get('head_branch')=='main','baseline provenance')
    z=archive(base_artifact)
    check(len(z)==base_zip_size and sh(z)==base_zip_sha,'baseline hash')
    return readtar(tar_from_zip(z))
def context():
    e=os.environ; sha=e['GITHUB_SHA']; run=e['GITHUB_RUN_ID']
    check(re.fullmatch(r'[a-f0-9]{40}',sha) and e['CT_REVIEWED_SHA']==sha and run.isdigit(),'reviewed identity')
    for k,v in {'GITHUB_REPOSITORY':repo,'GITHUB_REF':'refs/heads/main','GITHUB_EVENT_NAME':'workflow_dispatch',
                'GITHUB_RUN_ATTEMPT':'1','GITHUB_WORKFLOW_REF':repo+'/'+wf+'@refs/heads/main',
                'CT_RELEASE_SCOPE':scope}.items(): check(e.get(k)==v,'workflow context: '+k)
    return sha,run
def live(sha,run,post=False):
    check(api('/git/ref/heads/main').get('object',{}).get('sha')==sha,'main moved')
    p=api('/pages'); check(p.get('build_type')=='workflow' and p.get('cname')=='cariocaticket.com.br','Pages origin')
    for dep in api('/deployments?environment=github-pages&per_page=100'):
        state=api('/deployments/'+str(dep['id'])+'/statuses?per_page=1')
        check(state and isinstance(state,list),'deployment status')
        s=state[0]
        if post:
            check(dep.get('sha')==sha and s.get('state')=='success' and
                ('/actions/runs/'+run) in (s.get('log_url') or '') and
                s.get('environment_url') in [origin,origin+'/'],'release not recorded as active')
            return
        if dep.get('sha')==base:
            check(dep.get('sha')==base and s.get('state')=='success' and
                re.search(r'/actions/runs/'+str(base_run)+r'(?:/|$)', s.get('log_url') or '') and
                s.get('environment_url') in [origin,origin+'/'],'baseline not active')
            return
        check(dep.get('sha')==sha and s.get('state') in ['queued','pending','waiting','in_progress'] and
            ('/actions/runs/'+run) in (s.get('log_url') or ''),'another deployment may have moved the baseline')
    raise RuntimeError('missing active Pages deployment')
def current_public(entries,post=False):
    expected=dict(protected)
    expected.update({route_for(name):name for name, (old, new, git) in targets.items() if old or post})
    for route,name in expected.items():
        actual,mime=request(origin+route,{'Accept-Encoding':'identity','Cache-Control':'no-cache'},4_200_000)
        check(actual==entries['./'+name][1],'served bytes differ: '+route)
        if name.endswith('.js'): check(mime in ['application/javascript','text/javascript'],'module MIME: '+route)
        if name.endswith('.html'): check(mime=='text/html','HTML MIME: '+route)

def candidate(prior,output):
    names=subprocess.check_output(['git','diff','--name-only',base,'HEAD'],text=True).splitlines()
    checked_test='tests/home/home-stage1.spec.js'
    check(set(names)=={wf,here,overlay,checked_test,*targets},'files outside reviewed scope')
    check(sh(pathlib.Path(checked_test).read_bytes())=='4a281d5a8d0868000540505ad54b3268a9b1cded555af1fa20e3e4254f238902','translation test seal')
    patch=pathlib.Path(overlay).resolve()
    check(sh(patch.read_bytes())==overlay_sha,'overlay seal')
    desired={}
    for name,(old,new,git) in targets.items():
        payload=pathlib.Path(name).read_bytes()
        check(sh(payload)==git,'Git file differs: '+name)
        ref=prior.get('./'+name)
        check((ref is None if old is None else bool(ref and ref[0].isfile() and sh(ref[1])==old)),'baseline file differs: '+name)
        if name not in special:
            check(sh(payload)==new,'selected release file differs: '+name)
            desired['./'+name]=payload
    with tempfile.TemporaryDirectory(prefix='ct-overlay-') as stage:
        root=pathlib.Path(stage)
        for name in special:
            item=root/name;item.parent.mkdir(parents=True,exist_ok=True);item.write_bytes(prior['./'+name][1])
        subprocess.run(['git','apply','--check',str(patch)],cwd=root,check=True)
        subprocess.run(['git','apply',str(patch)],cwd=root,check=True)
        check({str(p.relative_to(root)) for p in root.rglob('*') if p.is_file()}==set(special),'overlay path drift')
        for name in special:
            value=(root/name).read_bytes();check(sh(value)==targets[name][1],'published overlay differs: '+name)
            desired['./'+name]=value
    additions=[name for name in desired if name not in prior]
    with tarfile.open(output,'x',format=tarfile.PAX_FORMAT) as tf:
        for item,(m,data) in prior.items():
            if item in desired:
                m=copy.copy(m);m.pax_headers={k:v for k,v in m.pax_headers.items() if k!='size'}
                data=desired[item];m.size=len(data)
            tf.addfile(m,io.BytesIO(data) if data is not None else None)
        for item in additions:
            m=tarfile.TarInfo(item);m.mode=0o644;m.size=len(desired[item]);tf.addfile(m,io.BytesIO(desired[item]))
    cand=readtar(pathlib.Path(output).read_bytes())
    check(list(cand)==list(prior)+additions,'extra or missing paths')
    check(all(cand[name][1]==data for name,(_,data) in prior.items() if name not in desired),'unrelated bytes changed')
    check(all(cand[name][1]==data for name,data in desired.items()),'target bytes differ')
    return cand

if __name__=='__main__':
    cmd,dest=sys.argv[1:3];sha,run=context();out=pathlib.Path(dest)
    if cmd in ('prepare','inspect'):
        live(sha,run);prior=baseline();current_public(prior)
        out.mkdir(parents=True,exist_ok=False)
        result=candidate(prior,out/'artifact.tar')
    elif cmd=='recheck':
        live(sha,run);prior=baseline();current_public(prior)
        artifact=int(os.environ['CT_UPLOADED_ARTIFACT'])
        m=api('/actions/artifacts/'+str(artifact));w=m.get('workflow_run') or {}
        check(m.get('name')=='github-pages' and w.get('head_sha')==sha and str(w.get('id'))==run,'new artifact provenance')
        z=archive(artifact);check(m.get('digest')=='sha256:'+sh(z),'new artifact ZIP hash')
        check(tar_from_zip(z)==(out/'artifact.tar').read_bytes(),'uploaded archive differs')
        live(sha,run)
    elif cmd=='post':
        live(sha,run,True);prior=baseline();out.mkdir(parents=True,exist_ok=False)
        result=candidate(prior,out/'artifact.tar')
        current_public(result,True)
    else:raise RuntimeError('unknown stage')
    print('Verified: only taxonomy HTML and presentation modules changed; checkout and other bytes preserved.')
