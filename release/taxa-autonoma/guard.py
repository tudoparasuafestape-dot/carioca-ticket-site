"""Release only the four reviewed fee control files."""
import hashlib, io, json, os, pathlib, re, subprocess, sys, tarfile, urllib.error
import urllib.parse, urllib.request, zipfile, tempfile, copy

repo = 'tudoparasuafestape-dot/carioca-ticket-site'
base = '367cec196cd74dacedd372b5107a1a0fbfaae17a'

base_artifact = 15958367206
base_run = 47581396215
base_zip_sha = '864cfc003393e2a219e698d6ecd5b6084d7a66a07cf78f9968177c2dbc58cd41'
base_zip_size = 64409738
origin = 'https://cariocaticket.com.br'
scope = 'PUBLICAR_CONTROLE_TAXA_SEM_ATIVAR'
wf = '.github/workflows/ct-taxa-autonoma-exact.yml'
here = 'release/taxa-autonoma/guard.py'
targets = {'backoffice/politicas-comerciais/index.html': ('3f80120b8cb12dcaa782423ec50f6739598c1a61a1275dfaa8381e916e368453', '44d14817ae08911175e660ab8c8d0ae8b6a43170b4107c98be46a189704376cd'), 'produtor/politica-comercial/index.html': ('e31e0e5a3ff104e03a89813ee7659f390b779ca1147869c972686abcbb9128c8', 'df2e6a21492eb9063e90ae7eb4c61cc3cb7a5116c3dedbb60b1bb6aefe356ee7'), 'checkout/index.html': ('e3543e71ff75ba7ecacf3406c826740972930395e80fdefa944f4ef7e052ec34', 'e4a5a17d36433fdb4414d372de18ea46a548304aaacfe2b443e181b91c71f7bc'), 'assets/checkout-commercial-policy.js': ('3ae8d4c966ffbfbf56ea26b3c8bbdda1b934ef14e02a2574fc8af64bb2fdbe03', 'b1dab60eab4e36d8f70ea878d484839e26100266edc221fe53c3d2a7ea802bc1')}
protected = {
    '/':'index.html','/checkout/':'checkout/index.html','/checkout-v2/':'checkout-v2/index.html',
    '/evento/':'evento/index.html','/eventos-v2/':'eventos-v2/index.html','/produtor-v2/':'produtor-v2/index.html',
    '/backoffice/politicas-comerciais/':'backoffice/politicas-comerciais/index.html',
    '/produtor/politica-comercial/':'produtor/politica-comercial/index.html',
    '/assets/checkout-commercial-policy.js':'assets/checkout-commercial-policy.js',
}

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
    for route,name in protected.items():
        actual,mime=request(origin+route,{'Accept-Encoding':'identity','Cache-Control':'no-cache'},4_200_000)
        check(actual==entries['./'+name][1],'served bytes differ: '+route)
        check(mime=='text/html' if name.endswith('.html') else mime in ('application/javascript','text/javascript','application/x-javascript'),'MIME: '+route)

def candidate(prior,output):
    names=subprocess.check_output(['git','diff','--name-only',base,'HEAD'],text=True).splitlines()
    check(set(names)=={wf,here,'tests/politica-comercial.contract.mjs',*targets},'files outside reviewed scope')
    return seal(prior,output,{p:pathlib.Path(p).read_bytes() for p in targets})

def seal(prior,output,payloads):
    replacements={}
    for path,(before,after) in targets.items():
        name='./'+path
        check(name in prior and prior[name][0].isfile() and sh(prior[name][1])==before,'baseline differs: '+path)
        check(sh(payloads[path])==after,'candidate differs: '+path)
        replacements[name]=payloads[path]
    with tarfile.open(output,'x',format=tarfile.PAX_FORMAT) as tf:
        for name,(m,data) in prior.items():
            if name in replacements:
                m=copy.copy(m);m.pax_headers={k:v for k,v in m.pax_headers.items() if k!='size'}
                data=replacements[name];m.size=len(data)
            tf.addfile(m,io.BytesIO(data) if data is not None else None)
    cand=readtar(pathlib.Path(output).read_bytes())
    check(list(cand)==list(prior),'extra or missing paths')
    check(all(cand[name][1]==replacements.get(name,data) for name,(_,data) in prior.items()),'sealed bytes differ')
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
    print('Verified: only fee control files changed; all other published bytes preserved.')
