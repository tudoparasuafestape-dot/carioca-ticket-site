'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ORIGIN,decision,newAudit,handler,readAsset,assertSafe,deadline,proveReady}=require('./ct-qa-readonly-guard.cjs');
for(const p of ['/','/catalog','/capa-bsw-folia.jpg','/assets/ct-catalogo-novo.js?v=1','/assets/img/cover.jpg'])test('agenda allows '+p,()=>assert.ok(decision('agenda','GET',ORIGIN+p).allowed));
for(const [m,u] of [['POST',ORIGIN+'/catalog'],['OPTIONS',ORIGIN+'/catalog'],['GET',ORIGIN+'/orders/123'],['GET',ORIGIN+'/pix'],['GET',ORIGIN+'/checkout'],['GET',ORIGIN+'/quote'],['GET',ORIGIN+'/assets/private/order'],['GET','http://cariocaticket.com.br/catalog'],['GET','https://cariocaticket.com.br.evil.example/catalog'],['GET','https://elsewhere.example/assets/test.js'],['GET','https://u:p@cariocaticket.com.br/catalog'],['GET',ORIGIN+'/assets/%2Forders.js']])test('agenda rejects '+m+' '+u,()=>assert.equal(decision('agenda',m,u).allowed,false));
test('checkout permits exact quote and refuses orders',()=>{assert.ok(decision('checkout','GET',ORIGIN+'/quote?lot=BSW-ABADA&qtd=1').allowed);assert.equal(decision('checkout','GET',ORIGIN+'/orders').allowed,false);});
function route(method,url,status=200){const calls=[];return {calls,request:()=>({method:()=>method,url:()=>url}),fetch:async opts=>{calls.push(['fetch',opts]);return {status:()=>status};},fulfill:async ()=>calls.push(['fulfill']),abort:async ()=>calls.push(['abort'])};}
test('blocked business GET and POST never call network',async()=>{const a=newAudit();for(const [m,p] of [['GET','/orders'],['POST','/catalog']]){const r=route(m,ORIGIN+p);await handler('agenda',a)(r);assert.deepEqual(r.calls,[['abort']]);}assert.equal(a.allowedReads,0);assert.equal(a.blockedBusiness.length,1);assert.equal(a.blockedWrites.length,1);assert.throws(()=>assertSafe(a));});
test('no redirect follow even when initial request authorized',async()=>{const a=newAudit(),r=route('GET',ORIGIN+'/catalog',302);await handler('agenda',a)(r);assert.equal(r.calls[0][1].maxRedirects,0);assert.deepEqual(r.calls[1],['abort']);assert.equal(a.blockedRedirects.length,1);assert.throws(()=>assertSafe(a));});
test('successful read is fulfilled; zero forwarded writes',async()=>{const a=newAudit(),r=route('GET',ORIGIN+'/catalog');await handler('agenda',a)(r);assert.equal(r.calls[0][1].maxRedirects,0);assert.deepEqual(r.calls[1],['fulfill']);assertSafe(a);assert.equal(a.allowedReads,1);});
test('direct image requests also reject redirect and external host',async()=>{let calls=0;const ctx={request:{get:async (u,opts)=>{calls++;assert.equal(opts.maxRedirects,0);return {status:()=>302}}}};await assert.rejects(()=>readAsset(ctx,'https://evil.example/capa-bsw-folia.jpg','agenda'));assert.equal(calls,0);await assert.rejects(()=>readAsset(ctx,ORIGIN+'/capa-bsw-folia.jpg','agenda'));assert.equal(calls,1);});
const valid={gridMs:1000,events:[{id:'a',coverVisible:true,buttonActionable:true,coverMs:2000,buttonMs:3000},{id:'b',coverVisible:true,buttonActionable:true,coverMs:4000,buttonMs:5000}],totalMs:5000};
test('budget includes both covers and both buttons',()=>assert.doesNotThrow(()=>proveReady(valid)));
test('grid fast but second cover/button late fails',()=>assert.throws(()=>proveReady({...valid,events:[valid.events[0],{...valid.events[1],coverMs:8001,buttonMs:8002}],totalMs:8002})));
test('overlay blocking button fails',()=>assert.throws(()=>proveReady({...valid,events:[valid.events[0],{...valid.events[1],buttonActionable:false}]})));
test('missing or hidden cover fails',()=>assert.throws(()=>proveReady({...valid,events:[valid.events[0],{...valid.events[1],coverVisible:false}]})));
test('one shared deadline cannot restart per step',()=>{let now=0;const d=deadline(0,8000,()=>now);now=7999;assert.equal(d.remaining('capa'),1);now=8001;assert.throws(()=>d.remaining('botão'));});
test('auxiliares observados: GETs fechados somente origem oficial',()=>{
 for(const p of ['/pwa-register.js?v=20261221','/login','/auth/sessao','/anuncios/home']){
  assert.ok(decision('agenda','GET',ORIGIN+p).allowed,p);
  assert.equal(decision('agenda','POST',ORIGIN+p).allowed,false,p);
 }
 assert.equal(decision('agenda','GET',ORIGIN+'/login?next=/admin').allowed,false);
 assert.equal(decision('agenda','GET',ORIGIN+'/anuncios/home/').allowed,false);
 assert.equal(decision('agenda','GET',ORIGIN+'/anuncios/home?event=123').allowed,false);
 assert.equal(decision('agenda','GET','https://outro.test/anuncios/home').allowed,false);
});
test('telemetria conhecida é suprimida (nunca fetch); outras escritas continuam reprovadas',async()=>{
 const a=newAudit(),r=route('POST',ORIGIN+'/analytics/event');
 await handler('agenda',a)(r);
 assert.deepEqual(r.calls,[['abort']]);assert.equal(a.suppressedTelemetry.length,1);
 assert.equal(a.allowedReads,0);assert.equal(a.writesForwarded,0);assertSafe(a);
 const other=route('POST',ORIGIN+'/analytics/other');await handler('agenda',a)(other);
 assert.deepEqual(other.calls,[['abort']]);assert.throws(()=>assertSafe(a));
});
test('anúncio público com resposta não JSON é abortado e diagnosticado',async()=>{
 const a=newAudit(),r=route('GET',ORIGIN+'/anuncios/home');
 r.fetch=async()=>({status:()=>200,headers:()=>({'content-type':'text/html'})});
 await handler('agenda',a)(r);assert.deepEqual(r.calls,[['abort']]);
 assert.equal(a.reads[0].path,'/anuncios/home');assert.equal(a.reads[0].http,200);
 assert.throws(()=>assertSafe(a));
});
test('auxiliar JSON permitido, registra tempo HTTP',async()=>{
 const a=newAudit(),r=route('GET',ORIGIN+'/anuncios/home');
 r.fetch=async()=>({status:()=>200,headers:()=>({'content-type':'application/json; charset=utf-8'})});
 await handler('agenda',a)(r);assert.deepEqual(r.calls,[['fulfill']]);assert.equal(a.reads.length,1);assertSafe(a);
});
test('GET login admite apenas next relativo já conhecido e rejeita tokens/externos/duplicatas',()=>{
 for(const p of ['/login','/login?next=%2F','/login?next=%2Fportal'])assert.ok(decision('agenda','GET',ORIGIN+p).allowed);
 for(const p of ['/login?next=https://evil.example','/login?next=//evil.example','/login?next=/portal&token=x','/login?next=/portal&next=/','/login?next=/admin'])assert.equal(decision('agenda','GET',ORIGIN+p).allowed,false,p);
 assert.equal(decision('agenda','POST',ORIGIN+'/login?next=/portal').allowed,false);
});
test('extras só checkout, JSON público, lote permitido ou sem parâmetro',()=>{
 for(const p of ['/extras','/extras?lot=BSW-ABADA','/extras?lot=MAL-CAMISA'])assert.ok(decision('checkout','GET',ORIGIN+p).allowed,p);
 for(const p of ['/extras?lot=OUTRO','/extras?lot=MAL-CAMISA&order=x','/extras?token=x','/extras?lot=BSW-ABADA&lot=MAL-CAMISA'])assert.equal(decision('checkout','GET',ORIGIN+p).allowed,false,p);
 assert.equal(decision('agenda','GET',ORIGIN+'/extras').allowed,false);
 assert.equal(decision('checkout','POST',ORIGIN+'/extras?lot=BSW-ABADA').allowed,false);
});
test('hash da mesma resposta entregue, um fetch apenas',async()=>{
 const {receivedAsset}=require('./ct-qa-readonly-guard.cjs'),crypto=require('node:crypto');
 const a=newAudit(),r=route('GET',ORIGIN+'/capa-bsw-folia.jpg'),bytes=Buffer.from('imagem-ficticia');
 let fetches=0,bodyReads=0;
 const response={status:()=>200,headers:()=>({'content-type':'image/jpeg'}),body:async()=>{bodyReads++;return bytes;}};
 r.fetch=async opts=>{fetches++;assert.equal(opts.maxRedirects,0);return response;};
 r.fulfill=async opts=>assert.equal(opts.response,response);
 await handler('checkout',a)(r);
 const sha=crypto.createHash('sha256').update(bytes).digest('hex');
 const proof=receivedAsset(a,ORIGIN+'/capa-bsw-folia.jpg',sha);
 assert.equal(proof.bytes,bytes.length);assert.equal(fetches,1);assert.equal(bodyReads,1);assertSafe(a);
 assert.throws(()=>receivedAsset(a,ORIGIN+'/capa-bsw-folia.jpg','0'.repeat(64)),/diverge/);
 a.coverReceipts.push({...proof,sha256:'0'.repeat(64)});
 assert.throws(()=>receivedAsset(a,ORIGIN+'/capa-bsw-folia.jpg',sha),/diverge/);
});
test('extras não JSON e login não HTML abortam; sem seguir redirects',async()=>{
 for(const [mode,url,type] of [['checkout','/extras?lot=MAL-CAMISA','text/html'],['agenda','/login?next=/portal','application/json']]){
  const a=newAudit(),r=route('GET',ORIGIN+url);r.fetch=async opts=>{assert.equal(opts.maxRedirects,0);return {status:()=>200,headers:()=>({'content-type':type})};};
  await handler(mode,a)(r);assert.deepEqual(r.calls,[['abort']]);assert.throws(()=>assertSafe(a));
 }
});
