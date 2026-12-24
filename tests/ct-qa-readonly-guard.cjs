'use strict';
const assert = require('node:assert/strict');
const ORIGIN = 'https://cariocaticket.com.br';
const COVER = new Set(['/capa-bsw-folia.jpg','/capa-malokas.jpg']);
const STATIC = new Set(['/favicon.ico','/manifest.webmanifest','/robots.txt']);
 // Observed on the 24/12 anonymous Home. Narrow, same-origin, no auth/write:
 // login is an already-approved static GET in published-static.cjs; auth/sessao
 // is an existing checkout read. anuncios/home is a candidate anonymous JSON read;
 // its live response/contract must still be checked in the authorized round.
const AUX = new Set(['/pwa-register.js','/login','/auth/sessao','/anuncios/home']);
const BUSINESS = /(?:^|\/)(?:orders?|checkout-pix|card-session|pix|payments?|reservations?|ingressos?|tickets?|checkin|rpc)(?:\/|$)/i;
const ASSET = /^\/assets\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.(?:js|mjs|css|jpe?g|png|webp|svg|ico|woff2?|ttf|json)$/i;
const ROUTES = {
 agenda: new Set(['/','/catalog']),
 checkout: new Set(['/checkout','/catalog','/quote','/mapa','/auth/sessao','/config']),
 all: new Set(['/','/catalog','/checkout','/quote','/mapa','/auth/sessao','/config'])
};
function decision(mode, method, raw) {
 let u;
 try { u = new URL(raw); } catch { return {allowed:false, reason:'url-invalida', path:'[invalid]'}; }
 const path = u.pathname;
 if (!ROUTES[mode]) return {allowed:false,reason:'modo',path};
 if (u.origin !== ORIGIN || u.username || u.password) return {allowed:false, reason:'origem',path};
 if(method==='POST'&&path==='/analytics/event'&&!u.search)
  return {allowed:false,reason:'telemetria-bloqueada',path};
 if (method!=='GET') return {allowed:false, reason:'metodo',path};
 if(AUX.has(path)){
  const queryOk=path==='/pwa-register.js'
   ? [...u.searchParams].every(([k,v])=>k==='v'&&/^[a-zA-Z0-9._-]+$/.test(v))
   : !u.search;
  return {allowed:queryOk,reason:queryOk?'auxiliar-get':'consulta-auxiliar-fora-do-contrato',path};
 }
 if (BUSINESS.test(path)) return {allowed:false, reason:'rota-negocio',path};
 if (ROUTES[mode].has(path) || COVER.has(path) || STATIC.has(path) || ASSET.test(path))
  return {allowed:true,reason:'consulta',path};
 return {allowed:false,reason:'rota-nao-autorizada',path};
}
function newAudit() { return {allowedReads:0, writesForwarded:0, blockedWrites:[], blockedBusiness:[], blockedOther:[], blockedRedirects:[], suppressedTelemetry:[], reads:[], errors:[]}; }
function handler(mode, audit) {
 return async route => {
  const req=route.request(), method=req.method(), d=decision(mode,method,req.url());
  const entry=method+' '+d.path+' ('+d.reason+')';
  if(!d.allowed) {
   // Expected analytics is NEVER sent. Report exact suppressed attempt separately;
   // every other write/unknown endpoint still fails assertSafe.
   if(d.reason==='telemetria-bloqueada'){
    audit.suppressedTelemetry.push(entry);
    return route.abort();
   }
   if(method!=='GET') audit.blockedWrites.push(entry);
   if(BUSINESS.test(d.path)) audit.blockedBusiness.push(entry);
   else if(method==='GET') audit.blockedOther.push(entry);
   return route.abort();
  }
  // Playwright routing does not guarantee that every redirect is intercepted.
  // Fetch the allowlisted request only, refuse redirects before a second request,
  // fulfill Chromium with that response and leave the browser CSP intact.
  const started=performance.now();
  const resource=typeof req.resourceType==='function'?req.resourceType():'unknown';
  try {
   audit.allowedReads++;
   const response=await route.fetch({maxRedirects:0,maxRetries:0,timeout:10000});
   audit.reads.push({path:d.path,resource,http:response.status(),ms:Math.ceil(performance.now()-started)});
   if(response.status()>=300 && response.status()<400){
    audit.blockedRedirects.push(method+' '+d.path);
    return route.abort();
   }
   if(d.path==='/anuncios/home'&&response.status()!==204&&
      !/^application\/json(?:;|$)/i.test(response.headers()['content-type']||'')){
    audit.errors.push('GET /anuncios/home: contrato de resposta JSON não confirmado');
    return route.abort();
   }
   return await route.fulfill({response});
  } catch(e) {
   audit.reads.push({path:d.path,resource,http:null,ms:Math.ceil(performance.now()-started)});
   audit.errors.push(method+' '+d.path+': transporte protegido falhou');
   return route.abort().catch(()=>{});
  }
 };
}
async function readAsset(ctx, url, mode) {
 const d=decision(mode,'GET',url);
 assert.ok(d.allowed && (COVER.has(d.path)||ASSET.test(d.path)), 'Asset fora da allowlist: '+d.path);
 const res=await ctx.request.get(url,{maxRedirects:0,timeout:5000});
 assert.equal(res.status(),200,'Asset indisponível ou redirecionado: '+d.path);
 return res;
}
function assertSafe(audit){
 assert.equal(audit.writesForwarded,0);
 assert.deepEqual(audit.blockedBusiness,[],'Tentativa de rota proibida');
 assert.deepEqual(audit.blockedWrites,[],'Método não autorizado foi bloqueado');
 assert.deepEqual(audit.blockedRedirects,[],'Redirecionamento recusado');
 assert.deepEqual(audit.blockedOther,[],'Rota ou origem não autorizada foi bloqueada');
 assert.deepEqual(audit.errors,[],'Falha de transporte protegido');
}
function deadline(start,budget=8000,now=()=>performance.now()){
 return {
  remaining(stage) {const left=Math.floor(budget-(now()-start)); assert.ok(left>0,'Prazo de '+budget+' ms excedido em '+stage);return left;},
  elapsed(){return Math.ceil(now()-start);}
 };
}
function proveReady({gridMs,events,totalMs,budget=8000}){
 assert.ok(Number.isFinite(gridMs)&&gridMs>=0&&gridMs<=budget,'Grid fora do prazo');
 assert.equal(events.length,2,'Dois eventos devem ficar utilizáveis');
 for(const e of events){
  assert.ok(e.coverVisible&&e.buttonActionable,'Capa/botão não utilizável: '+e.id);
  assert.ok(Number.isFinite(e.coverMs)&&Number.isFinite(e.buttonMs)&&e.coverMs>=gridMs&&e.buttonMs>=e.coverMs&&e.buttonMs<=budget,'Capa/botão fora do prazo: '+e.id);
 }
 assert.equal(new Set(events.map(e=>e.id)).size,2,'Eventos duplicados');
 assert.ok(Number.isFinite(totalMs)&&totalMs>=Math.max(gridMs,...events.map(e=>e.buttonMs))&&totalMs<=budget,'Prontidão completa fora do prazo: '+totalMs+' ms');
}
function classify(method,url){ return decision('all',method,url); }
function assertAllowed(method,url){const d=classify(method,url);assert.ok(d.allowed,'Trava de rotas: '+d.reason);return d;}
async function installGuard(ctx,mode='checkout'){const audit=newAudit();await ctx.route('**/*',handler(mode,audit));return audit;}
function assertNoViolations(v,label){if(Array.isArray(v))assert.deepEqual(v,[],'Trava de rotas violada '+(label||''));else assertSafe(v);}
async function waitCoverAndActionable({cover,button,startedAt,budgetMs,label}){
 const d=deadline(startedAt,budgetMs,Date.now);
 let visible=false;
 try {
  await cover.waitFor({state:'visible',timeout:d.remaining('capa '+label)});
  await cover.scrollIntoViewIfNeeded({timeout:d.remaining('rolagem da capa '+label)});
  while(!visible){
   visible=await cover.evaluate(el=>{
    const r=el.getBoundingClientRect();
    const visible=el.checkVisibility?el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}):r.width>0&&r.height>0;
    const inView=typeof innerWidth==='undefined'||(r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight);
    return Boolean(el.complete&&el.naturalWidth>0&&r.width>0&&r.height>0&&visible&&inView);
   },undefined,{timeout:d.remaining('capa visível '+label)});
   if(!visible)await new Promise(resolve=>setTimeout(resolve,Math.min(40,d.remaining('capa visível '+label))));
  }
  // Actionability includes stability, events received, enabled and visibility.
  // No click or navigation occurs. The trial is INSIDE the same deadline.
  await button.click({trial:true,timeout:d.remaining('botão acionável '+label)});
  const ms=d.elapsed();
  assert.ok(ms<=budgetMs,'Prazo excedido');
  return ms;
 }catch(e){throw new Error('Métrica mobile não fechou em '+budgetMs+' ms ('+label+'): capa visível + botão acionável não alcançados; '+e.message);}
}
module.exports={ORIGIN,decision,newAudit,handler,readAsset,assertSafe,deadline,proveReady,classify,assertAllowed,installGuard,assertNoViolations,waitCoverAndActionable};
