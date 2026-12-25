'use strict';
// Prova local (sem produção) das duas travas da revisão Vega no PR #392:
// 1) só rotas públicas somente leitura da lista explícita passam;
// 2) a métrica só fecha com capa visível + botão acionável.
const test = require('node:test');
const assert = require('node:assert/strict');
const guard = require('./ct-qa-readonly-guard.cjs');

test('trava 1: rotas públicas somente leitura da lista passam', () => {
  for (const url of [
    'https://cariocaticket.com.br/',
    'https://cariocaticket.com.br/?qa=abc',
    'https://cariocaticket.com.br/catalog',
    'https://cariocaticket.com.br/checkout?lot=BSW-ABADA',
    'https://cariocaticket.com.br/quote?lot=MAL-CAMISA&qtd=1',
    'https://cariocaticket.com.br/config',
    'https://cariocaticket.com.br/assets/ct-catalogo-novo.js',
    'https://cariocaticket.com.br/assets/ct-cover-abc123.jpg',
    'https://cariocaticket.com.br/manifest.webmanifest',
  ]) {
    assert.equal(guard.classify('GET', url).allowed, true, url);
  }
});

test('trava 1: qualquer outra rota, método ou host falha', () => {
  const blocked = [
    ['POST', 'https://cariocaticket.com.br/quote?lot=BSW-ABADA'],
    ['POST', 'https://cariocaticket.com.br/orders'],
    ['GET', 'https://cariocaticket.com.br/orders'],
    ['GET', 'https://cariocaticket.com.br/orders/123'],
    ['GET', 'https://cariocaticket.com.br/pix/123'],
    ['POST', 'https://cariocaticket.com.br/card-session'],
    ['GET', 'https://cariocaticket.com.br/admin'],
    ['GET', 'https://cariocaticket.com.br/portal'],
    ['HEAD', 'https://cariocaticket.com.br/'],
    ['PUT', 'https://cariocaticket.com.br/catalog'],
    ['DELETE', 'https://cariocaticket.com.br/catalog'],
    ['GET', 'https://script.google.com/macros/s/exec?ctAgendaPublicaRapida=1'],
    ['POST', 'https://script.google.com/macros/s/exec'],
    ['GET', 'https://fonts.googleapis.com/css2?family=Inter'],
    ['GET', 'https://cariocaticket.com.br/assets/%2e%2e%2fconfig.js'],
    ['GET', 'https://cariocaticket.com.br/assets/pagina.html'],
    ['GET', 'http://cariocaticket.com.br/catalog'],
  ];
  for (const [method, url] of blocked) {
    assert.equal(guard.classify(method, url).allowed, false, method + ' ' + url);
    assert.throws(() => guard.assertAllowed(method, url), /Trava de rotas/, method + ' ' + url);
  }
  assert.throws(() => guard.assertNoViolations(['GET https://exemplo.test/ — host fora da lista']),
    /Trava de rotas violada/);
  guard.assertNoViolations([]);
});

function fakeLocator(el) {
  return { evaluate: async fn => fn(el),waitFor:async()=>{},scrollIntoViewIfNeeded:async()=>{},
    click:async opts=>{assert.equal(opts.trial,true);if(el.disabled)throw new Error('botão desabilitado');} };
}
function fakeCover(ready) {
  return fakeLocator({
    complete: ready, naturalWidth: ready ? 800 : 0,
    getBoundingClientRect: () => ({ width: 160, height: 200 }),
    checkVisibility: () => ready,
  });
}
function fakeButton(enabled) {
  return fakeLocator({
    disabled: !enabled,
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width: 160, height: 48 }),
    checkVisibility: () => true,
  });
}

test('trava 2: métrica fecha só com capa visível + botão acionável', async () => {
  const startedAt = Date.now();
  const ms = await guard.waitCoverAndActionable({
    cover: fakeCover(true), button: fakeButton(true),
    startedAt, budgetMs: 2000, label: 'fixture',
  });
  assert.ok(Number.isFinite(ms) && ms >= 0 && ms <= 2000, 'ms=' + ms);
});

