#!/usr/bin/env python3
"""Publish only the checkout loading (#387) over the proven Pages artifact (#386)."""
import ast
import hashlib
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

BASE = "35085947c5d3bab9d357697adc584fd312e96b93"
BEFORE = {
    "checkout/index.html": "6e815cb85159b982f43e58483509ccf8bdd612ab4953fe58c64a9a1c660cf42e",
}
MAIN_SHA = ""
POST_SHA = ""
CHANGES = {
    "release/checkout-loading-387/guard.py",
    ".github/workflows/ct-publicar-loading-checkout-387.yml",
    ".github/workflows/ct-rollback-loading-checkout-387.yml",
}
TOOLING = {"checkout/index.html"}
MARKERS = (b"ctStartLoadingRotator", b"loading-rotator", b"ctLoadingMessages", b"ctPaymentAttemptKey", b"/api/orders/by-session/")


def load_unchanged():
    path = Path(__file__).resolve().parents[1] / "checkout-reinicio-r2" / "guard.py"
    tree = ast.parse(path.read_text())
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "UNCHANGED" for t in node.targets):
            return ast.literal_eval(node.value)
    raise SystemExit("UNCHANGED nao encontrado no guard do #386")


UNCHANGED = load_unchanged()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def git(*args, cwd=None):
    return subprocess.check_output(["git", *args], text=True, cwd=cwd).strip()


def root():
    return Path(__file__).resolve().parents[2]


def patch_bytes(ref):
    return subprocess.check_output(["git", "diff", BASE, ref, "--", "checkout/index.html"], cwd=root())


def identity():
    assert os.environ["GITHUB_REPOSITORY"] == "tudoparasuafestape-dot/carioca-ticket-site"
    assert os.environ["GITHUB_REF"] == "refs/heads/main"
    assert os.environ["GITHUB_EVENT_NAME"] in {"push", "workflow_dispatch"}
    ref = os.environ["GITHUB_SHA"]
    if os.environ["GITHUB_EVENT_NAME"] == "workflow_dispatch":
        assert os.environ["CT_MAIN_REVISADO"] == ref
    assert git("merge-base", BASE, ref, cwd=root()) == BASE
    actual = set(git("diff", "--name-only", BASE, ref, cwd=root()).splitlines())
    assert actual == CHANGES | TOOLING, sorted(actual)
    assert len(MAIN_SHA) == 64, "MAIN_SHA nao confirmado"
    assert len(POST_SHA) == 64, "POST_SHA nao confirmado"
    assert sha((root() / "checkout/index.html").read_bytes()) == MAIN_SHA
    print("identity ok", ref)


def fetch(path):
    url = "https://cariocaticket.com.br/" + path + "?ct387=" + str(int(time.time() * 1000))
    req = urllib.request.Request(url, headers={"Cache-Control": "no-cache", "User-Agent": "ct-loading-387-guard"})
    with urllib.request.urlopen(req, timeout=30) as response:
        return response.read()


def live(phase):
    errors = []
    for attempt in range(18):
        try:
            checkout = fetch("checkout/index.html")
            unchanged = {path: sha(fetch(path)) for path in UNCHANGED}
            if phase == "before":
                assert sha(checkout) == BEFORE["checkout/index.html"], sha(checkout)
                assert b"ctStartLoadingRotator" not in checkout
                assert b"ctPaymentAttemptKey" in checkout
            else:
                assert sha(checkout) == POST_SHA, sha(checkout)
                for marker in MARKERS:
                    assert marker in checkout, marker
            assert unchanged == UNCHANGED, unchanged
            print(phase, "live ok", sha(checkout))
            return
        except Exception as exc:
            errors.append(repr(exc))
            print(phase, "attempt", attempt + 1, repr(exc), flush=True)
            time.sleep(10)
    raise SystemExit("live " + phase + " failed: " + " | ".join(errors[-3:]))


def apply_patch(directory, ref):
    patch = patch_bytes(ref)
    assert b"ctStartLoadingRotator" in patch
    patch_file = Path(directory) / "checkout.patch"
    patch_file.write_bytes(patch)
    subprocess.check_call(["git", "apply", "--check", str(patch_file)], cwd=directory)
    subprocess.check_call(["git", "apply", str(patch_file)], cwd=directory)
    patch_file.unlink()


def probe():
    source = (root() / "checkout/index.html").read_bytes()
    for marker in MARKERS:
        assert marker in source, marker
    print("SOURCE_SHA", sha(source), flush=True)
    ref = os.environ.get("GITHUB_SHA", "HEAD")
    print("merge-base", git("merge-base", BASE, ref, cwd=root()), flush=True)
    print("diff", sorted(git("diff", "--name-only", BASE, ref, cwd=root()).splitlines()), flush=True)
    checkout = fetch("checkout/index.html")
    print("LIVE_CHECKOUT_SHA", sha(checkout), flush=True)
    print("live has loading", b"ctStartLoadingRotator" in checkout, flush=True)
    print("live has r2", b"ctPaymentAttemptKey" in checkout, b"/api/orders/by-session/" in checkout, flush=True)
    for path, expected in UNCHANGED.items():
        actual = sha(fetch(path))
        print("UNCHANGED", path, actual, actual == expected, flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        target = Path(tmp) / "checkout"
        target.mkdir()
        (target / "index.html").write_bytes(checkout)
        apply_patch(tmp, ref)
        result = (target / "index.html").read_bytes()
        for marker in MARKERS:
            assert marker in result, marker
        print("PATCHED_LIVE_SHA", sha(result), flush=True)


def assemble():
    before = {path: sha(Path(path).read_bytes()) for path in BEFORE}
    assert before == BEFORE, before
    unchanged = {path: sha(Path(path).read_bytes()) for path in UNCHANGED}
    assert unchanged == UNCHANGED, unchanged
    old = Path("checkout/index.html").read_bytes()
    assert b"ctStartLoadingRotator" not in old
    assert b"ctPaymentAttemptKey" in old
    apply_patch(Path.cwd(), os.environ["GITHUB_SHA"])
    new = Path("checkout/index.html").read_bytes()
    assert sha(new) == POST_SHA, sha(new)
    for marker in MARKERS:
        assert marker in new, marker
    assert {path: sha(Path(path).read_bytes()) for path in UNCHANGED} == UNCHANGED
    print("assembled", sha(new))


if __name__ == "__main__":
    phase = sys.argv[1]
    if phase == "probe":
        probe()
    elif phase == "prepare":
        identity()
        live("before")
    elif phase == "assemble":
        assemble()
    elif phase == "recheck":
        identity()
        live("before")
    elif phase == "post":
        live("after")
    else:
        raise SystemExit("unknown phase " + phase)
