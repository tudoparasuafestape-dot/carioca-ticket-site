"""Apply only the approved #516 checkout HTML changes."""
import importlib.util
import io
from pathlib import Path
import tarfile
import tempfile
import zipfile

here = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("guard_pages", here.parent / "portal-painel-seletivo" / "guard.py")
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)
g.BASE = '9aefff70c37b91841a4cfed9c408243624defb0c'
g.RUN = 50347500268
g.ART = 17249491676
g.ZIP = '3ecda2a3531fc59d73fe44edf4f4fe64d3f8b5e43b8c1586f85e92fa39ed0d6f'
g.BASE_PUBLISH_JOB = 155316322104
g.BEFORE = {"checkout/index.html":"6951260f0db11c84b3bbaab628fdb6fdc6870a0e0e209ce4480d2233dc559327","checkout-v2/index.html":"9256213c84219a61f5497b30531dcf684a8a842ab0d867bd84ed5349af51de34"}
g.AFTER = {"checkout/index.html":"f574f06ee706f34b0dafafbb43cd260de48dbac1c0e728ed033d34375777ca19","checkout-v2/index.html":"ff3cf3dcb33bc8487ba2183433e304aa9be2372197f0214058e84ec0953df660"}
g.UNCHANGED = {"financeiro/index.html":"350ba6ea085ffe50654b2b3e08fbad48a5507a8cb82d7c118c40ba962daeb509","sw.js":"c391e6be72803e635a2c8fb5f7ba354e35199cf5a6bcbf84a2235c95bd8341e8","assets/event-covers/1002495545_15_40r2.jpg":"a24e5eda4ad12fb7dca8a0ef70757b3923afaa04fbc452b64389647e1a44a685","assets/event-covers/malokas-editorial-v1.webp":"e6beef7db62aefe46ae0e7c73da72b199738bb71a29c07521342c3b8217ec129","eventos-v2/index.html":"7e67eaa7e6d0a7d35407540d45ed39c77a2cfb1a72ffa0134ddad62c4685ea8a","conferencia/bsw-folia-0952aa61/index.html":"386f5dd37e700a918b98c1f8b1ab591d572df86cbc4cfda28d0f106ec095b5b7","conferencia/bsw-folia-0952aa61/capa-oficial.jpg":"c219045cbc73238efc3c9630550de94c512c37bc0b0b77e3497cb66ddd48e3d7","assets/event-covers/sha256-67242631695f60852a34d249e6198ab3b98b5790a39789c40b02f0fb5cdffee5.png":"67242631695f60852a34d249e6198ab3b98b5790a39789c40b02f0fb5cdffee5","conferencia/preflight/renderers.json":"d2ab76e9e5ad7a1d867ad1f75144d617c364eb503d57ba1e657828618845e10d","conferencia/preflight/home.gz.b64":"a7a1b5b080a323baa73c0e9a09291e9abb85be3ecb3b98a2225783daa4e0e8c4","conferencia/preflight/evento-v2.gz.b64":"c5d615f689eb4249a36f3fe039cbae751c18c2f2d02d6b6da4dc32a1cea18cf9","conferencia/preflight/checkout-v2.gz.b64":"04d0bae602df06614a54286a1231f98e630ec360c0640ccbee9d6ea1e61243e6","conferencia/preflight/evento.gz.b64":"4e3bd286aaad6136308a8daa469d5d9eb27bc4c8fca4c1521ae9c696394c8d57","conferencia/preflight/checkout.gz.b64":"f3520db0d97a8e33f8c98688b15032a2be550a1aed4f3fc3ba1cc9699d49a9c2","conferencia/preflight/index.html":"8f379214bd5be15e76bb23f5ff93faa061ce29b47c8b58d1c07237e774e313a6","backoffice/eventos/index.html":"0609f3bea9cf767d37af6f2ff9832b99bc75eb2c5de559ca669fb615265698d3","conferencia/preflight/master-preview.js":"9bc08529f0665e2e991f9215f10dd6af5e88368a4effb78ef8469c718bf6c9c8","assets/event-directions.js":"f21eab34f5f2bca80951bbe4dca68365d5a51c9b9ed57f87e3e8173485bd62a7","index.html":"65646a31af8d18ae72772ef873bd8d6b8d0f62ac2b474ab302921ac2514c0826","assets/public-event-catalog.js":"312d43596e7a3c611981e02f660dcfcec680f22c75c41145d87b4c4fb156073a","evento/index.html":"cb2319bcb8b2b619ffe75e922fd117e6ba700121ef3cf436e171cc3f7d7e3af1","evento-v2/index.html":"0de77354cff56383a410333293ac665989c4511377b68ad9c72e0bc4eacac4e8","relatorios/index.html":"fc2e74b10a2a15cb6d680a3885e6989ca847411dfb3322b490678b037c72744d","produtor/index.html":"e0038d9fbb1d7c0a4612d1dac23abcc05c74687fba3ea1e7c62090b541a1de6c","produtor-v2/index.html":"65a8848f78dc871491075a25299b77db57972a518c36b9015acbc16a7f1c22e0"}

g.MAIN_AFTER = {}
g.CHANGES = set()
g.TOOLING = {'release/checkout-retomada-padrao/guard.py', '.github/workflows/ct-publicar-checkout-retomada-padrao.yml'}
assemble = g.assemble
REPLACE = [
    ("      var ctMalokasPaidEvent='EVT-14022027-BLOCO-MALOKAS-ANO-5-6C9170AC';\n","",1),
    ("payload.eventoId!==ctMalokasPaidEvent||method!=='PIX'","payload.eventoId!==state.eventId||method!=='PIX'",2),
]

def transform(old, path):
    g.require(g.sha(old) == g.BEFORE[path], 'checkout published preimage')
    text = old.decode('utf-8')
    for needle, replacement, count in REPLACE:
        g.require(text.count(needle) == count, 'unexpected checkout source')
        text = text.replace(needle, replacement)
    result = text.encode('utf-8')
    g.require(g.sha(result) == g.AFTER[path], 'checkout approved bytes')
    return result

def assemble_checkout(blob, root):
    g.require(g.sha(blob) == g.ZIP, 'ZIP digest')
    with zipfile.ZipFile(io.BytesIO(blob)) as z, tempfile.TemporaryDirectory() as tmp:
        g.require(z.namelist() == ['artifact.tar'], 'unexpected ZIP members')
        with tarfile.open(fileobj=io.BytesIO(z.read('artifact.tar'))) as tar:
            entries = g.members(tar)
            names = set(tar.getnames())
            for name in g.BEFORE:
                g.require(entries.get(name) == g.BEFORE[name], 'checkout required')
                item = tar.extractfile('./' + name if './' + name in names else name)
                target = Path(tmp) / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(transform(item.read(), name))
        return assemble(blob, Path(tmp))

g.assemble = assemble_checkout
if __name__ == '__main__':
    g.main()