test('trava 2: capa pronta com botão desabilitado não fecha a métrica', async () => {
  await assert.rejects(
    guard.waitCoverAndActionable({
      cover: fakeCover(true), button: fakeButton(false),
      startedAt: Date.now(), budgetMs: 300, label: 'fixture',
    }),
    /capa visível \+ botão acionável não alcançados/);
});

test('trava 2: botão acionável com capa não carregada não fecha a métrica', async () => {
  await assert.rejects(
    guard.waitCoverAndActionable({
      cover: fakeCover(false), button: fakeButton(true),
      startedAt: Date.now(), budgetMs: 300, label: 'fixture',
    }),
    /capa visível \+ botão acionável não alcançados/);
});
test('trava 2: trial bloqueado por overlay não fecha a métrica', async () => {
  const button=fakeButton(true); button.click=async opts=>{assert.equal(opts.trial,true);throw new Error('overlay interceptou eventos');};
  await assert.rejects(()=>guard.waitCoverAndActionable({cover:fakeCover(true),button,startedAt:Date.now(),budgetMs:1000,label:'overlay'}),/não alcançados/);
});
test('trava 2: ação tardia não fecha métrica mesmo se trial retornar', async () => {
  const button=fakeButton(true); button.click=async opts=>{assert.equal(opts.trial,true);await new Promise(r=>setTimeout(r,40));};
  await assert.rejects(()=>guard.waitCoverAndActionable({cover:fakeCover(true),button,startedAt:Date.now(),budgetMs:20,label:'trial tardio'}),/não alcançados/);
});

test('teaser Home: somente GET exato, origem oficial e sem parâmetros', () => {
  const url=guard.ORIGIN+'/fotos/api/publico/home';
  for(const mode of ['agenda','all']) assert.equal(guard.decision(mode,'GET',url).allowed,true);
  for(const [mode,method,target] of [
    ['checkout','GET',url],['agenda','POST',url],['agenda','HEAD',url],
    ['agenda','PUT',url],['agenda','DELETE',url],['agenda','GET',url+'?id=1'],
    ['agenda','GET',url+'/'],['agenda','GET',url+'/extra'],['agenda','GET',url+'#x'],
    ['agenda','GET',url.replace('https:','http:')],
    ['agenda','GET',url.replace('cariocaticket.com.br','externo.example')],
    ['agenda','GET',url.replace('https://','https://user@')],
    ['agenda','GET',guard.ORIGIN+'/fotos/api/publico/admin'],
  ]) assert.equal(guard.decision(mode,method,target).allowed,false,method+' '+target);
});

test('teaser Home: resposta JSON ou 204, sem retry, redirecionamento ou escrita', async () => {
  const url=guard.ORIGIN+'/fotos/api/publico/home';
  for(const [status,contentType,pass] of [[200,'application/json; charset=utf-8',true],[204,'',true],[200,'text/html',false],[302,'application/json',false]]){
    const a=guard.newAudit();let fetched=0,fulfilled=0,aborted=0;
    const response={status:()=>status,headers:()=>({'content-type':contentType})};
    await guard.handler('agenda',a)({
      request:()=>({method:()=> 'GET',url:()=>url,resourceType:()=> 'fetch'}),
      fetch:async o=>{assert.equal(o.maxRedirects,0);assert.equal(o.maxRetries,0);fetched++;return response;},
      fulfill:async o=>{assert.equal(o.response,response);fulfilled++;},
      abort:async()=>{aborted++;}
    });
    assert.equal(fetched,1);assert.equal(a.writesForwarded,0);
    assert.equal(fulfilled,pass?1:0);assert.equal(aborted,pass?0:1);
    if(pass)guard.assertSafe(a);else assert.throws(()=>guard.assertSafe(a));
  }
  const audit=guard.newAudit();let fetched=0;let aborted=0;
  await guard.handler('agenda',audit)({
    request:()=>({method:()=> 'POST',url:()=>url}),
    fetch:async()=>{fetched++;throw Error('não deve sair');},
    abort:async()=>{aborted++;}
  });
  assert.equal(fetched,0);assert.equal(aborted,1);assert.equal(audit.writesForwarded,0);
  assert.throws(()=>guard.assertSafe(audit),/Método não autorizado/);
});
