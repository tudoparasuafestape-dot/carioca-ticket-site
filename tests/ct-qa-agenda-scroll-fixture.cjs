'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {deadline}=require('./ct-qa-readonly-guard.cjs');
const {inspect,bringCoverIntoView,trialAgendaButton,MAX_SCROLLS,MAX_NAVIGATIONS}=require('./ct-qa-agenda-visibility.cjs');
const origin='https://cariocaticket.com.br';
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800"><rect width="640" height="800" fill="#ccbbaa"/></svg>';
function html(mode){
 const overlay=mode==='modal'?'<div id="qa-modal-blocker" role="dialog" class="full-overlay"></div>':'';
 const blockers=mode==='button-overlay'?'<div id="qa-button-blocker" class="button-overlay"></div>':'';
 const cards=['first','second'].map(id=>'<article id="'+id+'" class="card"><div class="catalog-photo"><img src="/fixture.jpg" alt="Capa fictícia"></div><div class="action"><a id="link-'+id+'" href="/checkout?lot='+id+'">Comprar fictício</a>'+blockers+'</div></article>').join('');
 return '<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;font-family:sans-serif}.top{position:fixed;inset:0 0 auto;height:100px;background:#123;z-index:20}.space{height:600px}.rail{display:flex;gap:12px;width:'+(mode==='narrow'?'150':'350')+'px;overflow-x:auto;scroll-snap-type:x mandatory;margin:auto}.card{flex:0 0 324px;scroll-snap-align:center}.catalog-photo{width:324px;height:405px}.catalog-photo img{width:324px;height:405px;object-fit:contain}.action{position:relative;height:60px}.action a{display:block;width:100%;height:60px;background:#aac}.full-overlay{position:fixed;inset:0;background:#0008;z-index:100}.button-overlay{position:absolute;inset:0;background:#3338;z-index:5}</style><header id="qa-sticky-header" class="top"></header><div class="space"></div><div class="rail">'+cards+'</div><div class="space"></div>'+overlay;
}

