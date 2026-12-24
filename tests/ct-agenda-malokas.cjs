const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const guard=require('./ct-qa-readonly-guard.cjs');
const ROOT=path.join(__dirname,'..');
const overlay=path.join(ROOT,'release/agenda-malokas-transporte/overlay');
const origin='https://cariocaticket.com.br', eid='EVT-14022027-BLOCO-MALOKAS-ANO-5-6C9170AC';
const foto='/assets/event-covers/1002495545_15_40r2.jpg';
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
  // Fixture é 100% local (tudo fulfilled/abortado, nada sai para a rede),
  // mas a trava vale igual: rota fora da lista da fixture é violação e falha.
  const violacoes=[];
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
    violacoes.push(r.request().method()+' '+r.request().url());
    return r.abort();
   });
   const p=await ctx.newPage();p.on('pageerror', e=>console.error('page',e.message));
   // Trava 2: a métrica começa na navegação e só fecha com capa visível +
   // botão de compra acionável — não no DOMContentLoaded nem no diagnóstico.
   const t0=Date.now();
   const card=p.locator(selector);
   const metrica=guard.waitCoverAndActionable({cover:card.locator('.catalog-photo img'),
    button:card.locator('a[href^="/checkout"]').first(),startedAt:t0,budgetMs:orcamento,label:'fixture agenda'});
   metrica.catch(()=>{}); // erro real é relançado no await abaixo
   await p.goto(origin+'/?ct-agenda-diagnostico=1',{waitUntil:'domcontentloaded'});
   for(const x of [300,1600])assert.doesNotThrow(()=>checkTempo(x));
   assert.throws(()=>checkTempo(orcamento+1),/fora do limite/);
   await capa(p,4000).catch(async e=>{console.error({gets,posts},await p.locator('#catalog-status').evaluate(x=>x.outerHTML));throw e;});const d=await diagnostico(p);assert.equal(d.transporte,usarDireto?'direto':'iframe');
   assert.equal(gets,usarDireto?1:0);assert.equal(posts,1);
   const capaBotaoMs=await metrica;
   checkTempo(capaBotaoMs);
   await guard.assertHitTest(card.locator('a[href^="/checkout"]').first(),'fixture agenda');
   guard.assertNoViolations(violacoes,'fixture agenda');
   console.log('Fixture agenda capa visível + botão acionável: '+capaBotaoMs+' ms');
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
  // Trava 1: só as rotas públicas somente leitura da lista explícita da
  // guarda; qualquer outra rota/método/host aborta, vira violação e falha.
  const violacoes=await guard.installGuard(ctx);
  const p=await ctx.newPage(),t=Date.now(),errors=[];
  // Trava 2: métrica por evento, da navegação até capa visível + botão de
  // compra acionável (orçamento total de 9 s, o mesmo da home pronta).
  const metricas=Object.keys(expected).map(id=>{
   const card=p.locator('article[data-event-id="'+id+'"]');
   const m=guard.waitCoverAndActionable({cover:card.locator('.catalog-photo img'),
    button:card.locator('a[href^="/checkout"]').first(),startedAt:t,budgetMs:9000,label:'agenda live '+id});
   m.catch(()=>{}); // erro real é relançado no await abaixo
   return [id,m];
  });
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
    // ctx.request não passa pelo route guard: conferir a trava antes.
    guard.assertAllowed('GET',new URL(lot.capa_url,origin).href);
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
   // A métrica oficial fecha aqui: capa visível + botão acionável, por
   // evento e no geral (máximo). Documento/catálogo prontos não bastam.
   const capaBotaoPorEvento={};
   for(const [id,m] of metricas)capaBotaoPorEvento[id]=await m;
   const capaBotaoMs=Math.max(...Object.values(capaBotaoPorEvento));
   assert.ok(capaBotaoMs<=9000,'Capa visível + botão acionável fora de 9 s: '+capaBotaoMs);
   for(const id of Object.keys(expected)){
    const card=p.locator('article[data-event-id="'+id+'"]');
    await guard.assertHitTest(card.locator('a[href^="/checkout"]').first(),'agenda live '+id);
   }
   guard.assertNoViolations(violacoes,'agenda live');
   console.log('Agenda mobile capa visível + botão acionável: '+JSON.stringify({capaBotaoMs,capaBotaoPorEvento,documentoMs:docMs,prontaMs:readyMs}));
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
  if(process.argv.includes('--legacy-live'))throw new Error('--legacy-live desativado: POST ao Apps Script está fora da lista pública somente leitura (trava 1, PR #392).');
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
