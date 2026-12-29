'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
const { CHECKS, ROUTES, readStatic, runSmoke } = require('./published-static.cjs');

function fixtureBody(check) {
  if (check.kind === 'config') {
    return JSON.stringify({
      sales: true,
      asaas_environment: 'production',
    });
  }
  if (check.kind === 'sw') {
    return 'const r="ct-pwa-v159-fixture";self.addEventListener("fetch",e=>{});';
  }
  if (check.kind === 'quote') {
    return JSON.stringify({
      lot: check.lot,
      qtd: 1,
      face_centavos: 5000,
      taxa_centavos: 400,
      total_centavos: 5400,
      disponibilidade_status: 'aberto',
    });
  }
  return '<!doctype html><title>Carioca Ticket</title>' +
    (check.markers || []).join(' ');
}

(async () => {
  let mode = 'ok';
  let configOverride;
  let reachedWrite = 0;
  const calls = [];
  const readsByPath = new Map();
  const server = http.createServer((req, res) => {
    calls.push({ method: req.method, path: req.url });
    if (req.url === '/write') {
      reachedWrite += 1;
      res.end('MUTATION');
      return;
    }
    if (mode === 'redirect') {
      res.writeHead(302, { Location: '/write' });
      res.end();
      return;
    }
    if (mode === 'sw-404' && req.url === '/sw.js') {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found');
      return;
    }
    const check = CHECKS.find(item => item.path === req.url);
    if (!check) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const reads = (readsByPath.get(req.url) || 0) + 1;
    readsByPath.set(req.url, reads);
    let body = fixtureBody(check);
    if (mode === 'config-override' && check.kind === 'config') {
      body = JSON.stringify(configOverride);
    }
    if (mode === 'changing' && check.path === '/' && reads > 1) {
      body += ' revisao-mista';
    }
    if (mode === 'sw-html-changing' && check.kind === 'sw') {
      body = '<!doctype html><title>erro ' + reads + '</title>';
    }
    if (mode === 'sw-changing-js' && check.kind === 'sw' && reads > 1) {
      body += '// revisao-mista';
    }
    if (mode === 'sw-no-release' && check.kind === 'sw') {
      body = 'self.addEventListener("fetch",e=>{});';
    }
    if (mode === 'sw-bad-syntax' && check.kind === 'sw') {
      body = 'const r="ct-pwa-v159-fixture";function broken( {';
    }
    if (mode === 'sw-wrong-mime' && check.kind === 'sw') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(body);
      return;
    }
    res.writeHead(200, { 'Content-Type': check.type + '; charset=utf-8' });
    res.end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const result = await runSmoke(base);
    assert.equal(result.success, true);
    assert.equal(result.mode, 'servidor-novo-integridade');
    assert.match(result.revision, /^[a-f0-9]{64}$/);
    assert.equal(result.results.length, ROUTES.length);
    assert(calls.every(call => call.method === 'GET' && ROUTES.includes(call.path)));
    // Sem leitor duplicado: 13 rotas, 10 estaticas x2 + 3 = 23 GETs no total.
    assert.equal(ROUTES.length, 13);
    assert.equal(calls.length, 23);
    assert.equal(result.rpcCalls, 0);
    assert.equal(result.javascriptExecuted, false);
    assert.equal(result.redirectsFollowed, 0);

    const production = { sales: true, asaas_environment: 'production' };
    mode = 'config-override';
    const configCheck = CHECKS.filter(check => check.kind === 'config');
    const invalidConfigs = [
      [{...production, sales: false}, /sales open/],
      [{...production, sales: 'true'}, /sales open/],
      [{asaas_environment: 'production'}, /sales open/],
      [{sales: true}, /Asaas production/],
      [{...production, asaas_environment: 'sandbox'}, /Asaas production/],
      [{...production, asaas_environment: 'PRODUCTION'}, /Asaas production/],
      [{...production, asaas_environment: null}, /Asaas production/],
      [{sales: true, modo: 'producao', producao_pronta: true}, /Asaas production/],
      [{...production, modo: 'homologacao'}, /legacy config must be production/],
      [{...production, modo: null}, /legacy config must be production/],
      [{...production, producao_pronta: false}, /production ready/],
      [{...production, producao_pronta: 'true'}, /production ready/],
    ];
    for (const [config, expectedError] of invalidConfigs) {
      configOverride = config;
      await assert.rejects(runSmoke(base, undefined, configCheck), error => {
        assert.equal(error.report.success, false);
        assert.equal(error.report.failure.path, '/config');
        return expectedError.test(error.message);
      });
    }
    configOverride = {...production, modo: 'producao', producao_pronta: true};
    assert.equal((await runSmoke(base, undefined, configCheck)).success, true);
    console.log('PASS config: contrato atual, 12 negativas e compatibilidade sem divergência');

    mode = 'changing';
    readsByPath.clear();
    await assert.rejects(runSmoke(base), error => {
      assert.equal(error.report.failure.path, '/');
      assert.equal(error.report.revision, null); // fail-closed: sem revisao parcial
      return /revision changed/.test(error.message);
    });

    // P0 Vega: /sw.js 404 literal, HTML 200 (SHA divergente entre leituras) e
    // JS com SHA divergente fecham sem revisao; /config e cotacoes independentes
    // continuam tentadas e presentes, sem mascarar a falha do SW.
    for (const swMode of ['sw-404', 'sw-html-changing', 'sw-changing-js',
      'sw-no-release', 'sw-bad-syntax', 'sw-wrong-mime']) {
      mode = swMode;
      readsByPath.clear();
      await assert.rejects(runSmoke(base), error => {
        assert.equal(error.report.success, false, swMode);
        assert.equal(error.report.revision, null, swMode + ' nao publica revisao');
        assert(error.report.failures.some(f => f.path === '/sw.js'), swMode);
        const paths = error.report.results.map(r => r.path);
        assert(!paths.includes('/sw.js'), swMode);
        assert(paths.includes('/config'), swMode + ' config independente');
        assert(paths.includes('/quote?lot=BSW-ABADA&qtd=1'), swMode);
        assert(paths.includes('/quote?lot=MAL-CAMISA&qtd=1'), swMode);
        return true;
      });
    }
    console.log('PASS sw fail-closed: 404/HTML/SHA divergente/sem release/sintaxe/MIME sem revisao');


    mode = 'redirect';
    await assert.rejects(readStatic(base, '/'), /302/);
    await assert.rejects(runSmoke(base), error => {
      assert.equal(error.report.success, false);
      assert.equal(error.report.failure.path, '/');
      assert.equal(error.report.failures.length, ROUTES.length); // todas tentadas, nenhuma mascarada
      assert.equal(error.report.revision, null);
      return /302/.test(error.message);
    });
    assert.equal(reachedWrite, 0, 'Redirect target must never be requested');
    assert.throws(() => readStatic(base, '/write'), /Unapproved monitor path/);
    assert.throws(() => readStatic('https://script.google.com', '/'),
      /Unapproved monitor origin/);
    assert.throws(() => readStatic(base + '/?endpoint=write', '/'), /origin/);
    console.log('PASS monitor servidor novo: ' + ROUTES.length +
      ' rotas, revisao por hashes, GET somente, redirect/destino nao aprovado negados');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
