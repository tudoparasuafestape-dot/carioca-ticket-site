"""Add only the reviewed dormant Master pilot page to live Pages."""
import hashlib, io, json, os, pathlib, re, subprocess, sys, tarfile, urllib.error
import urllib.parse, urllib.request, zipfile

repo = 'tudoparasuafestape-dot/carioca-ticket-site'
base = '7e0ce8bd678c8ff97b286c87488f1690eec69912'

base_artifact = 15235889943
base_run = 46079186719
failed_attempt_sha = '26fb94ba6590e54a478a9d9c8656d979010882f4'
failed_attempt_run = '46610407152'
base_zip_sha = 'da1566a63990d5d046f74a5307ea3aa4e66bf0670fd565b0316093e7460eb2cf'
base_zip_size = 64338058
origin = 'https://cariocaticket.com.br'
scope = 'PUBLICAR_SO_TELA_MASTER_INATIVA'
wf = '.github/workflows/ct-master-pilot-dormant-exact.yml'
here = 'release/master-pilot-dormant/guard.py'
added = 'backoffice/fechamento-piloto/index.html'
expected_hash = 'c75e66188f36c3728337bc736c048b6fc1dfeaa32569b271ad76035bcd352521'
unmodified = {'/':'index.html', '/evento/':'evento/index.html',
              '/checkout/':'checkout/index.html','/checkout-v2/':'checkout-v2/index.html',
              '/assets/public-event-catalog.js':'assets/public-event-catalog.js',
              '/produtor/':'produtor/index.html', '/backoffice/':'backoffice/index.html'}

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
        if dep.get('sha')==failed_attempt_sha:
            check(s.get('state') in ['failure','error'] and
                re.search(r'/actions/runs/'+failed_attempt_run+r'(?:/|$)',s.get('log_url') or ''),
                'failed attempt cannot be verified as terminal')
            continue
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
    if post:
        expected['/backoffice/fechamento-piloto/']=added
    else:
        try:
            request(origin+'/backoffice/fechamento-piloto/')
            raise RuntimeError('route already exists')
        except urllib.error.HTTPError as e:
            check(e.code==404,'target absence not proved')
    for route,name in expected.items():
        actual,mime=request(origin+route,{'Accept-Encoding':'identity','Cache-Control':'no-cache'},4_200_000)
        check(actual==entries['./'+name][1],'served bytes differ: '+route)
        if name.endswith('.js'): check(mime in ['application/javascript','text/javascript'],'module MIME: '+route)
        if name.endswith('.html'): check(mime=='text/html','HTML MIME: '+route)

def candidate(prior,output):
    names=subprocess.check_output(['git','diff','--name-only',base,'HEAD'],text=True).splitlines()
    check(set(names)=={wf,here,added},'files outside reviewed scope')
    retry_diff=subprocess.check_output(['git','diff','--name-only',failed_attempt_sha,'HEAD'],text=True).splitlines()
    check(retry_diff==[here],'retry changes beyond packaging guard')
    desired=pathlib.Path(added).read_bytes()
    check(sh(desired)==expected_hash,'candidate payload hash')
    target='./'+added
    folder=target.rsplit('/',1)[0]
    parent=folder.rsplit('/',1)[0]
    check(target not in prior and folder not in prior,'baseline already contains target')
    check(parent in prior and prior[parent][0].isdir(),'existing Backoffice directory absent')
    with tarfile.open(output,'x',format=tarfile.PAX_FORMAT) as tf:
        for item,(m,data) in prior.items():
            tf.addfile(m,io.BytesIO(data) if data is not None else None)
        directory=tarfile.TarInfo(folder);directory.type=tarfile.DIRTYPE;directory.mode=0o755
        tf.addfile(directory)
        m=tarfile.TarInfo(target);m.size=len(desired);m.mode=0o644
        tf.addfile(m,io.BytesIO(desired))
    cand=readtar(pathlib.Path(output).read_bytes())
    check(set(cand)==set(prior)|{target,folder} and cand[folder][0].isdir(),'extra or missing paths')
    check(all(cand[name][1]==data for name,(_,data) in prior.items()),'unrelated bytes changed')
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
    print('Verified: isolated Master pilot shell only; existing public and operational files unchanged.')
