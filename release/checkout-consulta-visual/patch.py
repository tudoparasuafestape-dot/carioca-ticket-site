def replace_once(s,a,b):
    if s.count(a)!=1: raise ValueError('missing unique checkout anchor: '+a[:90])
    return s.replace(a,b)
def patch(s):
    s=replace_once(s,'</title>','</title>\n  <script src="/assets/checkout-latency.js?v=ct-preview-1" defer></script>\n  <style>.ct-checkout-cover-preview-art{display:block;width:min(184px,58vw);height:auto;aspect-ratio:4/5;object-fit:contain;margin:10px auto;border-radius:12px}</style>')
    title='      <strong id="loadingTitle"'
    s=replace_once(s,title,'      <div data-ct-loading-cover hidden></div>\n'+title)
    mark='        function recoveryOrFailure(){'
    s=replace_once(s,mark,'''        // This is public art only. It never supplies an offer, a price, or purchase eligibility.
        if(retryInitialPublic){
          var ctShowLoadingCover=function(){
            window.CTCheckoutLoadingCover?.show(el.loading,state.eventId,function(){
              return catalogLoading&&!el.loading.classList.contains('hidden')&&!state.temporalInitialRendered&&
                !state.privateFlow&&!state.accessGrant&&!orderOwnsCheckout()&&!unknownPaymentAttempt();
            });
          };
          if(window.CTCheckoutLoadingCover)ctShowLoadingCover();
          else if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ctShowLoadingCover,{once:true});
        }
'''+mark)
    return s
if __name__=='__main__':
    from pathlib import Path
    import sys
    a,b=map(Path,sys.argv[1:3]);b.write_bytes(patch(a.read_bytes().decode()).encode())
