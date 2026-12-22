'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
const { CHECKS, ROUTES, readStatic, runSmoke } = require('./published-static.cjs');

function fixtureBody(check) {
  if (check.kind === 'config') {
    return JSON.stringify({
      sales: true,
      modo: 'producao',
      producao_pronta: true,
    });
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
    const check = CHECKS.find(item => item.path === req.url);
    if (!check) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const reads = (readsByPath.get(req.url) || 0) + 1;
    readsByPath.set(req.url, reads);
    let body = fixtureBody(check);
    if (mode === 'sales-closed' && check.kind === 'config') {
      body = JSON.stringify({
        sales: false,
        modo: 'producao',
        producao_pronta: true,
      });
    }
    if (mode === 'changing' && check.path === '/' && reads > 1) {
      body += ' revisao-mista';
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
    assert.equal(result.rpcCalls, 0);
    assert.equal(result.javascriptExecuted, false);
    assert.equal(result.redirectsFollowed, 0);

    mode = 'sales-closed';
    await assert.rejects(runSmoke(base), error => {
      assert.equal(error.report.success, false);
      assert.equal(error.report.failure.path, '/config');
      return /sales open/.test(error.message);
    });

    mode = 'changing';
    readsByPath.clear();
    await assert.rejects(runSmoke(base), error => {
      assert.equal(error.report.failure.path, '/');
      return /revision changed/.test(error.message);
    });

    mode = 'redirect';
    await assert.rejects(readStatic(base, '/'), /302/);
    await assert.rejects(runSmoke(base), error => {
      assert.equal(error.report.success, false);
      assert.equal(error.report.failure.path, '/');
      assert.deepEqual(error.report.results, []);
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
