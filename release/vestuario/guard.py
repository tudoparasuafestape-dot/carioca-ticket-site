"""Release only optional garment size, preserving every other published byte."""
import hashlib, io, json, os, pathlib, re, subprocess, sys, tarfile, urllib.error
import urllib.parse, urllib.request, zipfile, tempfile, copy

repo = 'tudoparasuafestape-dot/carioca-ticket-site'
base = '9beba5eb3984e79c72a173e6e902d6caf7448ea5'

base_artifact = 15926196886
base_run = 47504282468
base_zip_sha = '7d3593d7a2457af3cac891b1ade4b8f1d723ca8f92de1f8836ebd89e57b00d57'
base_zip_size = 64409738
origin = 'https://cariocaticket.com.br'
scope = 'PUBLICAR_SO_TAMANHO_VESTUARIO'
wf = '.github/workflows/ct-vestuario-exact.yml'
here = 'release/vestuario/guard.py'
targets = {'produtor/ingressos/index.html': ('aab2b206865b793fccdef94acf51794fa51e888d705751d2c02cb3c8e0be61ce', 'ada9b00ea4c50073585eb0dd8704cc5843bf3d4bc2b29d0b3242694f09a76254', 'ada9b00ea4c50073585eb0dd8704cc5843bf3d4bc2b29d0b3242694f09a76254'), 'checkout/index.html': ('e3543e71ff75ba7ecacf3406c826740972930395e80fdefa944f4ef7e052ec34', '906151dcf8b8dc65259186c4776e5d1efea3ac1c614eac636903d35d39809f9f', '906151dcf8b8dc65259186c4776e5d1efea3ac1c614eac636903d35d39809f9f'), 'checkout-v2/index.html': ('1a69e77332d6c0fc3652dd33f6672080e7f0752bd50f3a5f1e338c4abb22c42a', '59d2a0a6588d345ef7f5ad5a79ed14256294a9c45f5c43d2afae858e5632a956', '59d2a0a6588d345ef7f5ad5a79ed14256294a9c45f5c43d2afae858e5632a956'), 'consulta/index.html': ('3d1a68ab41aeba2bcdfd2908747bfe820b0fb1001b723047cad3998c2fe741cf', '683c6182d1f566de8b0f86a4fde0ba111ee7f4e34b09f08775270cc4e691d6bd', '683c6182d1f566de8b0f86a4fde0ba111ee7f4e34b09f08775270cc4e691d6bd'), 'ingresso/index.html': ('5e66158b037f7c5eaabfa03db86a6f417b60907a82a923477639d73fa6900da2', '50d5c31b91f66be15b437b54e076eb5bf396ee4df42ddea02c25f273e7db316c', '50d5c31b91f66be15b437b54e076eb5bf396ee4df42ddea02c25f273e7db316c')}
protected = {'/':'index.html','/eventos-v2/':'eventos-v2/index.html','/produtor/':'produtor/index.html','/produtor-v2/':'produtor-v2/index.html','/backoffice/eventos/':'backoffice/eventos/index.html'}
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
    check(set(names)=={wf,here,*targets},'files outside reviewed scope')
    desired={}
    for name,(old,new,git) in targets.items():
        payload=pathlib.Path(name).read_bytes()
        check(sh(payload)==git,'Git file differs: '+name)
        ref=prior.get('./'+name)
        check((ref is None if old is None else bool(ref and ref[0].isfile() and sh(ref[1])==old)),'baseline file differs: '+name)
        check(sh(payload)==new,'selected release file differs: '+name)
        desired['./'+name]=payload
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
    print('Verified: only optional garment-size HTML changed; the home, catalog and all other bytes were preserved.')
