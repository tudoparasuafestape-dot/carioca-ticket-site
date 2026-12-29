'use strict';
// Monitor de publicacao do servidor novo (pos-virada 21/12/2026).
//
// O dominio cariocaticket.com.br nao e mais servido pelos arquivos estaticos
// deste repositorio antigo. Comparar a Home publicada byte a byte com o
// checkout antigo, portanto, reprova uma publicacao correta.
//
// Este monitor preserva a verificacao de integridade sem executar JavaScript,
// seguir redirects ou fazer qualquer escrita:
//   1. somente GETs para uma lista fechada de rotas do servidor novo;
//   2. status, tipo de conteudo e marcadores semanticos de cada rota;
//   3. /config em producao com vendas abertas;
//   4. cotacoes publicas coerentes (face + taxa = total, lote aberto);
//   5. duas leituras das rotas estaticas com hashes identicos, para detectar
//      publicacao parcial/mista durante a verificacao;
//   6. revisao publicada = SHA-256 canonico dos hashes estaticos observados.
// A revisao vai no relatorio e muda a cada deploy legitimo; ela nao e
// comparada a este repositorio.
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CHECKS = Object.freeze([
  { path: '/', type: 'text/html', static: true,
    markers: ['Carioca Ticket', 'ct-home-root'] },
  { path: '/evento?lot=BSW-ABADA', type: 'text/html', static: true,
    markers: ['Carioca Ticket', 'Garanta seu ingresso com segurança pela Carioca Ticket.'] },
  { path: '/checkout?lot=BSW-ABADA', type: 'text/html', static: true,
    markers: ['Carioca Ticket', 'Checkout'] },
  { path: '/evento?lot=MAL-CAMISA', type: 'text/html', static: true,
    markers: ['Carioca Ticket', 'Garanta seu ingresso com segurança pela Carioca Ticket.'] },
  { path: '/checkout?lot=MAL-CAMISA', type: 'text/html', static: true,
    markers: ['Carioca Ticket', 'Checkout'] },
  { path: '/compartilhar/BSW-ABADA', type: 'text/html', static: true,
    markers: ['BSW Folia', 'og:title'] },
  { path: '/compartilhar/MAL-CAMISA', type: 'text/html', static: true,
    markers: ['Bloco dos Malokas', 'og:title'] },
  { path: '/login', type: 'text/html', static: true,
    markers: ['Carioca Ticket'] },
  { path: '/manifest.webmanifest', type: 'application/manifest+json', static: true,
    markers: ['Carioca Ticket'] },
  // Contrato do worker, nao literal: v159 nao contem 'Carioca Ticket'.
  // SHA desta revisao e evidencia, nao trava para releases futuros.
  // Este monitor NAO certifica comportamento do SW (interceptacao/cache):
  // regex aqui so cobre release e nao-HTML; comportamento so em HML com
  // fixtures reais isoladas, nunca garantia semantica sobre o JS publicado.
  { path: '/sw.js', type: 'text/javascript', static: true, kind: 'sw' },
  { path: '/config', type: 'application/json', kind: 'config' },
  { path: '/quote?lot=BSW-ABADA&qtd=1', type: 'application/json',
    kind: 'quote', lot: 'BSW-ABADA' },
  { path: '/quote?lot=MAL-CAMISA&qtd=1', type: 'application/json',
    kind: 'quote', lot: 'MAL-CAMISA' },
]);
const ROUTES = Object.freeze(CHECKS.map(check => check.path));
const FORBIDDEN_MARKERS = Object.freeze([
  'script.google.com',
  'docs.google.com/spreadsheets',
]);

function assertApprovedBase(base) {
  const origin = new URL(base);
  assert.equal(origin.origin, base, 'Explicit origin only');
  assert(
    (origin.protocol === 'https:' && origin.hostname === 'cariocaticket.com.br') ||
    (origin.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(origin.hostname)),
    'Unapproved monitor origin');
  return origin;
}

function readStatic(base, route) {
  assertApprovedBase(base);
  assert(ROUTES.includes(route), 'Unapproved monitor path');
  const url = new URL(route, base);
  return new Promise((resolve, reject) => {
    const req = (url.protocol === 'https:' ? https : http).get(url, {
      timeout: 15000,
      headers: {
        'User-Agent': 'CariocaTicket-publication-integrity-monitor',
        'Cache-Control': 'no-cache',
      },
    }, res => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error('Monitor HTTP status ' + res.statusCode + ' for ' + route));
        return;
      }
      const chunks = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > 5e6) req.destroy(new Error('Monitor response too large'));
        else chunks.push(chunk);
      });
      res.on('end', () => resolve({
        body: Buffer.concat(chunks),
        contentType: String(res.headers['content-type'] || '').split(';')[0].trim(),
      }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Monitor GET timeout')));
    req.on('error', reject);
  });
}

const sha256 = body => crypto.createHash('sha256').update(body).digest('hex');

function revisionFromResults(results) {
  const canonical = results
    .filter(result => result.static)
    .map(result => result.path + ' ' + result.sha256)
    .join('\n') + '\n';
  return sha256(Buffer.from(canonical, 'utf8'));
}


