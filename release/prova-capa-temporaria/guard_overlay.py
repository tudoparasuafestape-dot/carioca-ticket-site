"""Add/remove one temporary fixture page without changing any existing file."""
import copy, hashlib, io, pathlib, re, tarfile

ROUTE = "./diagnostico/capa-qa/index.html"
DIRECTORIES = ("./diagnostico", "./diagnostico/capa-qa")

def require(condition, message):
    if not condition:
        raise ValueError(message)

def read_archive(blob):
    result = {}
    seen = set()
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:*") as archive:
        for entry in archive:
            name = entry.name
            canonical = name.removeprefix("./")
            require(name == "." or (not name.startswith("/") and canonical and
                    not {"", ".", ".."}.intersection(canonical.split("/"))),
                    f"Unexpected path: {name}")
            require(canonical not in seen and (entry.isfile() or entry.isdir()), "Unexpected archive member")
            seen.add(canonical)
            result[name] = (entry, archive.extractfile(entry).read() if entry.isfile() else None)
    return result

def apply_overlay(base, html, expected_sha):
    require(re.fullmatch("[0-9a-f]{64}", expected_sha) and
            hashlib.sha256(html).hexdigest() == expected_sha, "Unexpected payload digest")
    require(b'noindex,nofollow,noarchive' in html and b'Evento fict' in html,
            "Unexpected public fixture")
    original = read_archive(base)
    normalized = {n.removeprefix("./") for n in original}
    require(ROUTE.removeprefix("./") not in normalized, "Fixture route already exists")
    b = io.BytesIO()
    with tarfile.open(fileobj=b, mode="w", format=tarfile.PAX_FORMAT) as out:
        for metadata, data in original.values():
            out.addfile(copy.copy(metadata), io.BytesIO(data) if data is not None else None)
        for directory in DIRECTORIES:
            normalized_directory = directory.removeprefix("./")
            if normalized_directory in normalized:
                require(any(m.isdir() for n, (m,_) in original.items()
                            if n.removeprefix("./") == normalized_directory), "Fixture parent not a directory")
                continue
            info = tarfile.TarInfo(directory)
            info.type = tarfile.DIRTYPE
            info.mode = 0o755
            out.addfile(info)
        item = tarfile.TarInfo(ROUTE)
        item.size = len(html)
        item.mode = 0o644
        out.addfile(item, io.BytesIO(html))
    result = b.getvalue()
    after = read_archive(result)
    require(set(after) - set(original) <= {*DIRECTORIES, ROUTE}, "Unexpected extra files")
    require(all(after[n][1] == data and after[n][0].type == m.type and after[n][0].mode == m.mode
                for n,(m,data) in original.items()), "An existing file changed")
    require(after[ROUTE][1] == html, "Unexpected fixture bytes")
    return result

def verify_remove(active, baseline, html, expected_sha):
    actual = read_archive(active)
    wanted = read_archive(apply_overlay(baseline, html, expected_sha))
    require({n:(m.type,m.mode,d) for n,(m,d) in actual.items()} ==
            {n:(m.type,m.mode,d) for n,(m,d) in wanted.items()}, "Active release is not the fixture candidate")
    return baseline

if __name__ == "__main__":
    import sys
    mode, prior, html, sha, dest, *args = sys.argv[1:]
    base, page = pathlib.Path(prior).read_bytes(), pathlib.Path(html).read_bytes()
    if mode == "adicionar" and not args:
        out = apply_overlay(base, page, sha)
    elif mode == "retirar" and len(args) == 1:
        out = verify_remove(pathlib.Path(args[0]).read_bytes(), base, page, sha)
    else:
        raise SystemExit("Modo inesperado")
    with pathlib.Path(dest).open("xb") as target:
        target.write(out)
