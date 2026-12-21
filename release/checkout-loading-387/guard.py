#!/usr/bin/env python3
"""Publish only the checkout loading (#387) over the proven Pages artifact (#386)."""
import ast, copy, hashlib, io, json, os, subprocess, sys, tarfile, tempfile, time, urllib.request
from pathlib import Path
BASE="35085947c5d3bab9d357697adc584fd312e96b93"
BEFORE={"checkout/index.html":"3e43a272a63c9156614b4aca7bc232f9ad73b0a1991f723ed2b572ccfb2f85c0"}
MAIN_SHA="572bca5ff3a29895f007c9880ab36173eb40c00ebbf4a3a68bf0ec7069019523"
POST_SHA="a2440f4e3a88082ba4efd8ccdc2316bd86c18a5e6a77f4f4061e0eb5b30a91f5"
CHANGES={"release/checkout-loading-387/guard.py",".github/workflows/ct-publicar-loading-checkout-387.yml",".github/workflows/ct-rollback-loading-checkout-387.yml"}
TOOLING={"checkout/index.html"}
MARKERS=(b"ctStartLoadingRotator",b"loading-rotator",b"ctLoadingMessages",b"Reiniciar tentativa")
def load_unchanged():
    path=Path(__file__).resolve().parents[1]/"checkout-reinicio-r2"/"guard.py"
    for node in ast.parse(path.read_text()).body:
        if isinstance(node,ast.Assign) and any(isinstance(t,ast.Name) and t.id=="UNCHANGED" for t in node.targets):
            return ast.literal_eval(node.value)
    raise SystemExit("UNCHANGED nao encontrado no guard do #386")
UNCHANGED=load_unchanged()
def sha(data): return hashlib.sha256(data).hexdigest()
def git(*args): return subprocess.check_output(["git",*args],text=True).strip()
def identity():
    assert os.environ["GITHUB_REPOSITORY"]=="tudoparasuafestape-dot/carioca-ticket-site"
    assert os.environ["GITHUB_REF"]=="refs/heads/main"
    assert os.environ["GITHUB_EVENT_NAME"] in {"push","workflow_dispatch"}
    assert os.environ.get("GITHUB_RUN_ATTEMPT")=="1"
    ref=os.environ["GITHUB_SHA"]
    assert os.environ["CT_MAIN_REVISADO"]==ref
    assert git("merge-base",BASE,ref)==BASE
    actual=set(git("diff","--name-only",BASE,ref).splitlines())
    assert actual==CHANGES|TOOLING,sorted(actual)
    assert len(MAIN_SHA)==64 and len(POST_SHA)==64,"hashes nao confirmados pela sondagem"
    assert sha(Path("checkout/index.html").read_bytes())==MAIN_SHA
    print("identity ok",ref)
def api(path):
    req=urllib.request.Request("https://api.github.com/repos/tudoparasuafestape-dot/carioca-ticket-site/"+path,headers={"Authorization":"Bearer "+os.environ["GH_TOKEN"],"Accept":"application/vnd.github+json"})
    with urllib.request.urlopen(req,timeout=30) as r: data=r.read()
    return json.loads(data) if data else None
def artifact():
    deps=api("deployments?environment=github-pages&per_page=20")
    assert any(d["sha"]==BASE for d in deps),[d["sha"] for d in deps[:3]]
    runs=api("actions/runs?head_sha="+BASE+"&per_page=50")["workflow_runs"]
    candidates=[]
    for run in runs:
        for art in api("actions/runs/"+str(run["id"])+"/artifacts?per_page=100")["artifacts"]:
            if art["name"]=="github-pages" and not art["expired"]:
                candidates.append((art["created_at"],art["id"],run["id"]))
    assert candidates,"baseline artifact not found"
    candidates.sort(reverse=True)
    print("baseline artifact",candidates[0])
    with tempfile.TemporaryDirectory() as tmp:
        z=Path(tmp)/"a.zip"
        subprocess.check_call(["curl","-fsSL","-H","Authorization: Bearer "+os.environ["GH_TOKEN"],"-H","Accept: application/vnd.github+json","https://api.github.com/repos/tudoparasuafestape-dot/carioca-ticket-site/actions/artifacts/"+str(candidates[0][1])+"/zip","-o",str(z)])
        subprocess.check_call(["unzip","-q",str(z),"-d",tmp])
        tars=list(Path(tmp).glob("*.tar"))
        assert len(tars)==1,tars
        return tars[0].read_bytes()
def fetch(path):
    url="https://cariocaticket.com.br/"+path+"?ct387="+str(int(time.time()*1000))
    req=urllib.request.Request(url,headers={"Cache-Control":"no-cache","User-Agent":"ct-loading-387-guard"})
    with urllib.request.urlopen(req,timeout=30) as r: return r.read()
