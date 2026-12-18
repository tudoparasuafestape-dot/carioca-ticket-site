"""Apply the same narrow presentation delta to the repository and Pages baseline."""
from pathlib import Path
P = 'Garanta seu ingresso com segurança pela Carioca Ticket.'
ROUTES = ('index.html','assets/public-event-catalog.js','evento/index.html','evento-v2/index.html')
CLEANER = r"""function withoutPurchaseNote(value) {
        return (typeof value === 'string' ? value.normalize('NFC') : '')
          .replace(/Garanta\s+seu\s+ingresso\s+com\s+segurança\s+pela\s+Carioca\s+Ticket(?![\p{L}\p{N}_])[.!?…]*/giu,
            function (match, offset, text) {
              return offset > 0 && /[\p{L}\p{N}_]/u.test(text[offset - 1]) ? match : '';
            })
          .trim();
      }"""

def once(s,old,new):
    if s.count(old)!=1:
        raise ValueError(old[:180])
    return s.replace(old,new)

def change(route,s):
    if route=='index.html':
        return once(s,'/assets/public-event-catalog.js?v=ct-frase-compra-segura-20261218','/assets/public-event-catalog.js?v=ct-frase-unica-20261218')
    if route=='assets/public-event-catalog.js':
        s=once(s,"    function text(value)",'    '+CLEANER.replace('\n  ','\n')+'\n    function text(value)')
        s=once(s,"      var descricaoCurta = text(visual.descricaoCurta);\n      if (descricaoCurta && descricaoCurta.replace(/[.!?]+$/, '') !== fraseCompra.slice(0, -1)) {\n        body.appendChild(original(node('p', 'catalog-description', visual.descricaoCurta)));\n      }",
               "      var descricaoCurta = withoutPurchaseNote(visual.descricaoCurta);\n      if (descricaoCurta) body.appendChild(original(node('p', 'catalog-description', descricaoCurta)));")
        return s
    s=once(s,'''    #ct-purchase-note{display:none}
    #app:has(#buyHero:is([href^="/checkout/"],[href^="/checkout-v2/"])) #ct-purchase-note{display:block}
    #shortDescription[data-ct-purchase-duplicate]{display:none}''','''    #ct-purchase-note{display:none}
    #app:has(#buyHero:is([href^="/checkout/"],[href^="/checkout-v2/"])) #ct-purchase-note{display:block}
    #shortDescription[hidden]{display:none}''')
    s=once(s,'      function display(id,value,fallback){','      '+CLEANER+'\n      function display(id,value,fallback){')
    s=once(s,'''        var descricaoCurta=String(v.descricaoCurta||'').trim();
        var fraseCompra=$('ct-purchase-note').textContent.trim();
        $('shortDescription').toggleAttribute('data-ct-purchase-duplicate',
          descricaoCurta.replace(/[.!?]+$/, '')===fraseCompra.slice(0,-1));
        display('shortDescription',v.descricaoCurta,'Garanta seu ingresso pela Carioca Ticket.');''','''        var descricaoCurta=withoutPurchaseNote(v.descricaoCurta);
        $('shortDescription').hidden=!descricaoCurta;
        display('shortDescription',descricaoCurta,'');''')
    s=once(s,"        display('longDescription',v.descricaoCompleta||v.descricaoCurta,'Confira as informações do evento e garanta seu ingresso.');",
           "        display('longDescription',withoutPurchaseNote(v.descricaoCompleta)||descricaoCurta,'Confira as informações do evento e garanta seu ingresso.');")
    return once(s,"          $('shortDescription').removeAttribute('data-ct-purchase-duplicate');","          $('shortDescription').hidden=false;")

if __name__=='__main__':
    for route in ROUTES:
        for inp,out in (('before','after'),('main','main_after')):
            p=Path(out)/route;p.parent.mkdir(parents=True,exist_ok=True)
            p.write_bytes(change(route,(Path(inp)/route).read_bytes().decode()).encode())
