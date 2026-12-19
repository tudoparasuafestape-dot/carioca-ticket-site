const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROOT=path.join(__dirname,'..');
const overlay=path.join(ROOT,'release/agenda-malokas-transporte/overlay');
const origin='https://cariocaticket.com.br', eid='EVT-14022027-BLOCO-MALOKAS-ANO-5-6C9170AC';
const foto='/assets/event-covers/1002495545_15_40r2.jpg';
const capaOficial=require('../assets/event-cover-public.json')[eid];
const fotoMobile=capaOficial.mobile;
const hashMobile=/^\/assets\/ct-cover-([a-f0-9]{64})\.jpg$/.exec(fotoMobile)?.[1];
assert.equal(capaOficial.source,foto,'Fonte histórica da capa divergente');
assert.ok(hashMobile,'Variante mobile oficial sem nome imutável');
function conferirBytesMobile(bytes){
  assert.equal(bytes.length,capaOficial.bytes,'Tamanho do JPEG mobile divergente');
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),hashMobile,'JPEG mobile não corresponde ao hash cadastrado');
}
const abertoAte=Date.parse('2027-02-15T01:00:00Z');
const orcamento=8000;
const selector='article[data-event-id="'+eid+'"]';
const mini='<div id="events-grid"></div><div id="catalog-status"><span id="catalog-status-message"></span><button id="catalog-retry"></button></div><form id="event-search-form"></form><input id="event-search-input"><input id="event-location-input"><button id="clear-event-search"></button><div id="event-search-feedback"></div><div id="event-count"></div><div id="no-events"></div>';
const estilos=['/assets/home.css','/assets/event-cover-contract.css','/assets/ct-event-cover-4x5-v1.css'];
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
async function capa(p,espera,{esperada=foto,layout=false}={}){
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
  const carregada=new URL(await img.evaluate(i=>i.currentSrc),origin);
  assert.equal(carregada.origin,origin,'Capa carregada de uma origem não oficial');
  assert.equal(carregada.pathname,esperada,'Arquivo de capa diferente da variante esperada');
  if(esperada===fotoMobile){
    const tamanho=await img.evaluate(i=>[i.naturalWidth,i.naturalHeight]);
    assert.deepEqual(tamanho,[640,800],'JPEG mobile fora de 640×800 (4:5)');
  }
  if(layout){
    const d=await img.evaluate(i=>{const a=i.getBoundingClientRect(), b=i.parentElement.getBoundingClientRect();
    return {iW:a.width,iH:a.height,w:b.width,h:b.height,fit:getComputedStyle(i).objectFit};});
    assert.equal(d.fit,'contain','A variante oficial deve aparecer inteira, sem recorte');
    assert.ok(Math.abs(d.w/d.h-.8)<.012,'Card fora de 4:5: '+JSON.stringify(d));
    assert.ok(Math.abs(d.iW-d.w)<3&&Math.abs(d.iH-d.h)<3,'Card com laterais vazias: '+JSON.stringify(d));
  }
  assert.ok((await card.locator('a[href^="/checkout/"]').count())>=1,'Malokas sem link de compra');
}
async function fixture(browser,visual,tempoIframe,usarDireto,esperada=foto){
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  let gets=0,posts=0;
  try{
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin===origin&&u.pathname==='/'){
      const css=esperada===fotoMobile?estilos.map(x=>'<link rel="stylesheet" href="'+x+'">').join(''):'';
      return r.fulfill({contentType:'text/html',body:css+'<body class="ct-home">'+mini+'<script defer src="/clock.js"></script><script defer src="/catalogo.js"></script>'});
    }
    if(u.origin===origin&&estilos.includes(u.pathname))return r.fulfill({contentType:'text/css',body:fs.readFileSync(path.join(ROOT,u.pathname))});
    if(u.pathname==='/clock.js')return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(process.env.CT_CLOCK||path.join(ROOT,'assets/public-catalog-clock.js'),'utf8')});
    if(u.pathname==='/catalogo.js')return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(overlay,'assets/public-event-catalog.js'),'utf8')});
    if(u.pathname===foto)return r.fulfill({contentType:'image/svg+xml',body:svg});
    if(u.origin===origin&&u.pathname===fotoMobile){
      const bytes=fs.readFileSync(path.join(ROOT,fotoMobile));conferirBytesMobile(bytes);
      return r.fulfill({contentType:'image/jpeg',body:bytes});
    }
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
   await capa(p,4000,{esperada,layout:esperada===fotoMobile}).catch(async e=>{console.error({gets,posts},await p.locator('#catalog-status').evaluate(x=>x.outerHTML));throw e;});const d=await diagnostico(p);assert.equal(d.transporte,usarDireto?'direto':'iframe');
   assert.equal(gets,usarDireto?1:0);assert.equal(posts,1);
  }finally{await ctx.close();}
}
async function live(browser){
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,
  userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  serviceWorkers:'block',extraHTTPHeaders:{'Cache-Control':'no-cache'}});
 try{
  await ctx.route('**/*',r=>{
   const req=r.request(),method=req.method();
   if(method==='GET'||method==='HEAD')return r.continue();
   if(method==='POST'){
    const u=new URL(req.url()),m=new URLSearchParams(req.postData()||'').get('metodo');
    if(u.protocol==='https:'&&u.hostname==='script.google.com'&&m==='ctEventosPublicosListarPROD')return r.continue();
   }
   return r.abort();
  });
  const p=await ctx.newPage(),t=Date.now();
  await p.goto(origin+'/?ct-agenda-diagnostico=1&qa='+crypto.randomUUID(),{waitUntil:'domcontentloaded',timeout:15000});
  await p.waitForFunction(()=>document.querySelector('#catalog-status')?.dataset.ctAgendaDiagnostic==='ready',null,{timeout:orcamento+1000});
  const d=await diagnostico(p);
  assert.ok(Date.now()-t<=12000,'Home não ficou pronta em até 12 s incluindo o documento');
  assert.ok(['direto','iframe'].includes(d.transporte),'Transporte público não identificado');
  console.log('Agenda mobile antes da checagem de imagem: '+JSON.stringify(d));
  if(Date.now()<abertoAte){
   await capa(p,8000,{esperada:fotoMobile,layout:true});
   const res=await ctx.request.get(origin+fotoMobile,{maxRedirects:0,headers:{'Cache-Control':'no-cache'}});
   assert.equal(res.status(),200);conferirBytesMobile(await res.body());
  }
  if(process.env.CT_EVIDENCIA)await p.screenshot({path:process.env.CT_EVIDENCIA});
  console.log(JSON.stringify({viewport:'390 × 844, sem sessão e sem Service Worker',total:Date.now()-t,...d,check:'variante mobile oficial 4:5 e link de compra sem abrir checkout'}));
 }finally{await ctx.close();}
}
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.CT_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  if(process.argv.includes('--live'))await live(b);
  else{
   await fixture(b,{capaUrl:fotoMobile},310,false,fotoMobile);
   await fixture(b,{capaUrl:foto},310,false);
   await fixture(b,{capaUrl:'',posterUrl:''},3700,true);
   await fixture(b,{capaUrl:'https://cdn.example/inexistente.jpg',posterUrl:foto},400,false);
   console.log('OK: variante oficial 4:5, capa no payload, recuperação de ausência/erro e orçamento mobile.');
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
