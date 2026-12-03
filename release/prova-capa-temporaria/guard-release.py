"""Temporary static proof: preserve the exact active Pages artifact."""
from guard_overlay import apply_overlay, verify_remove
import hashlib, io, json, os, pathlib, re, subprocess, sys, tarfile, urllib.error
import urllib.parse, urllib.request, zipfile

repo = 'tudoparasuafestape-dot/carioca-ticket-site'
base = 'ea740635bc8a1730b362fc921d6d0e8a126db5d2'

base_artifact = 15595210159
base_run = 46861838759
base_zip_sha = '8d9f301cc737289a49e3683d9d35c1ef7a0b079870a6db63fba8450b4081434e'
base_zip_size = 64368778
origin = 'https://cariocaticket.com.br'
scope = 'APENAS_PROVA_TEMPORARIA_CAPA_FICTICIA'
wf = '.github/workflows/ct-prova-capa-temporaria.yml'
here = 'release/prova-capa-temporaria/guard-release.py'
added = 'release/prova-capa-temporaria/index.html'
phase = os.environ.get('CT_PHASE')
overlay_route = '/diagnostico/capa-qa/'
unmodified = {'/':'index.html', '/evento/':'evento/index.html',
              '/checkout/':'checkout/index.html','/checkout-v2/':'checkout-v2/index.html',
              '/assets/public-event-catalog.js':'assets/public-event-catalog.js',
              '/produtor/':'produtor/index.html','/produtor-v2/':'produtor-v2/index.html',
              '/produtor/diagnostico-sessao/':'produtor/diagnostico-sessao/index.html',
              '/produtor/diagnostico-financeiro-sessao/':'produtor/diagnostico-financeiro-sessao/index.html',
              '/eventos-v2/':'eventos-v2/index.html',
              '/produtor/fechamento-piloto/':'produtor/fechamento-piloto/index.html', '/backoffice/':'backoffice/index.html',
              '/backoffice/fechamento-piloto/':'backoffice/fechamento-piloto/index.html'}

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
    return tar_from_zip(z)
def context():
    e=os.environ; sha=e['GITHUB_SHA']; run=e['GITHUB_RUN_ID']
    check(re.fullmatch(r'[a-f0-9]{40}',sha) and e['CT_REVIEWED_SHA']==sha and run.isdigit(),'reviewed identity')
    for k,v in {'GITHUB_REPOSITORY':repo,'GITHUB_REF':'refs/heads/main','GITHUB_EVENT_NAME':'workflow_dispatch',
                'GITHUB_RUN_ATTEMPT':'1','GITHUB_WORKFLOW_REF':repo+'/'+wf+'@refs/heads/main',
                'CT_RELEASE_SCOPE':scope}.items(): check(e.get(k)==v,'workflow context: '+k)
    check(phase in ['adicionar','retirar'],'unsupported phase')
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
        if phase=='adicionar' and dep.get('sha')==base:
            check(s.get('state')=='success' and
                re.search(r'/actions/runs/'+str(base_run)+r'(?:/|$)', s.get('log_url') or '') and
                s.get('environment_url') in [origin,origin+'/'],'baseline not active')
            return None
        if phase=='retirar' and dep.get('sha')==sha and s.get('state')=='success':
            active=re.search(r'/actions/runs/(\d+)(?:/|$)',s.get('log_url') or '')
            check(active and s.get('environment_url') in [origin,origin+'/'],'fixture ancestry missing')
            run_id=active.group(1)
            prior=api('/actions/runs/'+run_id)
            check(prior.get('path')==wf and prior.get('head_sha')==sha,'wrong prior run')
            files=api('/actions/runs/'+run_id+'/artifacts?name=github-pages').get('artifacts',[])
            check(len(files)==1 and not files[0].get('expired'),'missing active fixture artifact')
            z=archive(files[0]['id'])
            check(files[0].get('digest')=='sha256:'+sh(z),'fixture artifact ZIP hash')
            return tar_from_zip(z)
        check(dep.get('sha')==sha and s.get('state') in ['queued','pending','waiting','in_progress'] and
            ('/actions/runs/'+run) in (s.get('log_url') or ''),'another deployment may have moved the baseline')
    raise RuntimeError('missing active Pages deployment')
def current_public(entries,post=False):
    expected=dict(unmodified)
    if phase=='adicionar' and post: expected[overlay_route]='diagnostico/capa-qa/index.html'
    for route,name in expected.items():
        actual,mime=request(origin+route,{'Accept-Encoding':'identity','Cache-Control':'no-cache'},4_200_000)
        check(actual==entries['./'+name][1],'served bytes differ: '+route)
        if name.endswith('.js'): check(mime in ['application/javascript','text/javascript'],'module MIME: '+route)
        if name.endswith('.html'): check(mime=='text/html','HTML MIME: '+route)

def candidate(prior,output,active):
    names=subprocess.check_output(['git','diff','--name-only',base,'HEAD'],text=True).splitlines()
    allowed={wf,here,added,'release/prova-capa-temporaria/guard_overlay.py'}
    check(set(names)==allowed,'files outside reviewed scope')
    desired=pathlib.Path(added).read_bytes()
    digest=sh(desired)
    check(digest=='44210245c734ea9bb00d57e9ca681d0b58554e60dd79f39f732eb21938ca9771','reviewed fixture digest')
    if phase=='adicionar':
        payload=apply_overlay(prior,desired,digest)
    else:
        check(active is not None,'fixture is not active')
        payload=verify_remove(active,prior,desired,digest)
    with pathlib.Path(output).open('xb') as f:
        f.write(payload)
    return readtar(payload)

def ensure_route_absent():
    try:
        request(origin+overlay_route,{'Cache-Control':'no-cache'})
    except urllib.error.HTTPError as e:
        check(e.code in [404,410],'unexpected fixture URL response')
        return
    raise RuntimeError('Fixture page still served')

if __name__=='__main__':
    cmd,dest=sys.argv[1:3];sha,run=context();out=pathlib.Path(dest)
    if cmd in ('prepare','inspect'):
        active=live(sha,run);prior=baseline();current_public(readtar(prior))
        if phase=='adicionar': ensure_route_absent()
        out.mkdir(parents=True,exist_ok=False)
        candidate(prior,out/'artifact.tar',active)
    elif cmd=='recheck':
        active=live(sha,run);prior=baseline();current_public(readtar(prior))
        artifact=int(os.environ['CT_UPLOADED_ARTIFACT'])
        m=api('/actions/artifacts/'+str(artifact));w=m.get('workflow_run') or {}
        check(m.get('name')=='github-pages' and w.get('head_sha')==sha and str(w.get('id'))==run,'new artifact provenance')
        z=archive(artifact);check(m.get('digest')=='sha256:'+sh(z),'new artifact ZIP hash')
        check(tar_from_zip(z)==(out/'artifact.tar').read_bytes(),'uploaded archive differs')
        live(sha,run)
    elif cmd=='post':
        live(sha,run,True);prior=baseline()
        if phase=='adicionar':
            desired=pathlib.Path(added).read_bytes()
            current_public(readtar(apply_overlay(prior,desired,sh(desired))),True)
        else:
            current_public(readtar(prior),True)
            ensure_route_absent()
    else:raise RuntimeError('unknown stage')
    print('Only temporary fixture route in scope; existing live site surfaces verified.')
