'use strict';
// Isolated browser fixtures only: every request is fulfilled locally or aborted.
// Never forward a request, contact production, or create a real payment/order.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { temporalEnvelope } = require('./fixtures/public-temporal-envelope.cjs');
const path = require('node:path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const ORIGIN = 'http://127.0.0.1:4179';
const NAMES=['Camisa','Camisa + Pescador','Camisa + Pescador + Stanley'];
const EVENT = 'EVT-LOCAL-NAVIGATION', ORDER = 'PED-LOCAL-NAVIGATION', TOKEN = 'LOCAL-RECOVERY-ONLY';
const RECOVERY = 'CT_CHECKOUT_RECOVERY_' + EVENT;
const ENDPOINTS = new Set(['https://script.google.com/macros/s/AKfycbz28keO65PIIElB8dWMBt8nnEBw9CzBxWnc6nOhAKKGNDkMZnYbWjrhTtr_v-lEI2IAJA/exec',
  'https://script.google.com/macros/s/AKfycbyhx6mnGJMsgpGmx-C1r6ZUXbrE66-X6Rkusp1ulVOGcDfJfIs-jgysWp1PfkqB1UC3hg/exec']);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, name) { const end = Date.now() + 6000; while (Date.now() < end) { if (await check()) return; await wait(25); } assert.fail(name); }
function catalog(nowMs) { return { sucesso: true, ...temporalEnvelope('checkout', nowMs), evento: { id: EVENT, nome: 'Evento sintético de navegação' }, visual: {}, identidadeCliente: { emailObrigatorio: false },
  tipos: NAMES.map((nome,i)=>({ id: 'LOCAL-TYPE'+i, nome, capacidadePorVenda: 1, tipoVestuario:'camisa', tamanhosVestuario:['P','M','G','GG'].map(tamanho=>({tamanho,limite:null})), lotes: [{ id: 'LOCAL-LOT'+i, nome: nome+' — 1º lote', preco: 'R$ 25,00', precoNumero: 25, quantidadeLimitada: false }, { id: 'LOCAL-LOT-NEXT'+i, nome: nome+' — 2º lote', preco: 'R$ 35,00', precoNumero: 35, quantidadeLimitada: false }] })) }; }
function order(method = 'PIX', complete = false) { return { sucesso: true, autorizado: true, encontrado: true, consultaToken: TOKEN,
  pedido: { pedidoId: ORDER, eventoId: EVENT, vestuario:[{unidade:1,tipo:'camisa',tamanho:'GG'}], status: complete ? 'CONCLUIDO' : 'AGUARDANDO_PAGAMENTO', expiraEm: new Date(Date.now() + 600000).toISOString() },
  pagamento: { forma: method, pix: null, invoiceUrl: '' }, ingressoEmitido: complete,
  ingressos: complete ? [{ codigo: 'CT-LOCAL-TEST', link: 'https://cariocaticket.com.br/ingresso/?codigo=CT-LOCAL-TEST&sig=LOCAL-NOT-VALID' }] : [] }; }