def live(mode):
    checkout=fetch("checkout/index.html")
    if mode=="before":
        assert sha(checkout)==BEFORE["checkout/index.html"],sha(checkout)
        assert b"ctStartLoadingRotator" not in checkout
        assert b"Reiniciar tentativa" in checkout
    else:
        assert sha(checkout)==POST_SHA,sha(checkout)
        for marker in MARKERS: assert marker in checkout,marker
    for path,expected in UNCHANGED.items():
        actual=sha(fetch(path))
        assert actual==expected,(path,actual)
    print(mode,"live ok",sha(checkout))
def members(blob):
    with tarfile.open(fileobj=io.BytesIO(blob),mode="r:") as tar:
        return {m.name.removeprefix("./"):tar.extractfile(m).read() for m in tar.getmembers() if m.isfile()}
def patched_checkout(old,ref):
    patch=subprocess.check_output(["git","diff",BASE,ref,"--","checkout/index.html"])
    assert b"ctStartLoadingRotator" in patch
    with tempfile.TemporaryDirectory() as tmp:
        target=Path(tmp)/"checkout"; target.mkdir()
        (target/"index.html").write_bytes(old)
        patch_file=Path(tmp)/"checkout.patch"; patch_file.write_bytes(patch)
        subprocess.check_call(["git","apply","--check",str(patch_file)],cwd=tmp)
        subprocess.check_call(["git","apply",str(patch_file)],cwd=tmp)
        return (target/"index.html").read_bytes()
def assemble(blob,check_post=True):
    files=members(blob)
    assert {p:sha(files[p]) for p in BEFORE}==BEFORE,{p:sha(files[p]) for p in BEFORE}
    assert {p:sha(files[p]) for p in UNCHANGED}==UNCHANGED
    old=files["checkout/index.html"]
    assert b"ctStartLoadingRotator" not in old and b"Reiniciar tentativa" in old
    new=patched_checkout(old,os.environ["GITHUB_SHA"])
    for marker in MARKERS: assert marker in new,marker
    if check_post: assert sha(new)==POST_SHA,sha(new)
    out=io.BytesIO()
    with tarfile.open(fileobj=io.BytesIO(blob),mode="r:") as src, tarfile.open(fileobj=out,mode="w") as dst:
        for entry in src.getmembers():
            data=src.extractfile(entry).read() if entry.isfile() else None
            if entry.name.removeprefix("./")=="checkout/index.html": data=new
            info=copy.copy(entry)
            if data is not None: info.size=len(data)
            dst.addfile(info,io.BytesIO(data) if data is not None else None)
    sealed=out.getvalue()
    sealed_files=members(sealed)
    assert set(sealed_files)==set(files)
    changed={name for name,data in sealed_files.items() if sha(data)!=sha(files[name])}
    assert changed=={"checkout/index.html"},changed
    print("assembled",sha(new),len(sealed))
    return sealed
def probe():
    ref=os.environ["GITHUB_SHA"]
    print("merge-base",git("merge-base",BASE,ref),flush=True)
    print("diff",sorted(git("diff","--name-only",BASE,ref).splitlines()),flush=True)
    source=Path("checkout/index.html").read_bytes()
    for marker in MARKERS: assert marker in source,marker
    print("SOURCE_SHA",sha(source),flush=True)
    blob=artifact(); files=members(blob)
    print("ARTIFACT_CHECKOUT_SHA",sha(files["checkout/index.html"]),flush=True)
    print("artifact has loading",b"ctStartLoadingRotator" in files["checkout/index.html"],flush=True)
    print("artifact has r2",b"Reiniciar tentativa" in files["checkout/index.html"],flush=True)
    for path,expected in UNCHANGED.items():
        print("ARTIFACT_UNCHANGED",path,sha(files[path])==expected,flush=True)
    checkout=fetch("checkout/index.html")
    print("LIVE_CHECKOUT_SHA",sha(checkout),flush=True)
    print("live has loading",b"ctStartLoadingRotator" in checkout,flush=True)
    for path,expected in UNCHANGED.items():
        print("LIVE_UNCHANGED",path,sha(fetch(path))==expected,flush=True)
    sealed=assemble(blob,check_post=False)
    print("PATCHED_SHA",sha(members(sealed)["checkout/index.html"]),flush=True)
if __name__=="__main__":
    phase,output=sys.argv[1],Path(sys.argv[2]) if len(sys.argv)>2 else None
    if phase=="probe":
        probe()
    elif phase=="prepare":
        identity(); live("before"); output.write_bytes(assemble(artifact())); identity()
    elif phase=="recheck":
        identity(); live("before")
        assert output.read_bytes()==assemble(artifact())
        identity()
    elif phase=="post":
        identity()
        for attempt in range(18):
            try:
                live("after"); break
            except Exception as exc:
                print("post attempt",attempt+1,repr(exc),flush=True); time.sleep(10)
        else: raise SystemExit("post failed")
    else: raise SystemExit("unknown phase "+phase)
