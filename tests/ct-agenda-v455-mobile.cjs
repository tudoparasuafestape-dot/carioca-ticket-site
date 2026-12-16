const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROOT=path.join(__dirname,'..');
const baseOverlay=path.join(ROOT,'release/capa-4x5/overlay');
const overlay=path.join(ROOT,'release/agenda-mobile/overlay');
const origin='https://cariocaticket.com.br', eid='EVT-14022027-BLOCO-MALOKAS-ANO-5-6C9170AC';
const foto='/assets/event-covers/1002495545_15_40r2.jpg';
const fotoHash='a24e5eda4ad12fb7dca8a0ef70757b3923afaa04fbc452b64389647e1a44a685';
const abertoAte=Date.parse('2027-02-15T01:00:00Z');
const orcamento=8000;
const selector='article[data-event-id="'+eid+'"]';
const mini='<div id="events-grid"></div><div id="catalog-status"><span id="catalog-status-message"></span><button id="catalog-retry"></button></div><form id="event-search-form"></form><input id="event-search-input"><input id="event-location-input"><button id="clear-event-search"></button><div id="event-search-feedback"></div><div id="event-count"></div><div id="no-events"></div>';
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="10" height="12"><rect width="10" height="12" fill="blue"/></svg>';
function envelope(visual){
 const now=Date.now();
 return {sucesso:true,versaoModulo:'fixture',eligibilityContract:'CT_PUBLIC_ELIGIBILITY_EXCLUSIVE_V1',temporalVersion:1,
  temporalEvaluatedAt:new Date(now).toISOString(),serverNow:new Date(now).toISOString(),
  validUntil:new Date(now+150000).toISOString(),nextTransitionAt:null,total:1,eventos:[{
   id:eid,nome:'Bloco Malokas Ano 5',visual,temporal:{state:'LEGADO_SEM_FIM',inicioEm:null,fimEm:null,fusoHorario:null,temporalVersion:null}}]};
}
function checkTempo(ms){
  assert.ok(Number.isFinite(ms)&&ms>0&&ms<=orcamento,'Agenda fora do limite: '+ms+' ms (máximo '+orcamento+' ms)');
}
async function diagnostico(p){
  const e=p.locator('#catalog-status');
  await e.evaluate(el=>el.getAttribute('data-ct-agenda-diagnostic'));
  const d=await e.evaluate(el=>({fase:el.dataset.ctAgendaDiagnostic,ms:Number(el.dataset.ctAgendaMs),origem:el.dataset.ctAgendaSource,
    transporte:el.dataset.ctAgendaTransport,backendMs:Number(el.dataset.ctAgendaBackendMs)}));
  assert.equal(d.fase,'ready');checkTempo(d.ms);return d;
}
async function capa(p,espera,layout=false){
  const card=p.locator(selector);await card.waitFor({timeout:espera});
  if(layout){
    for(const label of ['Fechar anúncio','Continuar sem estas opções']){
      const b=p.getByRole('button',{name:label,exact:true});if(await b.count()===1&&await b.isVisible())await b.click({timeout:2500}).catch(()=>{});
    }
    await card.scrollIntoViewIfNeeded();
  }
  const img=card.locator('.catalog-photo img');await img.waitFor({timeout:espera});
  await p.waitForFunction((card)=>{const i=document.querySelector(card+' .catalog-photo img');return i?.complete&&i.naturalWidth>0;}, selector,{timeout:espera});
  assert.equal(await card.locator('.catalog-image-fallback').isVisible(),false,'Placeholder não pode ficar visível com arte cadastrada');
  assert.equal(new URL(await img.getAttribute('src'), origin).pathname,foto);
  if(layout){
    const d=await img.evaluate(i=>{const a=i.getBoundingClientRect(), b=i.parentElement.getBoundingClientRect();
    return {iW:a.width,iH:a.height,w:b.width,h:b.height,fit:getComputedStyle(i).objectFit};});
    assert.equal(d.fit,'cover','A imagem não pode voltar a object-fit contain');
    assert.ok(Math.abs(d.w/d.h-.8)<.012,'Card fora de 4:5: '+JSON.stringify(d));
    assert.ok(Math.abs(d.iW-d.w)<3&&Math.abs(d.iH-d.h)<3,'Card com laterais vazias: '+JSON.stringify(d));
  }
  assert.ok((await card.locator('a[href^="/checkout/"]').count())>=1,'Malokas sem link de compra');
}
async function fixture(browser,visual,tempoIframe,usarDireto,baseline=false){
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  let gets=0,posts=0;
  try{
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin===origin&&u.pathname==='/')return r.fulfill({contentType:'text/html',body:mini+'<script defer src="/clock.js"></script><script defer src="/catalogo.js"></script>'});
    if(u.pathname==='/clock.js')return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(process.env.CT_CLOCK||path.join(ROOT,'assets/public-catalog-clock.js'),'utf8')});
    if(u.pathname==='/catalogo.js')return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(baseline?baseOverlay:overlay,'assets/public-event-catalog.js'),'utf8')});
    if(u.pathname===foto)return r.fulfill({contentType:'image/svg+xml',body:svg});
    if(u.pathname==='/inexistente.jpg')return r.fulfill({status:404,body:'missing'});
    if(u.hostname==='script.google.com'&&u.searchParams.get('ctAgendaPublicaRapida')==='1'&&r.request().method()==='GET'){
      gets++;
      assert.match(u.searchParams.get('callback'),/^ctAgendaPub_[a-f0-9]{32}$/);
      return new Promise(resolve=>setTimeout(resolve,80)).then(()=>r.fulfill({contentType:'text/javascript',
       body:u.searchParams.get('callback')+'('+JSON.stringify(envelope(visual))+');'}));
    }
    if(u.hostname==='script.google.com'&&r.request().method()==='POST'){
      posts++;
      const q=new URLSearchParams(r.request().postData()||'');
      assert.equal(q.get('metodo'),'ctEventosPublicosListarPROD');
      const payload={ctMinhaCariocaPost:true,id:q.get('ctMinhaCariocaRequestId'),ok:true,resultado:envelope(visual)};
      return new Promise(resolve=>setTimeout(resolve,tempoIframe)).then(()=>r.fulfill({contentType:'text/html',
        body:'<script>parent.postMessage('+JSON.stringify(payload)+',"https://cariocaticket.com.br")</script>'})).catch(()=>{});
    }
    return r.abort();
   });
   const p=await ctx.newPage();p.on('pageerror', e=>console.error('page',e.message));await p.goto(origin+'/?ct-agenda-diagnostico=1',{waitUntil:'domcontentloaded'});
   for(const x of [300,1600])assert.doesNotThrow(()=>checkTempo(x));
   assert.throws(()=>checkTempo(orcamento+1),/fora do limite/);
   await capa(p,4000).catch(async e=>{console.error({gets,posts},await p.locator('#catalog-status').evaluate(x=>x.outerHTML));throw e;});const d=await diagnostico(p);assert.equal(d.transporte,usarDireto?'direto':'iframe');
   assert.equal(gets,usarDireto?1:0);assert.equal(posts,1);return d;
  }finally{await ctx.close();}
}
async function live(browser,candidate=false, enforce=true){
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,
  userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  serviceWorkers:'block',extraHTTPHeaders:{'Cache-Control':'no-cache'}});
 try{
  await ctx.route('**/*',r=>{
   const req=r.request(),url=new URL(req.url());
   if(candidate&&req.method()==='GET'&&url.origin===origin){
    if(url.pathname==='/')return r.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync(path.join(overlay,'index.html'))});
    if(url.pathname==='/assets/public-event-catalog.js')return r.fulfill({contentType:'application/javascript; charset=utf-8',body:fs.readFileSync(path.join(overlay,url.pathname))});
   }
   if(req.method()!=='GET'&&req.method()!=='HEAD'&&req.method()!=='POST')return r.abort();
   if(req.method()==='POST'){
    const u=new URL(req.url()),m=new URLSearchParams(req.postData()||'').get('metodo');
    if(u.hostname!=='script.google.com'||m!=='ctEventosPublicosListarPROD')return r.abort();
   }
   return r.continue();
  });
  const p=await ctx.newPage(),t=Date.now();
  await p.goto(origin+'/?ct-agenda-diagnostico=1&qa='+crypto.randomUUID(),{waitUntil:'domcontentloaded',timeout:15000});
  await p.waitForFunction(()=>document.querySelector('#catalog-status')?.dataset.ctAgendaDiagnostic==='ready',null,{timeout:20000});
  const d=await p.locator('#catalog-status').evaluate(el=>({fase:el.dataset.ctAgendaDiagnostic,ms:Number(el.dataset.ctAgendaMs),origem:el.dataset.ctAgendaSource,transporte:el.dataset.ctAgendaTransport,backendMs:Number(el.dataset.ctAgendaBackendMs)}));
  const pagina=Date.now()-t;
  console.log(JSON.stringify({mode:candidate?'candidata-interceptada':'publicada',pagina,...d}));
  if(enforce){checkTempo(d.ms);assert.ok(pagina<=12000,'Home não ficou pronta em até 12 s incluindo o documento');}
  assert.ok(['direto','iframe'].includes(d.transporte),'Transporte público não identificado');
  console.log('Agenda mobile antes da checagem de imagem: '+JSON.stringify(d));
  if(Date.now()<abertoAte){
   await capa(p,8000,true);
   const res=await ctx.request.get(origin+foto);
   assert.equal(res.status(),200);assert.equal(crypto.createHash('sha256').update(await res.body()).digest('hex'),fotoHash);
  }
  if(process.env.CT_EVIDENCIA)await p.screenshot({path:process.env.CT_EVIDENCIA});
  return {...d,pagina};
 }finally{await ctx.close();}
}
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.CT_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  if(process.argv.includes('--live')){
   const series=[];
   for(let i=0;i<5;i++)try{series.push(await live(b,false,false));}
   catch(e){series.push({erro:e.message.split('\n')[0]});}
   console.log('AGENDA_V455_AMOSTRAS_5 '+JSON.stringify(series));
   assert.equal(series.length,5);
   for(const d of series){
    assert.ok(!d.erro,d.erro);
    checkTempo(d.ms); assert.ok(d.pagina<=12000,'Home acima de 12 s');
    assert.equal(d.origem,'LISTA_PRONTA_V1','Não usou a lista preparada');
   }
  } else if (process.argv.includes('--ab')){
   const sample={publicada:[],candidata:[]};
   for(let i=0;i<3;i++)for(const candidate of (i%2?[true,false]:[false,true]))try{
    sample[candidate?'candidata':'publicada'].push(await live(b,candidate,false));
   }catch(e){sample[candidate?'candidata':'publicada'].push({erro:e.message.slice(0,150)});}
   console.log('A/B: '+JSON.stringify(sample));
   for(const d of sample.candidata){assert.ok(!d.erro,d.erro);checkTempo(d.ms);assert.ok(d.pagina<=12000,'Home acima de 12 s');}
  }
  else{
   await fixture(b,{capaUrl:foto},310,false);
   const a=await fixture(b,{capaUrl:'',posterUrl:''},3700,true,true);
   const c=await fixture(b,{capaUrl:'',posterUrl:''},3700,true);
   assert.ok(a.ms-c.ms>=850,'Caminho lento não ganhou pelo menos 850 ms: '+JSON.stringify({a,c}));
   console.log('Resposta atrasada simulada: '+JSON.stringify({antes:a.ms,depois:c.ms}));
   await fixture(b,{capaUrl:'https://cdn.example/inexistente.jpg',posterUrl:foto},400,false);
   console.log('OK: capa no payload, recuperação de ausência/erro e orçamento mobile.');
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
