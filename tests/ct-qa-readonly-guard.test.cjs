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
