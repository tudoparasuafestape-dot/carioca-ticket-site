'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const ORIGIN = 'https://cariocaticket.com.br';
const COVER = new Set(['/capa-bsw-folia.jpg','/capa-malokas.jpg']);
const STATIC = new Set(['/favicon.ico','/manifest.webmanifest','/robots.txt']);
 // Observed on the 24/12 anonymous Home. Narrow, same-origin, no auth/write:
 // login is an already-approved static GET in published-static.cjs; auth/sessao
 // is an existing checkout read. anuncios/home is a candidate anonymous JSON read;
 // its live response/contract must still be checked in the authorized round.
const AUX = new Set(['/pwa-register.js','/login','/auth/sessao','/anuncios/home']);
const LOTS=new Set(['BSW-ABADA','MAL-CAMISA']);
const LOGIN_NEXT=new Set(['/','/portal']); // root and historical /login?next=/portal only
function exactQuery(u, key, permitted, optional=false){
 const q=[...u.searchParams];
 return q.length===0?optional:q.length===1&&q[0][0]===key&&permitted.has(q[0][1]);
}
function diagnosticQuery(u){
 // Names only, no arbitrary query values/tokens. The known safe return/lots are
 // recognized by contract, not recorded from rejected request values.
 return [...new Set([...u.searchParams.keys()].map(k=>/^[a-zA-Z0-9_-]{1,40}$/.test(k)?k:'[invalid]'))].slice(0,8);
}
function coverReceiptKey(raw){
 try{
  const u=new URL(raw);
  if(u.origin!==ORIGIN||u.username||u.password)return null;
  const p=u.pathname;
  if(!(COVER.has(p)||/^\/assets\/ct-cover-[a-f0-9]{64}\.jpg$/.test(p)||/^\/assets\/event-covers\/[a-zA-Z0-9_.-]+\.(?:jpe?g|png|webp)$/i.test(p)))return null;
  if([...u.searchParams].some(([k,v])=>k!=='v'||!/^[a-zA-Z0-9._-]+$/.test(v)))return null;
  return u.href;
 }catch{return null;}
}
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
 if(path==='/extras'){
  // Observed GET blocked in each checkout. Proposed anonymous JSON contract,
  // no customer/session/order identifiers and no other lots. Still requires live
  // authorization and validation; never used on agenda.
  const queryOk=(mode==='checkout'||mode==='all')&&exactQuery(u,'lot',LOTS,true);
  return {allowed:queryOk,reason:queryOk?'extras-publicos-get':'extras-fora-do-contrato',path,queryKeys:diagnosticQuery(u)};
 }
 if(path==='/fotos/api/publico/home'){
  // Teaser público: leitura confirmada pelo proprietário, sem parâmetros.
  const ok=(mode==='agenda'||mode==='all')&&!u.search&&!u.hash;
  return {allowed:ok,reason:ok?'fotos-home-get':'fotos-home-fora-do-contrato',path,queryKeys:diagnosticQuery(u)};
 }
 if(AUX.has(path)){
  let queryOk=!u.search;
  if(path==='/pwa-register.js')queryOk=[...u.searchParams].every(([k,v])=>k==='v'&&/^[a-zA-Z0-9._-]+$/.test(v));
  if(path==='/login')queryOk=exactQuery(u,'next',LOGIN_NEXT,true);
  return {allowed:queryOk,reason:queryOk?'auxiliar-get':'consulta-auxiliar-fora-do-contrato',path,queryKeys:diagnosticQuery(u)};
 }
 if (BUSINESS.test(path)) return {allowed:false, reason:'rota-negocio',path};
 if (ROUTES[mode].has(path) || COVER.has(path) || STATIC.has(path) || ASSET.test(path))
  return {allowed:true,reason:'consulta',path};
 return {allowed:false,reason:'rota-nao-autorizada',path};
}
function newAudit() { return {allowedReads:0, writesForwarded:0, blockedWrites:[], blockedBusiness:[], blockedOther:[], blockedRedirects:[], suppressedTelemetry:[], reads:[], coverReceipts:[], errors:[]}; }
function handler(mode, audit) {
 return async route => {
  const req=route.request(), method=req.method(), d=decision(mode,method,req.url());
  const entry=method+' '+d.path+' ('+d.reason+')'+(d.queryKeys?.length?' [chaves:'+d.queryKeys.join(',')+']':'');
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
   if(['/anuncios/home','/extras','/fotos/api/publico/home'].includes(d.path)&&response.status()!==204&&
      !/^application\/json(?:;|$)/i.test(response.headers()['content-type']||'')){
    audit.errors.push('GET '+d.path+': contrato de resposta JSON não confirmado');
    return route.abort();
   }
   if(d.path==='/login'&&response.status()===200&&
      !/^text\/html(?:;|$)/i.test(response.headers()['content-type']||'')){
    audit.errors.push('GET /login: contrato HTML não confirmado');
    return route.abort();
   }
   const key=coverReceiptKey(req.url());
   if(key&&response.status()===200){
    const contentType=response.headers()['content-type']||'';
    if(!/^image\/(?:jpeg|png|webp)(?:;|$)/i.test(contentType)){
     audit.errors.push('Capa não retornou imagem: '+d.path);
     return route.abort();
    }
    // Read exactly the already-received response buffer; route.fulfill receives
    // this same APIResponse. No ctx.request.get, no duplicate network request.
    const bytes=await response.body();
    audit.coverReceipts.push({url:key,path:d.path,http:200,contentType,bytes:bytes.length,
     sha256:crypto.createHash('sha256').update(bytes).digest('hex')});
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
function receivedAsset(audit,raw,expectedSha){
 const key=coverReceiptKey(raw);assert.ok(key,'URL de capa fora do contrato');
 const rs=audit.coverReceipts.filter(x=>x.url===key);
 assert.ok(rs.length,'Sem bytes recebidos da capa: '+new URL(key).pathname);
 assert.ok(rs.every(x=>x.http===200&&x.bytes>0&&x.sha256===expectedSha),'Hash dos bytes recebidos diverge da capa oficial');
 return rs[rs.length-1];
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
module.exports={ORIGIN,decision,newAudit,handler,readAsset,receivedAsset,coverReceiptKey,assertSafe,deadline,proveReady,classify,assertAllowed,installGuard,assertNoViolations,waitCoverAndActionable};