async function fixture(browser, routePath, mobile, options = {}) {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1365, height: 900 }, serviceWorkers: 'block' });
  const state = { payments: [], consults: 0, polls: 0, unexpected: [], errors: [], release: null, home: 0 };
  const page = await context.newPage();
  if(options.clock) await page.clock.install();
  if(options.noStorage) await context.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('Fixture storage blocked', 'SecurityError'); }; });
  page.on('pageerror', e => state.errors.push(e.message));
  if (options.recover) await context.addInitScript(({ key, value }) => { if (window === window.top && !localStorage.getItem(key)) localStorage.setItem(key, value); },
    { key: RECOVERY, value: JSON.stringify({ pedidoId: ORDER, token: TOKEN }) });
  if (options.noDialog) await context.addInitScript(() => { HTMLDialogElement.prototype.showModal = undefined; });
  await context.routeWebSocket('**/*', socket => { state.unexpected.push('websocket'); socket.close(); });
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    try {
      if (url.origin === ORIGIN && req.method() === 'GET') {
        if (url.pathname === '/') { state.home++; return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Home fixture</title><h1>Página inicial local</h1>' }); }
        const files = { '/assets/ct-event-cover-4x5-v1.css':'assets/ct-event-cover-4x5-v1.css', '/assets/ct-event-cover-focus-v1.js':'assets/ct-event-cover-focus-v1.js', '/assets/public-catalog-clock.js': 'assets/public-catalog-clock.js', '/assets/ct-checkout-catalog-clock-overlap-r1.js': 'assets/ct-checkout-catalog-clock-overlap-r1.js', '/assets/advance-sales.js':'assets/advance-sales.js', '/assets/public-i18n.js':'assets/public-i18n.js','/assets/checkout-language.js':'assets/checkout-language.js','/assets/checkout-language.css':'assets/checkout-language.css','/assets/checkout-translations.js':'assets/checkout-translations.js', '/checkout/': 'checkout/index.html', '/checkout-v2/': 'checkout-v2/index.html',
          '/assets/checkout-home-navigation.js': 'assets/checkout-home-navigation.js', '/assets/checkout-home-navigation.css': 'assets/checkout-home-navigation.css',
          '/assets/checkout-commercial-policy.js': 'assets/checkout-commercial-policy.js',
          '/assets/public-privacy.js':'assets/public-privacy.js', '/assets/public-privacy.css':'assets/public-privacy.css' };
        if (Object.hasOwn(files, url.pathname)) {
          if (options.missingHelper && url.pathname.endsWith('checkout-home-navigation.js')) return route.fulfill({ contentType: 'application/javascript', body: '// Simulated missing helper' });
          const type = url.pathname.endsWith('.css') ? 'text/css' : url.pathname.endsWith('.js') ? 'application/javascript' : 'text/html';
          return route.fulfill({ contentType: type, body: fs.readFileSync(path.join(ROOT, files[url.pathname])) });
        }
        if (['/pwa-register.js', '/assets/ct-analytics.js'].includes(url.pathname)) return route.fulfill({ contentType: 'application/javascript', body: '// Explicit no-op fixture: no registration/telemetry.' });
        if (url.pathname === '/manifest.webmanifest') return route.fulfill({ contentType: 'application/manifest+json', body: '{}' });
        if (url.pathname === '/assets/carioca-ticket-icon-192.png') return route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zs3sAAAAASUVORK5CYII=', 'base64') });
        throw Error('unknown-local-path');
      }
      assert(ENDPOINTS.has(req.url()) && req.method() === 'POST', 'unknown-destination');
      const fields = new URLSearchParams(req.postData() || '');
      assert.deepEqual([...fields.keys()].sort(), ['argsJson', 'ctMinhaCariocaAction', 'ctMinhaCariocaRequestId', 'metodo']);
      assert.equal(fields.get('ctMinhaCariocaAction'), 'publicRpc');
      const args = JSON.parse(fields.get('argsJson')), method = fields.get('metodo');
      let result;
      if (method === 'ctCheckoutPublicoCarregarEventoPROD') { assert.equal(args[0], EVENT); result = catalog(await page.evaluate(() => Date.now())); }
      else if (method === 'ctCheckoutPixPublicoIniciarPROD') {
        state.payments.push(args[0]);
        if(options.timeoutPayment) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><!-- Simulated missing response: real bridge timeout must release the UI. -->' });
        if (options.holdPayment) await new Promise(resolve => { state.release = resolve; });
        result = options.failPayment ? { sucesso: false } : order(options.method, options.complete);
      } else if (method === 'ctCheckoutPixPublicoConsultarPROD') { state.consults++; assert.deepEqual(args, [ORDER, TOKEN]); if(options.holdConsult) await new Promise(resolve => { state.releaseConsult = resolve; }); result = order(options.method, options.complete); if(options.recoveredStatus) result.pedido.status = options.recoveredStatus; }
      else if (['ctCheckoutPixPublicoStatusLocalPROD', 'ctCheckoutPixPublicoReconciliarPROD'].includes(method)) { state.polls++; assert.deepEqual(args, [ORDER, TOKEN]); if(method === 'ctCheckoutPixPublicoReconciliarPROD' && state.holdReconcile) await new Promise(resolve => { state.releaseReconcile = resolve; }); result = order(options.method, options.complete); }
      else throw Error('undeclared-rpc');
      const payload = JSON.stringify({ ctMinhaCariocaPost: true, id: fields.get('ctMinhaCariocaRequestId'), ok: true, resultado: result }).replace(/</g, '\\u003c');
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><script>window.top.postMessage(' + payload + ',"*")</script>' });
    } catch (e) { state.unexpected.push(e.message); await route.abort('blockedbyclient'); }
  });
  await page.goto(ORIGIN + routePath + '?evento=' + EVENT);
  await page.locator('#typeSelect option[value="LOCAL-TYPE0"]').waitFor({ state: 'attached' });
  assert.equal(await page.locator('#eventName').textContent(), 'Evento sintético de navegação', 'UTF-8 fixture text');
  if(!options.holdConsult) await page.locator('#loading').waitFor({ state: 'hidden' });
  return { page, state, context,
    async fill() {
      await page.locator('#typeSelect').selectOption('LOCAL-TYPE0'); await page.locator('#lotSelect').selectOption('LOCAL-LOT0');
      await page.locator('#buyerName').fill('Comprador Sintético'); await page.locator('#buyerCpf').fill('52998224725'); await page.locator('#buyerWhatsapp').fill('81999999999');
      if (options.method === 'CREDIT_CARD') await page.locator('#paymentCard').check();
    },
    async open() { await page.locator('#checkoutHome').click(); await page.locator('#checkoutLeaveDialog').waitFor({ state: 'visible' }); },
    async finish() { assert.deepEqual(state.errors, [], 'uncaught JS errors'); assert.deepEqual(state.unexpected, [], 'undeclared traffic'); await context.close(); }
  };
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
 try {
  for(const route of ['/checkout/','/checkout-v2/']){
   const f=await fixture(browser,route,true), p=f.page;
   for(const [i,nome] of NAMES.entries()){
    await p.locator('#typeSelect').selectOption('LOCAL-TYPE'+i);
    await p.locator('#lotSelect').selectOption('LOCAL-LOT'+i);
    await p.locator('#ctGradeUnidade-1').waitFor();
    const opts=await p.locator('#ctGradeUnidade-1 option').evaluateAll(os=>os.map(o=>[o.value,o.disabled]));
    assert.deepEqual(opts,[['',false],['P',false],['M',false],['G',false],['GG',false]]);
    assert.match(await p.locator('#lotSelect option:checked').textContent(),new RegExp(nome.replaceAll('+','[+]')));
    await p.locator('#payButton').click();
    await p.getByText('Escolha o tamanho da camisa para cada unidade antes de continuar.',{exact:true}).waitFor();
    assert.equal(f.state.payments.length,0,'sem escolha não envia RPC de pagamento');
    await p.locator('#modalOk').click();
    await p.locator('#ctGradeUnidade-1').selectOption('GG');
    assert.equal(await p.locator('#ctGradeResumo').textContent(),'Tamanho da camisa: GG');
    await p.locator('#lotSelect').selectOption('LOCAL-LOT-NEXT'+i);
    assert.match(await p.locator('#lotSelect option:checked').textContent(), /2º lote/);
    assert.equal(await p.locator('#ctGradeUnidade-1').inputValue(),'GG','escolha mantida entre lotes do mesmo tipo');
   }
   await p.locator('#buyerName').fill('Comprador Sintético'); await p.locator('#buyerCpf').fill('52998224725'); await p.locator('#buyerWhatsapp').fill('81999999999');
   await p.locator('#payButton').click();
   await until(()=>f.state.payments.length===1,'RPC interceptado exclusivamente pela fixture');
   assert.deepEqual(f.state.payments[0].tamanhosVestuario,['GG']);
   await p.getByText('Tamanho da camisa no pedido: GG',{exact:true}).waitFor();
   await f.finish();
   console.log('PASS '+route+' mobile: todos os combos/lotes, P M G GG, bloqueio sem RPC, resumo e resposta de pedido sintético');
  }
 } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
