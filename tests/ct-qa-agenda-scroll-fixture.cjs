'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {deadline}=require('./ct-qa-readonly-guard.cjs');
const {inspect,bringCoverIntoView,trialAgendaButton,MAX_SCROLLS}=require('./ct-qa-agenda-visibility.cjs');
const origin='https://cariocaticket.com.br';
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800"><rect width="640" height="800" fill="#ccbbaa"/></svg>';
function html(mode){
 const overlay=mode==='modal'?'<div id="qa-modal-blocker" role="dialog" class="full-overlay"></div>':'';
 const blockers=mode==='button-overlay'?'<div id="qa-button-blocker" class="button-overlay"></div>':'';
 const cards=['first','second'].map(id=>'<article id="'+id+'" class="card"><div class="catalog-photo"><img src="/fixture.jpg" alt="Capa fictícia"></div><div class="action"><a id="link-'+id+'" href="/checkout?lot='+id+'">Comprar fictício</a>'+blockers+'</div></article>').join('');
 return '<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;font-family:sans-serif}.top{position:fixed;inset:0 0 auto;height:100px;background:#123;z-index:20}.space{height:600px}.rail{display:flex;gap:12px;width:'+(mode==='narrow'?'150':'350')+'px;overflow-x:auto;scroll-snap-type:x mandatory;margin:auto}.card{flex:0 0 324px;scroll-snap-align:center}.catalog-photo{width:324px;height:405px}.catalog-photo img{width:324px;height:405px;object-fit:contain}.action{position:relative;height:60px}.action a{display:block;width:100%;height:60px;background:#aac}.full-overlay{position:fixed;inset:0;background:#0008;z-index:100}.button-overlay{position:absolute;inset:0;background:#3338;z-index:5}</style><header id="qa-sticky-header" class="top"></header><div class="space"></div><div class="rail">'+cards+'</div><div class="space"></div>'+overlay;
}
(async()=>{
 const b=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  for(const mode of ['scrollable','modal','narrow','button-overlay']){
   const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,bypassCSP:false,serviceWorkers:'block'});
   try{
    await ctx.route('**/*',r=>{
     const u=new URL(r.request().url());
     if(u.origin!==origin||r.request().method()!=='GET')return r.abort();
     if(u.pathname==='/')return r.fulfill({contentType:'text/html',headers:{'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'none'"},body:html(mode)});
     if(u.pathname==='/fixture.jpg')return r.fulfill({contentType:'image/svg+xml',body:svg});
     return r.abort();
    });
    const p=await ctx.newPage();await p.goto(origin+'/?fixture='+mode);
    const first=p.locator('#first .catalog-photo img'),second=p.locator('#second .catalog-photo img');
    if(mode==='scrollable'){
     const before=await inspect(second,true,1000);
     assert.ok(!before.ready,'fixture precisa começar fora da área visível');
     const budget=deadline(performance.now(),5000),progress1={},progress2={};
     // sequential trial: the first link can scroll the page, second card is explicitly recentered.
     const a=await bringCoverIntoView(first,budget,progress1,'first');
     await trialAgendaButton(p.locator('#link-first'),budget,progress1,'first');
     const c=await bringCoverIntoView(second,budget,progress2,'second');
     await trialAgendaButton(p.locator('#link-second'),budget,progress2,'second');
     assert.ok(a.ready&&c.ready&&a.intersection>=90&&c.intersection>=90);
     assert.ok(progress1.scrollAttempts.length<=MAX_SCROLLS&&progress2.scrollAttempts.length<=MAX_SCROLLS);
     assert.equal(new URL(p.url()).pathname,'/','trial não navegou');
     console.log('FIXTURE ROLAGEM rolável OK '+JSON.stringify({antes:before.intersection,depois:c.intersection,ms:budget.elapsed()}));
    }else if(mode==='modal'||mode==='narrow'){
     const progress={};
     await assert.rejects(()=>bringCoverIntoView(first,deadline(performance.now(),900),progress,mode));
     assert.ok(progress.scrollAttempts.length<=MAX_SCROLLS);
     if(mode==='modal')assert.equal(progress.last.hitTarget.id,'qa-modal-blocker');
     else assert.ok(progress.last.intersection<90,'card estreito não deve ser aprovado');
     console.log('FIXTURE ROLAGEM '+mode+' recusado '+JSON.stringify({intersection:progress.last.intersection,hitTarget:progress.last.hitTarget,attempts:progress.scrollAttempts.length}));
    }else{
     const progress={},budget=deadline(performance.now(),1300);
     await bringCoverIntoView(first,budget,progress,'cover');
     await assert.rejects(()=>trialAgendaButton(p.locator('#link-first'),budget,progress,'overlay'));
     assert.equal(progress.buttonFailure.hitTarget.id,'qa-button-blocker');
     assert.equal(new URL(p.url()).pathname,'/');
     console.log('FIXTURE ROLAGEM botão bloqueado identificado '+JSON.stringify(progress.buttonFailure.hitTarget));
    }
   }finally{await ctx.close();}
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
