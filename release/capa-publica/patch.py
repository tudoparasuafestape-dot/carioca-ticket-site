from pathlib import Path
import re
p=Path(__file__).resolve().parents[1]
tags='  <link rel="stylesheet" href="/assets/event-cover-contract.css?v=1">\n  <script src="/assets/event-cover-contract.js?v=1"></script>\n'
def one(s,a,b):
 assert s.count(a)==1, (a,s.count(a))
 return s.replace(a,b)
def apply(s,kind):
 assert s.count('</title>')==1
 s=s.replace('</title>','</title>\n'+tags,1)
 if kind in ('evento','evento-v2'):
  f='function usaCapaInline(data){return !!data&&data.capaInlineV2===true;}'
  s=one(s,f,'''function capaPublicaConfirmada(data){
        return window.CTPublicEventCover?.approved(state.eventoId,data?.evento,data?.visual,{
          editorial:data?.editorial?.versao===1,publicationMatch:eventLease?.isFresh()===true
        });
      }
      function usaCapaInline(data){return !!data&&data.capaInlineV2===true&&!capaPublicaConfirmada(data);}''')
  start='        var fallback=$(\'coverFallback\');'
  patch='''        if(window.CTPublicEventCover && !usaCapaInline(state.data)){
          var sources=window.CTPublicEventCover.urls(state.eventoId,state.data?.evento,v,{
            editorial:state.data?.editorial?.versao===1,publicationMatch:eventLease?.isFresh()===true
          });
          imagem.parentElement.classList.add('ct-cover-fit');
          window.CTPublicEventCover.paint(imagem,sources,function(){
            imagem.classList.remove('hidden');fallback.classList.add('hidden');
          },function(){
            imagem.classList.add('hidden');fallback.classList.remove('hidden');
          });
          return;
        }
'''
  s=one(s,start,start+'\n'+patch.rstrip())
 if kind in ('checkout','checkout-v2'):
  old='        coverImage.onerror=loadNextCover;\n        loadNextCover();'
  patched='''        var ctCoverOptions={editorial:state.catalog?.editorial?.versao===1,publicationMatch:catalogLease?.isFresh()===true};
        var ctCoverRegistered=window.CTPublicEventCover?.approved(state.eventId,e,visual,ctCoverOptions);
        var ctInlineOnly=state.catalog.capaInlineV2===true&&!visual.capaUrl&&!visual.posterUrl&&!ctCoverRegistered;
        if(window.CTPublicEventCover&&!ctInlineOnly){
          window.CTPublicEventCover.paint(coverImage,window.CTPublicEventCover.urls(state.eventId,e,visual,ctCoverOptions),
            function(){el.checkoutCover.classList.remove('hidden');},
            function(){el.checkoutCover.classList.add('hidden');});
        }else{
          coverImage.onerror=loadNextCover;
          loadNextCover();
        }'''
  # Existing handler resets only in the legacy loader; repeated updates must not clear a decoded correct image.
  oldReset="        coverImage.onerror=null;\n        coverImage.removeAttribute('src');\n        el.checkoutCover.classList.add('hidden');\n"
  s=one(s,oldReset,'')
  patched=patched.replace('        }else{\n          coverImage.onerror','        }else{\n'+''.join('  '+l+'\n' for l in oldReset.splitlines())+'          coverImage.onerror')
  s=one(s,old,patched)
  if kind=='checkout':
   s=one(s,'if(inlinePreferred&&!coverUrls.length&&!visual.capaUrl&&!visual.posterUrl){','if(inlinePreferred&&!ctCoverRegistered&&!coverUrls.length&&!visual.capaUrl&&!visual.posterUrl){')
 if kind=='home':
  s=one(s,'/assets/public-event-catalog.js?v=ct-frase-unica-20261218','/assets/public-event-catalog.js?v=ct-capa-publica-45-v1')
 return s
def patch_home(s):
 mark='      var src = sources.shift();'
 return one(s,mark,'''      var common=window.CTPublicEventCover?.urls(event.id,event,visual,{
        editorial:!!event.editorial,publicationMatch:ready && lease.isFresh() && event.modoAcesso==='PUBLICO'
      });
      if(common?.length && !event.editorial){
        sources=[...new Set(common.concat(sources))];
      }
'''+mark)
if __name__=='__main__':
 for k in ('evento','evento-v2','checkout','checkout-v2','home'):
  f=p/(k+'.html')
  (p/(k+'.candidate.html')).write_bytes(apply(f.read_bytes().decode(),k).encode())
 f=p/'home-catalog.js'
 (p/'home-catalog.candidate.js').write_bytes(patch_home(f.read_bytes().decode()).encode())
