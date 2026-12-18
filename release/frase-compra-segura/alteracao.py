from pathlib import Path
P='Garanta seu ingresso com segurança pela Carioca Ticket.'
def once(s,old,new):
 if s.count(old)!=1:raise ValueError(old[:180])
 return s.replace(old,new)
def change(route,s):
 if route=='index.html':
  import re
  a=re.findall(r'/assets/public-event-catalog.js\?v=[\w-]+',s)
  assert len(a)==1
  return once(s,a[0],'/assets/public-event-catalog.js?v=ct-frase-compra-segura-20261218')
 if route=='assets/public-event-catalog.js':
  s=once(s,"      if (text(visual.descricaoCurta)) body.appendChild(original(node('p', 'catalog-description', visual.descricaoCurta)));",'''      var fraseCompra = 'Garanta seu ingresso com segurança pela Carioca Ticket.';
      var descricaoCurta = text(visual.descricaoCurta);
      if (descricaoCurta && descricaoCurta.replace(/[.!?]+$/, '') !== fraseCompra.slice(0, -1)) {
        body.appendChild(original(node('p', 'catalog-description', visual.descricaoCurta)));
      }''')
  return once(s,"      }else actions.append(buy, more);",'''      } else {
        if (!event.editorial) body.appendChild(original(node('p', 'catalog-description ct-purchase-note', fraseCompra)));
        actions.append(buy, more);
      }''')
 s=once(s,"    #event-genres[hidden]{display:none}",'''    #event-genres[hidden]{display:none}
    #ct-purchase-note{display:none}
    #app:has(#buyHero:is([href^="/checkout/"],[href^="/checkout-v2/"])) #ct-purchase-note{display:block}
    #shortDescription[data-ct-purchase-duplicate]{display:none}''')
 s=once(s,'          <p id="shortDescription" class="lead"></p>','''          <p id="shortDescription" class="lead"></p>
          <p id="ct-purchase-note" class="lead" lang="pt-BR" translate="no">'''+P+'''</p>''')
 s=once(s,"        display('shortDescription',v.descricaoCurta,'Garanta seu ingresso pela Carioca Ticket.');",'''        var descricaoCurta=String(v.descricaoCurta||'').trim();
        var fraseCompra=$('ct-purchase-note').textContent.trim();
        $('shortDescription').toggleAttribute('data-ct-purchase-duplicate',
          descricaoCurta.replace(/[.!?]+$/, '')===fraseCompra.slice(0,-1));
        display('shortDescription',v.descricaoCurta,'Garanta seu ingresso pela Carioca Ticket.');''')
 # An ended event changes the original lead; restore its existing visibility.
 s=once(s,"          endedText($('shortDescription'),'Evento encerrado em 11/10/2026.');",'''          $('shortDescription').removeAttribute('data-ct-purchase-duplicate');
          endedText($('shortDescription'),'Evento encerrado em 11/10/2026.');''')
 return s
if __name__=='__main__':
 for route in ('index.html','assets/public-event-catalog.js','evento/index.html','evento-v2/index.html'):
  for inp,out in (('before','after'),('main','main_after')):
   p=Path(out)/route;p.parent.mkdir(parents=True,exist_ok=True)
   p.write_bytes(change(route,(Path(inp)/route).read_bytes().decode()).encode())
