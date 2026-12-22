const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROOT=path.join(__dirname,'..');
const overlay=path.join(ROOT,'release/agenda-malokas-transporte/overlay');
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
async function capa(p,espera,layout=false,esperada=foto){
  const card=p.locator(selector);await card.waitFor({timeout:espera});
  if(layout){
    for(const label of ['Fechar anúncio','Continuar sem estas opções']){
      const b=p.getByRole('button',{name:label,exact:true});if(await b.count()===1&&await b.isVisible())await b.click({timeout:2500}).catch(()=>{});
    }
    await card.scrollIntoViewIfNeeded();
  }
  const img=card.locator('.catalog-photo img');await img.waitFor({timeout:espera});
  // Poll in Node, using the locator to read native image properties; no page.waitForFunction.
  const limite=Date.now()+espera;
  while(!await img.evaluate(i=>i.complete&&i.naturalWidth>0,undefined,{timeout:Math.max(1,limite-Date.now())})){
    if(Date.now()>=limite)throw new Error('Capa não carregou no prazo: '+espera+' ms');
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.equal(await card.locator('.catalog-image-fallback').isVisible(),false,'Placeholder não pode ficar visível com arte cadastrada');
  const imagem=new URL(await img.getAttribute('src'), origin);
  assert.equal(imagem.origin,origin,'A capa deve vir do domínio oficial');
  assert.equal(imagem.pathname,esperada);
  if(layout){
    const d=await img.evaluate(i=>{const a=i.getBoundingClientRect(), b=i.parentElement.getBoundingClientRect();
    return {iW:a.width,iH:a.height,w:b.width,h:b.height,fit:getComputedStyle(i).objectFit};});
    assert.equal(d.fit,'cover','A imagem não pode voltar a object-fit contain');
    assert.ok(Math.abs(d.w/d.h-.8)<.012,'Card fora de 4:5: '+JSON.stringify(d));
    assert.ok(Math.abs(d.iW-d.w)<3&&Math.abs(d.iH-d.h)<3,'Card com laterais vazias: '+JSON.stringify(d));
  }
  assert.ok((await card.locator('a[href^="/checkout/"]').count())>=1,'Malokas sem link de compra');
}
async function fixture(browser,visual,tempoIframe,usarDireto){
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',bypassCSP:false});
  let gets=0,posts=0;
  try{
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin===origin&&u.pathname==='/')return r.fulfill({contentType:'text/html',headers:{'Content-Security-Policy':"script-src 'self' 'unsafe-inline' https://script.google.com; frame-src https://script.google.com"},body:mini+'<script defer src="/clock.js"></script><script defer src="/catalogo.js"></script>'});
    if(u.pathname==='/clock.js')return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(process.env.CT_CLOCK||path.join(ROOT,'assets/public-catalog-clock.js'),'utf8')});
    if(u.pathname==='/catalogo.js')return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(overlay,'assets/public-event-catalog.js'),'utf8')});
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
   assert.equal(gets,usarDireto?1:0);assert.equal(posts,1);
  }finally{await ctx.close();}
}
async function legacyLive(browser){
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,
  userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  serviceWorkers:'block',bypassCSP:false,extraHTTPHeaders:{'Cache-Control':'no-cache'}});
 try{
  await ctx.route('**/*',r=>{
   const req=r.request();if(req.method()==='POST'){
    const u=new URL(req.url()),m=new URLSearchParams(req.postData()||'').get('metodo');
    if(u.hostname!=='script.google.com'||m!=='ctEventosPublicosListarPROD')return r.abort();
   }
   return r.continue();
  });
  const p=await ctx.newPage(),t=Date.now();
  await p.goto(origin+'/?ct-agenda-diagnostico=1&qa='+crypto.randomUUID(),{waitUntil:'domcontentloaded',timeout:15000});
  try{
   await p.locator('#catalog-status[data-ct-agenda-diagnostic="ready"]').waitFor({state:'attached',timeout:orcamento+1000});
  }catch(e){
   const status=p.locator('#catalog-status');
   const dados={totalMs:Date.now()-t,elemento:await status.count()};
   if(dados.elemento===1){
    for(const nome of ['data-ct-agenda-diagnostic','data-ct-agenda-ms','data-ct-agenda-transport','data-ct-agenda-backend-ms']){
     dados[nome]=await status.getAttribute(nome,{timeout:500}).catch(()=>null);
    }
   }
   console.error('Agenda mobile não pronta: '+JSON.stringify(dados));
   throw e;
  }
  const d=await diagnostico(p);
  assert.ok(Date.now()-t<=12000,'Home não ficou pronta em até 12 s incluindo o documento');
  assert.ok(['direto','iframe'].includes(d.transporte),'Transporte público não identificado');
  console.log('Agenda mobile antes da checagem de imagem: '+JSON.stringify(d));
  if(Date.now()<abertoAte){
   const manifesto=JSON.parse(fs.readFileSync(path.join(ROOT,'assets/event-cover-public.json'),'utf8'));
   const oficial=manifesto[eid];
   assert.ok(oficial,'Malokas sem entrada no manifesto oficial de capas');
   assert.equal(oficial.source,foto,'O manifesto deve preservar a arte cadastrada');
   assert.equal(oficial.sourceSha256,fotoHash,'A arte original deve manter sua identidade');
   assert.match(oficial.mobile,/^\/assets\/ct-cover-[a-f0-9]{64}\.jpg$/);
   const local=fs.readFileSync(path.join(ROOT,oficial.mobile.slice(1)));
   assert.equal(local.length,oficial.bytes,'Arquivo móvel diverge do tamanho no manifesto');
   await capa(p,8000,true,oficial.mobile);
   const res=await ctx.request.get(origin+oficial.mobile);
   assert.equal(res.status(),200);
   assert.match(res.headers()['content-type']||'',/^image\/jpeg(?:;|$)/i);
   const publicada=await res.body();
   assert.ok(publicada.equals(local),'A capa móvel publicada difere do arquivo oficial do repositório');
   const original=await ctx.request.get(origin+oficial.source);
   assert.equal(original.status(),200);
   assert.equal(crypto.createHash('sha256').update(await original.body()).digest('hex'),oficial.sourceSha256);
  }
  if(process.env.CT_EVIDENCIA)await p.screenshot({path:process.env.CT_EVIDENCIA});
  console.log(JSON.stringify({viewport:'390 × 844, sem sessão e sem Service Worker',total:Date.now()-t,...d,check:'capa cadastral e compra sem efetuar pedido'}));
 }finally{await ctx.close();}
}
// The current official domain uses the new same-origin catalog; the old
// Apps Script diagnostic attributes are not part of this contract.
async function live(browser){
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,
  userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  serviceWorkers:'block',bypassCSP:false,extraHTTPHeaders:{'Cache-Control':'no-cache'}});
 const expected={
  [eid]:{centavos:2700},
  'EVT-17012027-BSW-FOLIA-BAF8C779':{centavos:5400}
 };
 const manifesto=JSON.parse(fs.readFileSync(path.join(ROOT,'assets/event-cover-public.json'),'utf8'));
 try{
  // Never write to the live service; do not permit telemetry, order or payment requests.
  await ctx.route('**/*',r=>{
   const req=r.request();
   return ['GET','HEAD','OPTIONS'].includes(req.method())?r.continue():r.abort();
  });
  const p=await ctx.newPage(),t=Date.now(),errors=[];
  let catalogResponse=null,docMs=null,readyMs=null;
  p.on('pageerror',e=>errors.push(String(e.message).slice(0,200)));
  p.on('response',res=>{
   const u=new URL(res.url());
   if(u.origin===origin&&u.pathname==='/catalog'&&res.request().method()==='GET')catalogResponse=res;
  });
  try{
   const doc=await p.goto(origin+'/?qa='+crypto.randomUUID(),{waitUntil:'domcontentloaded',timeout:15000});
   docMs=Date.now()-t;
   assert.equal(doc.status(),200);
   assert.ok(await p.locator('script[src*="/assets/ct-catalogo-novo.js"]').count(),'Domínio não serve o contrato atual /catalog; verificar migração');
   await p.locator('#events-grid[aria-busy="false"][data-catalog-ms]').waitFor({state:'attached',timeout:Math.max(1,9000-(Date.now()-t))});
   readyMs=Date.now()-t;
   assert.ok(readyMs<=9000,'Home não ficou pronta em até 9 s incluindo documento: '+readyMs);
   const ms=Number(await p.locator('#events-grid').getAttribute('data-catalog-ms'));
   checkTempo(ms);
   assert.ok(catalogResponse,'Catálogo oficial não foi consultado');
   assert.equal(catalogResponse.status(),200);
   const j=await catalogResponse.json();
   assert.ok(Array.isArray(j.eventos),'Resposta /catalog sem eventos');
   const offers=j.eventos.filter(r=>r.vendas_abertas===true&&!r.sombra);
   const total=r=>r.preco_centavos+Math.round(r.preco_centavos*r.taxa_bp/10000);
   const ids=[...new Set(offers.map(r=>r.id))].sort();
   const cards=p.locator('#events-grid article[data-event-id]');
   assert.deepEqual((await cards.evaluateAll(els=>els.map(el=>el.dataset.eventId))).sort(),ids,'Home diverge da consulta pública');
   assert.ok(await p.locator('#catalog-status').isHidden(),'Mensagem de carregamento não desapareceu');
   console.log('Agenda mobile /catalog pronta: '+JSON.stringify({documentoMs:docMs,prontaMs:readyMs,catalogoMs:ms,http:catalogResponse.status(),eventos:ids.length}));
   for(const [id,ref] of Object.entries(expected)){
    const lot=offers.filter(r=>r.id===id).sort((a,b)=>total(a)-total(b))[0];
    assert.ok(lot,'Evento aberto não consta do catálogo: '+id);
    assert.equal(total(lot),ref.centavos,'Preço do catálogo divergente: '+id);
    const card=p.locator('article[data-event-id="'+id+'"]');
    const img=card.locator('.catalog-photo img');
    await img.waitFor({timeout:4000});
    const limite=Date.now()+4000;
    while(!await img.evaluate(i=>i.complete&&i.naturalWidth>0)){
     if(Date.now()>=limite)throw new Error('Capa não carregou: '+id);
     await new Promise(r=>setTimeout(r,50));
    }
    assert.equal(await card.locator('.catalog-image-fallback').count(),0);
    assert.equal(new URL(await img.getAttribute('src'),origin).href,new URL(lot.capa_url,origin).href);
    assert.equal(new URL(lot.capa_url,origin).origin,origin,'Capa fora do domínio');
    const of=manifesto[id];assert.ok(of);
    const oficial=fs.readFileSync(path.join(ROOT,of.mobile.slice(1)));
    assert.equal(oficial.length,of.bytes);
    const res=await ctx.request.get(new URL(lot.capa_url,origin).href);
    assert.equal(res.status(),200);
    assert.match(res.headers()['content-type']||'',/^image\/jpeg(?:;|$)/i);
    assert.ok((await res.body()).equals(oficial),'Capa entregue difere da arte oficial: '+id);
    const geom=await img.evaluate(i=>{const a=i.getBoundingClientRect(),b=i.parentElement.getBoundingClientRect();return {w:b.width,h:b.height,iw:a.width,ih:a.height,nw:i.naturalWidth,nh:i.naturalHeight,fit:getComputedStyle(i).objectFit};});
    assert.ok(Math.abs(geom.nw/geom.nh-.8)<.012,'Arte não 4:5: '+JSON.stringify(geom));
    assert.ok(Math.abs(geom.w/geom.h-.8)<.012,'Card não 4:5: '+JSON.stringify(geom));
    const link='/checkout?lot='+encodeURIComponent(lot.lot_id);
    assert.equal(await card.locator('a[href="'+link+'"]').count(),1,'Link do lote incorreto');
    const preco=await card.locator('.catalog-price').innerText();
    assert.ok(preco.replace(/\s/g,'').includes((ref.centavos/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}).replace(/\s/g,'')),'Preço exibido incorreto: '+preco);
    console.log('Capa e preço oficiais: '+JSON.stringify({id,preco:ref.centavos,geom}));
   }
   if(process.env.CT_EVIDENCIA)await p.screenshot({path:process.env.CT_EVIDENCIA});
  }catch(e){
   const grid=p.locator('#events-grid'),status=p.locator('#catalog-status-message');
   console.error('Falha agenda /catalog: '+JSON.stringify({totalMs:Date.now()-t,docMs,readyMs,catalogHTTP:catalogResponse?.status()??null,catalogMs:await grid.getAttribute('data-catalog-ms',{timeout:500}).catch(()=>null),estado:await status.textContent({timeout:500}).catch(()=>null),errors}));
   throw e;
  }
 }finally{await ctx.close();}
}

(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.CT_CHROMIUM||undefined,args:['--no-sandbox']});
 try{
  if(process.argv.includes('--legacy-live'))await legacyLive(b);
  else if(process.argv.includes('--live')){
   const failures=[];
   for(let i=1;i<=3;i++)try{console.log('Primeira visita anônima '+i+'/3');await live(b);}catch(e){console.error(e);failures.push(e.message);}
   assert.equal(failures.length,0,'Falhas nas visitas: '+failures.join(' | '));
  }
  else{
   await fixture(b,{capaUrl:foto},310,false);
   await fixture(b,{capaUrl:'',posterUrl:''},3700,true);
   await fixture(b,{capaUrl:'https://cdn.example/inexistente.jpg',posterUrl:foto},400,false);
   console.log('OK: capa no payload, recuperação de ausência/erro e orçamento mobile.');
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
