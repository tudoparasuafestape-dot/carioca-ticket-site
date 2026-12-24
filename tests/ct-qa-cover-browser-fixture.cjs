'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {selectOfficialCover}=require('./ct-qa-cover-contract.cjs');
const {deadline,waitCoverAndActionable}=require('./ct-qa-readonly-guard.cjs');
const origin='https://cariocaticket.com.br';
const synthetic='<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="#a78"/></svg>';
const spec={paths:{'/capa-bsw-folia.jpg':'ficticio'}};
(async()=>{
 const b=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  for(const mode of ['new-dom','wrong-only','overlay']){
   const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,bypassCSP:false,serviceWorkers:'block'});
   let forwarded=0;
   try{
    await ctx.route('**/*',r=>{
     const u=new URL(r.request().url());
     if(u.origin!==origin||r.request().method()!=='GET')return r.abort();
     if(u.pathname==='/checkout'){
      const correct=mode==='wrong-only'?'':'<img class="hero-capa-atual" src="/capa-bsw-folia.jpg">';
      const overlay=mode==='overlay'?'<div style="position:fixed;inset:0;z-index:999;background:#0008">modal</div>':'';
      return r.fulfill({contentType:'text/html',headers:{'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'none'"},body:'<img id="checkoutCoverImage" style="display:none" src="/capa-malokas.jpg"><img style="width:80px;height:100px" src="/capa-malokas.jpg"><main style="display:grid"><div style="width:160px;height:200px">'+correct+'</div><button id="pagar">Somente verificar</button></main><style>.hero-capa-atual{width:160px;height:200px;object-fit:cover} #pagar{height:48px}</style>'+overlay});
     }
     if(['/capa-bsw-folia.jpg','/capa-malokas.jpg'].includes(u.pathname))return r.fulfill({contentType:'image/svg+xml',body:synthetic});
     return r.abort();
    });
    const p=await ctx.newPage(),t=Date.now();await p.goto(origin+'/checkout?fixture='+mode);
    if(mode==='wrong-only'){
     await assert.rejects(()=>selectOfficialCover(p,spec,deadline(Date.now(),500,Date.now)),/Capa oficial não validada/);
    }else{
     const chosen=await selectOfficialCover(p,spec,deadline(t,5000,Date.now));
     assert.equal(await chosen.locator.getAttribute('class'),'hero-capa-atual');
     const promise=waitCoverAndActionable({cover:chosen.locator,button:p.locator('#pagar'),startedAt:Date.now(),budgetMs:mode==='overlay'?500:2000,label:mode});
     if(mode==='overlay')await assert.rejects(()=>promise,/não alcançados/); else await promise;
    }
    assert.equal(forwarded,0);
    console.log('FIXTURE CAPA '+mode+' OK — sem rede');
   }finally{await ctx.close();}
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