// Sintaxe sem executar: parser do Node em processo filho isolado (env vazio,
// sem objetos do host, timeout). --check so compila, nunca executa.
function assertSyntaxIsolated(src) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'published-sw-syntax-'));
  try {
    const file = path.join(dir, 'sw.js');
    fs.writeFileSync(file, src);
    const child = spawnSync(process.execPath, ['--check', file], {
      env: {}, cwd: dir, timeout: 5000, maxBuffer: 64 * 1024, encoding: 'utf8',
    });
    assert.equal(child.status, 0, 'Published sw.js syntax invalid');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function validateCheck(check, body) {
  const text = body.toString('utf8');
  for (const marker of FORBIDDEN_MARKERS) {
    assert(!text.toLowerCase().includes(marker),
      'Legacy backend marker found in published route: ' + check.path);
  }
  for (const marker of check.markers || []) {
    assert(text.includes(marker),
      'Published marker missing (' + marker + '): ' + check.path);
  }
  if (check.kind === 'sw') {
    assert(!/^\s*<!doctype html|^\s*<html/i.test(text),
      'Published sw.js must not be HTML');
    assert(/ct-pwa-v\d+-[A-Za-z0-9-]+/.test(text),
      'Published sw.js release marker missing');
    assertSyntaxIsolated(text); // sintaxe valida; nunca executa
  }
  if (check.kind === 'config') {
    const config = JSON.parse(text);
    assert.equal(config.sales, true, 'Published config must have sales open');
    // Contrato do Core de produção confirmado em 24/12: ambiente Asaas
    // explícito e vendas abertas, sem dependência do campo legado modo.
    assert.equal(config.asaas_environment, 'production',
      'Published config must use Asaas production');
    // Se o Core ainda enviar marcadores legados, jamais aceitar divergência.
    if (Object.hasOwn(config, 'modo')) {
      assert.equal(config.modo, 'producao', 'Published legacy config must be production');
    }
    if (Object.hasOwn(config, 'producao_pronta')) {
      assert.equal(config.producao_pronta, true,
        'Published legacy config must report production ready');
    }
  }
  if (check.kind === 'quote') {
    const quote = JSON.parse(text);
    assert.equal(quote.lot, check.lot, 'Quote lot mismatch: ' + check.path);
    assert.equal(quote.qtd, 1, 'Quote quantity mismatch: ' + check.path);
    assert(Number.isInteger(quote.face_centavos) && quote.face_centavos > 0,
      'Quote face value invalid: ' + check.path);
    assert(Number.isInteger(quote.taxa_centavos) && quote.taxa_centavos >= 0,
      'Quote fee invalid: ' + check.path);
    assert.equal(quote.total_centavos,
      quote.face_centavos + quote.taxa_centavos,
      'Quote total must equal face + fee: ' + check.path);
    assert.equal(quote.disponibilidade_status, 'aberto',
      'Quote lot must be open: ' + check.path);
  }
}

// O segundo parametro existia para o checkout antigo. Ele e aceito e ignorado
// para preservar a interface dos chamadores, mas nunca e usado como verdade.
async function runSmoke(base, _legacyRootIgnored, checks = CHECKS) {
  assertApprovedBase(base);
  const results = [];
  const report = {
    mode: 'servidor-novo-integridade',
    success: false,
    javascriptExecuted: false,
    rpcCalls: 0,
    readOnlyApiCalls: 0,
    redirectsFollowed: 0,
    revision: null,
    results,
  };
  const failures = [];
  for (const check of checks) {
    try {
      const first = await readStatic(base, check.path);
      assert.equal(first.contentType, check.type,
        'Published content type mismatch: ' + check.path);
      validateCheck(check, first.body);
      const result = {
        path: check.path,
        method: 'GET',
        status: 200,
        contentType: first.contentType,
        bytes: first.body.length,
        sha256: sha256(first.body),
        static: Boolean(check.static),
      };
      if (check.static) {
        const second = await readStatic(base, check.path);
        assert.equal(second.contentType, check.type,
          'Published content type changed during check: ' + check.path);
        assert.equal(sha256(second.body), result.sha256,
          'Published revision changed during check: ' + check.path);
        result.reads = 2;
      } else {
        report.readOnlyApiCalls += 1;
        result.reads = 1;
      }
      results.push(result);
    } catch (error) {
      // Independencia: falha de uma rota (ex. /sw.js) nao impede
      // /config e cotacoes; nenhuma falha vira verde.
      failures.push({ path: check.path, message: error.message });
    }
  }
  // Fail-closed (P0 Vega): revisao so existe se TODAS as rotas passarem e
  // todas as estaticas esperadas tiverem duas leituras identicas. Em qualquer
  // falha (ex.: /sw.js 404 literal ou HTML 200 com SHA divergente) a revisao
  // e null — nunca publicar hash parcial das rotas que sobraram.
  const expectedStatic = checks.filter(check => check.static).length;
  const okStatic = results.filter(result => result.static).length;
  report.revision = (!failures.length && expectedStatic > 0 &&
    okStatic === expectedStatic) ? revisionFromResults(results) : null;
  if (failures.length) {
    report.failure = failures[0];
    report.failures = failures;
    const error = new Error(failures.map(f => f.path + ': ' + f.message).join('; '));
    error.report = report;
    throw error;
  }
  report.success = true;
  return report;
}

function saveReport(report) {
  fs.mkdirSync('test-results', { recursive: true });
  fs.writeFileSync('test-results/published-static.json',
    JSON.stringify(report, null, 2));
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args[0] !== '--base-url' || args.length !== 2) {
    throw new Error(
      'Usage: node tests/safety/published-static.cjs --base-url https://cariocaticket.com.br');
  }
  runSmoke(args[1]).then(report => {
    saveReport(report);
    console.log('PASS servidor novo integro: revisao ' + report.revision +
      '; ' + report.results.length +
      ' rotas GET; JavaScript/escrita nunca executados');
  }).catch(error => {
    if (error.report) saveReport(error.report);
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { CHECKS, ROUTES, readStatic, revisionFromResults, runSmoke };
