"""Replace just the Portal V2 event catalog page in the live Pages artifact."""
import copy, hashlib, io, json, os, pathlib, re, subprocess, sys, tarfile, urllib.error
import urllib.parse, urllib.request, zipfile

repo = 'tudoparasuafestape-dot/carioca-ticket-site'
base = 'ab0e9ab93d386cdcfd86b6ac2bdf7ec448e05181'

base_artifact = 15559376431
base_run = 46786023728
base_zip_sha = '4b700f1c1870bac876b5d7d7abf2679293780155cb99eac0502250794a9c3530'
base_zip_size = 64358538
origin = 'https://cariocaticket.com.br'
scope = 'PUBLICAR_SO_LISTA_EVENTOS_PORTAL_V2'
wf = '.github/workflows/ct-produtor-v2-catalogo-exact.yml'
here = 'release/portal-v2-catalogo/guard.py'
added = 'produtor-v2/index.html'
expected_hash = '44b1c8a818b817ea6c965d0920ae4c6ddadedf61561271633143b3e3c97e5644'
unmodified = {'/':'index.html', '/evento/':'evento/index.html',
              '/checkout/':'checkout/index.html','/checkout-v2/':'checkout-v2/index.html',
              '/assets/public-event-catalog.js':'assets/public-event-catalog.js',
              '/produtor/':'produtor/index.html','/produtor-v2/':'produtor-v2/index.html',
              '/produtor/fechamento-piloto/':'produtor/fechamento-piloto/index.html',
              '/produtor/diagnostico-sessao/':'produtor/diagnostico-sessao/index.html', '/backoffice/':'backoffice/index.html',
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
    expected=dict(unmodified)
    for route,name in expected.items():
        actual,mime=request(origin+route,{'Accept-Encoding':'identity','Cache-Control':'no-cache'},4_200_000)
        check(actual==entries['./'+name][1],'served bytes differ: '+route)
        if name.endswith('.js'): check(mime in ['application/javascript','text/javascript'],'module MIME: '+route)
        if name.endswith('.html'): check(mime=='text/html','HTML MIME: '+route)

def candidate(prior,output):
    names=subprocess.check_output(['git','diff','--name-only',base,'HEAD'],text=True).splitlines()
    ci='.github/workflows/public-login-polish-isolated.yml'
    check(set(names)=={wf,here,added,ci},'files outside reviewed scope')
    old_ci=subprocess.check_output(['git','show',base+':'+ci])
    check(old_ci.count(b'runs-on: ubuntu-latest')==1 and
          pathlib.Path(ci).read_bytes()==old_ci.replace(b'runs-on: ubuntu-latest',b'runs-on: ubuntu-24.04',1),
          'CI change must only fix the runner')
    desired=pathlib.Path(added).read_bytes()
    check(sh(desired)==expected_hash,'candidate payload hash')
    target='./'+added
    check(len(prior)==654 and target in prior and prior[target][0].isfile(),'baseline members')
    old_hash=hashlib.sha1(b'blob '+str(len(prior[target][1])).encode()+b'\0'+prior[target][1]).hexdigest()
    check(old_hash=='2b86c78bf662662580c879243ebc83241a9c3a7d','baseline Portal V2 differs')
    check(added not in [wf,here] and desired!=prior[target][1],'unexpected target')
    with tarfile.open(output,'x',format=tarfile.PAX_FORMAT) as tf:
        for item,(m,data) in prior.items():
            if item==target:
                m=copy.copy(m)
                m.size=len(desired)
                data=desired
            tf.addfile(m,io.BytesIO(data) if data is not None else None)
    cand=readtar(pathlib.Path(output).read_bytes())
    check(list(cand)==list(prior),'extra or missing paths')
    check(all(cand[name][1]==data for name,(_,data) in prior.items() if name!=target),'unrelated bytes changed')
    check(cand[target][1]==desired,'target bytes changed')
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
    print('Verified: only the reviewed Portal V2 catalog page changed; remaining files unchanged.')
