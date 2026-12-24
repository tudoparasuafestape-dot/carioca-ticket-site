const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const guard=require('./ct-qa-readonly-guard.cjs');
const {newAudit,handler,receivedAsset,assertSafe,deadline,proveReady}=guard;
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
   await p.goto(origin+'/?ct-agenda-diagnostico=1',{waitUntil:'domcontentloaded'});
   for(const x of [300,1600])assert.doesNotThrow(()=>checkTempo(x));
   assert.throws(()=>checkTempo(orcamento+1),/fora do limite/);
   await capa(p,4000).catch(async e=>{console.error({gets,posts},await p.locator('#catalog-status').evaluate(x=>x.outerHTML));throw e;});const d=await diagnostico(p);assert.equal(d.transporte,usarDireto?'direto':'iframe');
   assert.equal(gets,usarDireto?1:0);assert.equal(posts,1);
   const capaBotaoMs=await guard.waitCoverAndActionable({cover:card.locator('.catalog-photo img'),button:card.locator('a[href^="/checkout"]').first(),startedAt:t0,budgetMs:orcamento,label:'fixture agenda'});
   checkTempo(capaBotaoMs);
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
 const audit=newAudit(), milestones=[], images=[], progress={};
 try{
  await ctx.route('**/*',handler('agenda',audit));
  const p=await ctx.newPage(),t=performance.now(),budget=deadline(t,orcamento),errors=[];
  let catalogResponse=null,docMs=null,readyMs=null,fullMs=null;
  p.on('pageerror',e=>errors.push(String(e.message).slice(0,200)));
  p.on('response',res=>{
   const u=new URL(res.url());
   if(u.origin===origin&&u.pathname==='/catalog'&&res.request().method()==='GET')catalogResponse=res;
  });
  try{
   const doc=await p.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:budget.remaining('documento')});
   docMs=budget.elapsed();
   assert.equal(doc.status(),200);
   assert.ok(await p.locator('script[src*="/assets/ct-catalogo-novo.js"]').count(),'Domínio não serve o contrato atual /catalog; verificar migração');
   await p.locator('#events-grid[aria-busy="false"][data-catalog-ms]').waitFor({state:'attached',timeout:budget.remaining('grid')});
   readyMs=budget.elapsed();
   const ms=Number(await p.locator('#events-grid').getAttribute('data-catalog-ms',{timeout:budget.remaining('diagnóstico')}));
   checkTempo(ms);
   assert.ok(catalogResponse,'Catálogo oficial não foi consultado');
   assert.equal(catalogResponse.status(),200);
   const j=await catalogResponse.json();
   budget.remaining('leitura do catálogo');
   assert.ok(Array.isArray(j.eventos),'Resposta /catalog sem eventos');
   const offers=j.eventos.filter(r=>r.vendas_abertas===true&&!r.sombra);
   const total=r=>r.preco_centavos+Math.round(r.preco_centavos*r.taxa_bp/10000);
   const ids=[...new Set(offers.map(r=>r.id))].sort();
   const cards=p.locator('#events-grid article[data-event-id]');
   assert.deepEqual((await cards.evaluateAll(els=>els.map(el=>el.dataset.eventId))).sort(),ids,'Home diverge da consulta pública');
   assert.ok(await p.locator('#catalog-status').isHidden(),'Mensagem de carregamento não desapareceu');
   console.log('Agenda mobile /catalog pronta: '+JSON.stringify({documentoMs:docMs,gridMs:readyMs,catalogoMs:ms,http:catalogResponse.status(),eventos:ids.length}));
   for(const [id,ref] of Object.entries(expected)){
    const lot=offers.filter(r=>r.id===id).sort((a,b)=>total(a)-total(b))[0];
    assert.ok(lot,'Evento aberto não consta do catálogo: '+id);
    assert.equal(total(lot),ref.centavos,'Preço do catálogo divergente: '+id);
    const card=p.locator('article[data-event-id="'+id+'"]');
    progress[id]={stage:'localizar imagem',last:null};
    const img=card.locator('.catalog-photo img');
    await img.waitFor({state:'visible',timeout:budget.remaining('imagem '+id)});
    progress[id].stage='rolar até capa';
    await img.scrollIntoViewIfNeeded({timeout:budget.remaining('rolagem '+id)});
    let geom;
    progress[id].stage='decodificar e verificar visibilidade';
    do{
     geom=await img.evaluate(i=>{
      const a=i.getBoundingClientRect(),b=i.parentElement.getBoundingClientRect(),s=getComputedStyle(i);
      const vx=Math.max(0,Math.min(a.right,innerWidth)-Math.max(a.left,0)),vy=Math.max(0,Math.min(a.bottom,innerHeight)-Math.max(a.top,0));
      const x=Math.min(innerWidth-1,Math.max(0,a.left+a.width/2)),y=Math.min(innerHeight-1,Math.max(0,a.top+a.height/2));
      const top=document.elementFromPoint(x,y);
      const intersection=(vx*vy)/Math.max(1,a.width*a.height);
      const photo=i.closest('.catalog-photo');
      // A hit on the image's own wrapper is legitimate when the image has
      // pointer-events:none; an unrelated overlay (even a sibling) is not. The trial remains mandatory.
      const hit=Boolean(top&&(top===i||(photo&&photo.contains(top)&&top.contains(i))));
      return {w:b.width,h:b.height,iw:a.width,ih:a.height,nw:i.naturalWidth,nh:i.naturalHeight,fit:s.objectFit,
       complete:i.complete,intersection:Math.round(intersection*100),hitInsidePhoto:hit,
       ready:i.complete&&i.naturalWidth>0&&s.visibility==='visible'&&Number(s.opacity)>0&&intersection>=.9&&hit};
     },undefined,{timeout:budget.remaining('capa visível '+id)});
     progress[id].last=geom;
     if(!geom.ready)await new Promise(r=>setTimeout(r,Math.min(40,budget.remaining('capa visível '+id))));
    }while(!geom.ready);
    const coverMs=budget.elapsed();
    assert.equal(await card.locator('.catalog-image-fallback').count(),0);
    const src=new URL(await img.evaluate(i=>i.currentSrc||i.src,undefined,{timeout:budget.remaining('src '+id)}),origin);
    assert.equal(src.href,new URL(lot.capa_url,origin).href);
    assert.equal(src.origin,origin,'Capa fora do domínio');
    const of=manifesto[id];assert.ok(of);
    const oficial=fs.readFileSync(path.join(ROOT,of.mobile.slice(1)));
    assert.equal(oficial.length,of.bytes);
    assert.ok(Math.abs(geom.nw/geom.nh-.8)<.012,'Arte não 4:5: '+JSON.stringify(geom));
    assert.ok(Math.abs(geom.w/geom.h-.8)<.012,'Card não 4:5: '+JSON.stringify(geom));
    assert.ok(Math.abs(geom.iw-geom.w)<3&&Math.abs(geom.ih-geom.h)<3,'Card cortado/letterbox: '+JSON.stringify(geom));
    const link='/checkout?lot='+encodeURIComponent(lot.lot_id);
    const button=card.locator('a[href="'+link+'"]');
    assert.equal(await button.count(),1,'Link do lote incorreto');
    // Trial realiza as checagens de ação/overlay do Playwright, sem disparar clique ou navegar.
    progress[id].stage='trial de toque no link';
    await button.click({trial:true,timeout:budget.remaining('botão acionável '+id)});
    const buttonMs=budget.elapsed();
    const preco=await card.locator('.catalog-price').innerText({timeout:budget.remaining('preço '+id)});
    assert.ok(preco.replace(/\s/g,'').includes((ref.centavos/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}).replace(/\s/g,'')),'Preço exibido incorreto: '+preco);
    progress[id].stage='utilizável';
    milestones.push({id,coverVisible:true,buttonActionable:true,coverMs,buttonMs});
    images.push({id,url:src.href,oficial,centavos:ref.centavos,geom});
   }
   fullMs=budget.elapsed();
   proveReady({gridMs:readyMs,events:milestones,totalMs:fullMs,budget:orcamento});
   assert.equal(new URL(p.url()).pathname,'/','Trial não pode navegar');
   // Integridade da capa pelos bytes recebidos na primeira visita; não faz segundo GET.
   for(const {id,url,oficial,centavos,geom} of images){
    const receipt=receivedAsset(audit,url,crypto.createHash('sha256').update(oficial).digest('hex'));
    assert.match(receipt.contentType,/^image\/jpeg(?:;|$)/i);
    assert.equal(receipt.bytes,oficial.length,'Tamanho da capa recebida diverge: '+id);
    console.log('Capa e preço oficiais: '+JSON.stringify({id,preco:centavos,geom}));
   }
   assertSafe(audit);
   console.log('AGENDA USÁVEL '+JSON.stringify({url:origin+'/',documentoMs:docMs,gridMs:readyMs,prontaCompletaMs:fullMs,eventos:milestones,audit,transporte:'HTTP real protegido sem redirecionamento'}));
   if(process.env.CT_EVIDENCIA)await p.screenshot({path:process.env.CT_EVIDENCIA});
  }catch(e){
   const grid=p.locator('#events-grid'),status=p.locator('#catalog-status-message');
   console.error('Falha agenda /catalog: '+JSON.stringify({totalMs:budget.elapsed(),docMs,readyMs,fullMs,milestones,progress,catalogHTTP:catalogResponse?.status()??null,catalogMs:await grid.getAttribute('data-catalog-ms',{timeout:500}).catch(()=>null),estado:await status.textContent({timeout:500}).catch(()=>null),statusOculto:await p.locator('#catalog-status').isHidden().catch(()=>null),errors,audit}));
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
   for(let i=1;i<=5;i++)try{console.log('Primeira visita anônima '+i+'/5');await live(b);}catch(e){console.error(e);failures.push(e.message);}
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