// Model the observed hidden rail: geometric intersection alone is not
// activation. The second card remains non-interactive until the UI selects it.
const railScript=`
const rail=document.querySelector('#events-grid'),cards=[...rail.querySelectorAll('article')];
let selected=0,start=null;
const select=i=>{
 selected=Math.max(0,Math.min(cards.length-1,i));
 cards.forEach((c,j)=>{c.classList.toggle('selected',j===selected);c.setAttribute('aria-current',String(j===selected));});
 rail.dataset.changes=String(Number(rail.dataset.changes||0)+1);
};
document.querySelector('#next')?.addEventListener('click',()=>select(selected+1));
document.querySelector('#prev')?.addEventListener('click',()=>select(selected-1));
rail.addEventListener('touchstart',e=>{start=e.touches[0].clientX},{passive:true});
rail.addEventListener('touchend',e=>{
 if(rail.dataset.mode!=='no-motion'&&start!==null&&Math.abs(e.changedTouches[0].clientX-start)>100)select(selected+(e.changedTouches[0].clientX<start?1:-1));
 start=null;
},{passive:true});
document.querySelectorAll('a').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();rail.dataset.purchases=String(Number(rail.dataset.purchases||0)+1)}));
select(0);
`;
function railHTML(mode){
 const buttons=mode==='control'?'<nav><button type="button" id="prev" aria-controls="events-grid">Evento anterior</button><button type="button" id="next" aria-controls="events-grid">Próximo evento</button></nav>':'';
 const card=id=>'<article id="'+id+'" data-event-id="'+id+'"><div class="catalog-photo"><img src="/fixture.jpg" alt="Capa fictícia"></div><a id="link-'+id+'" href="/checkout?lot='+id+'">Comprar fictício</a></article>';
 return '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}.space{height:150px}nav{text-align:center;height:44px}#events-grid{margin:auto;position:relative;width:370px;height:520px;overflow:hidden;touch-action:pan-y}article{position:absolute;left:50%;top:0;width:324px;transform:translateX(-50%);pointer-events:none;transition:opacity 120ms ease;opacity:.7}article.selected{transform:translateX(-50%);pointer-events:auto;opacity:1;z-index:2}.catalog-photo,img{display:block;width:324px;height:405px;object-fit:contain}article a{display:block;width:100%;height:55px;background:#aac}#rail-modal{position:fixed;inset:0;z-index:100;background:#0007}</style><div class="space"></div>'+buttons+'<section id="events-grid" class="is-event-rail" aria-busy="false" data-mode="'+mode+'">'+card('first')+card('second')+'</section><div class="space"></div>'+(mode==='rail-modal'?'<div id="rail-modal" role="dialog"></div>':'')+'<script src="/fixture-rail.js"></script>';
}
async function hiddenRailFixture(browser,mode){
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,bypassCSP:false,serviceWorkers:'block'});
 let purchases=0;
 try{
  await ctx.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin||r.request().method()!=='GET')return r.abort();
   if(u.pathname==='/')return r.fulfill({contentType:'text/html',headers:{'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; connect-src 'none'"},body:railHTML(mode)});
   if(u.pathname==='/fixture.jpg')return r.fulfill({contentType:'image/svg+xml',body:svg});
   if(u.pathname==='/fixture-rail.js')return r.fulfill({contentType:'text/javascript',body:railScript});
   if(u.pathname==='/checkout')purchases++;
   return r.abort();
  });
  const p=await ctx.newPage();await p.goto(origin+'/?fixture='+mode);
  const rail=p.locator('#events-grid'),target=p.locator('#second img'),first=p.locator('#first img');
  const before=await inspect(target,true,1000);assert.ok(!before.ready);
  const budget=deadline(performance.now(),mode==='rail-modal'||mode==='no-motion'?1500:4000),progress={};
  if(mode==='control'||mode==='swipe'){
   const a=await bringCoverIntoView(first,budget,{},'primeiro');
   assert.ok(a.ready);await trialAgendaButton(p.locator('#link-first'),budget,{},'primeiro');
   const b=await bringCoverIntoView(target,budget,progress,'segundo');
   assert.ok(b.ready&&b.hitInsidePhoto&&b.intersection>=90);
   await trialAgendaButton(p.locator('#link-second'),budget,progress,'segundo');
   assert.equal(await p.locator('#second').getAttribute('aria-current'),'true');
   assert.ok(progress.navigation.some(n=>n.method===(mode==='control'?'control':'touch-swipe')),mode+' '+JSON.stringify(progress.navigation));
   assert.equal(progress.scrollAttempts.length,0);
   assert.equal(await rail.evaluate(e=>e.scrollLeft),0,'Nunca deve rolar contêiner oculto');
   assert.equal(await rail.getAttribute('data-changes'),'2','Seleção única adicional pelo controle real');
   console.log('FIXTURE CARROSSEL '+mode+' OK '+JSON.stringify({ms:budget.elapsed(),navigation:progress.navigation,hit:b.hitTarget}));
  }else{
   await assert.rejects(()=>bringCoverIntoView(target,budget,progress,mode));
   assert.ok(progress.navigation.length<=MAX_NAVIGATIONS);
   assert.equal(progress.scrollAttempts.length,0);
   assert.equal(await p.locator('#second').getAttribute('aria-current'),'false');
   if(mode==='rail-modal')assert.equal(progress.last.hitTarget?.id,'rail-modal');
   console.log('FIXTURE CARROSSEL '+mode+' recusado '+JSON.stringify({navigation:progress.navigation,hit:progress.last.hitTarget}));
  }
  assert.equal(purchases,0);assert.equal(await rail.getAttribute('data-purchases'),null);
  assert.equal(new URL(p.url()).pathname,'/');
 }finally{await ctx.close();}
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
  for(const mode of ['control','swipe','no-motion','rail-modal'])await hiddenRailFixture(b,mode);
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
