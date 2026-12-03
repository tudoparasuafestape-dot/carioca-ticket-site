# Authorized static release: pin the current Pages archive and overlay only cover files.
import copy, hashlib, io, json, os, pathlib, re, subprocess, sys, tarfile, urllib.error
import urllib.parse, urllib.request, zipfile
repo = 'tudoparasuafestape-dot/carioca-ticket-site'
base = 'edb85048f8792ab55a1f9e2db84e2f87040f283c'
base_artifact = 15675707572
base_run = 47013022265
base_zip_sha = '0b6737334485e13b757a4f8d8d36ecf53a83ff282bff5ece6bcebdb838f583a7'
base_zip_size = 64368778
origin = 'https://cariocaticket.com.br'
scope = 'APENAS_PRIMEIRA_CAPA_DESATIVADA'
wf = '.github/workflows/ct-primeira-capa-inativa-exact.yml'
here = 'release/primeira-capa-inativa/guard.py'
pins = {'assets/ct-cover-inline.js': '5da6316f9e0084cee1030788c309658df47107341a159f4cbdd467778973b31a', 'assets/event-cover-picker.js': '175b00b925211e73deb354874e6e68440a111eddb9dc0111b59e542fd7780540', 'assets/public-share.js': '42700dba310b95696e6aa0951a2dd774a337dcad8c14d4a56e2ae4ce70f19e31', 'backoffice/eventos/index.html': '642938c17142155735ef7dfeefc7b6af08c24e0245ea8421bc1db48e401cacea', 'evento/index.html': 'a3b75683d422cb80b898a725ad4f74a542e0c60da45103ad484eff8b7b4e5dec', 'evento-v2/index.html': 'ae2bcd5c46a0336204ddfa29c7eff456c868f9dad4bdf6a60ab21e229a6518a5', 'eventos-v2/index.html': '984e71b0652745ba58dd27b316f1264558aaec5a0bcb2e1d19efd2308d8d0ae0'}
protected = {'/':'index.html', '/checkout/':'checkout/index.html',
              '/checkout-v2/':'checkout-v2/index.html', '/produtor/':'produtor/index.html',
              '/produtor-v2/':'produtor-v2/index.html','/backoffice/':'backoffice/index.html',
              '/assets/public-event-catalog.js':'assets/public-event-catalog.js'}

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
            check(s.get('state')=='success' and
                re.search(r'/actions/runs/'+str(base_run)+r'(?:/|$)', s.get('log_url') or '') and
                s.get('environment_url') in [origin,origin+'/'],'baseline not active')
            return
        check(dep.get('sha')==sha and s.get('state') in ['queued','pending','waiting','in_progress'] and
            ('/actions/runs/'+run) in (s.get('log_url') or ''),'another deployment may have moved the baseline')
    raise RuntimeError('missing active Pages deployment')

def current_public(entries,post=False):
    expected=dict(protected)
    for name in pins:
        route='/'+(name.removesuffix('index.html') if name.endswith('/index.html') else name)
        if name=='assets/ct-cover-inline.js' and not post:
            try: request(origin+route,{'Cache-Control':'no-cache'})
            except urllib.error.HTTPError as e:
                check(e.code in [404,410],'unexpected preexisting module response')
                continue
            raise RuntimeError('unexpected previously published module')
        expected[route]=name
    for route,name in expected.items():
        actual,mime=request(origin+route,{'Accept-Encoding':'identity','Cache-Control':'no-cache'},4_200_000)
        check(actual==entries['./'+name][1],'served bytes differ: '+route)
        if name.endswith('.js'): check(mime in ['application/javascript','text/javascript'],'module MIME: '+route)
        if name.endswith('.html'): check(mime=='text/html','HTML MIME: '+route)

def candidate(prior,output=None):
    names=subprocess.check_output(['git','diff','--name-only',base,'HEAD'],text=True).splitlines()
    check(set(names)==set(pins)|{wf,here},'files outside reviewed scope')
    after={}
    for name,digest in pins.items():
        p=pathlib.Path(name)
        check(not p.is_symlink() and p.is_file(),'unexpected source: '+name)
        data=p.read_bytes()
        check(sh(data)==digest,'reviewed digest differs: '+name)
        after['./'+name]=data
    old=readtar(prior)
    check(set(after)-set(old)=={'./assets/ct-cover-inline.js'},'unexpected baseline paths')
    b=io.BytesIO()
    with tarfile.open(fileobj=b,mode='w',format=tarfile.PAX_FORMAT) as w:
        for name,(m,d) in old.items():
            if name in after:
                m=copy.copy(m);d=after[name];m.size=len(d);m.pax_headers={k:v for k,v in m.pax_headers.items() if k!='size'}
            w.addfile(m,io.BytesIO(d) if d is not None else None)
        new='./assets/ct-cover-inline.js'; info=tarfile.TarInfo(new)
        info.mode=0o644; info.size=len(after[new]);w.addfile(info,io.BytesIO(after[new]))
    raw=b.getvalue(); result=readtar(raw)
    check({n for n in result if n not in old or result[n][1]!=old[n][1]}==set(after),'unexpected overlay diff')
    if output:
        with pathlib.Path(output).open('xb') as f: f.write(raw)
    return result

if __name__=='__main__':
    cmd,dest=sys.argv[1:3];sha,run=context();out=pathlib.Path(dest)
    if cmd in ('prepare','inspect'):
        live(sha,run);prior=baseline();current_public(readtar(prior))
        out.mkdir(parents=True,exist_ok=False);candidate(prior,out/'artifact.tar')
    elif cmd=='recheck':
        live(sha,run);prior=baseline();current_public(readtar(prior))
        artifact=int(os.environ['CT_UPLOADED_ARTIFACT'])
        m=api('/actions/artifacts/'+str(artifact));w=m.get('workflow_run') or {}
        check(m.get('name')=='github-pages' and w.get('head_sha')==sha and str(w.get('id'))==run,'new artifact provenance')
        z=archive(artifact);check(m.get('digest')=='sha256:'+sh(z),'new artifact ZIP hash')
        check(tar_from_zip(z)==(out/'artifact.tar').read_bytes(),'uploaded archive differs');live(sha,run)
    elif cmd=='post':
        live(sha,run,True);current_public(candidate(baseline()),True)
    else:raise RuntimeError('unknown stage')
    print('Somente sete arquivos de capa; demais bytes preservados.')
