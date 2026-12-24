'use strict';
// Trava 1 (revisão Vega, PR #392): os testes QA só podem acessar as rotas
// públicas somente leitura listadas explicitamente abaixo. Qualquer outra
// rota, método ou host é abortado E registrado como violação, e o teste
// falha ao final (assertNoViolations) — nunca passa em silêncio.
// Para liberar uma rota nova: adicionar a entrada aqui, com motivo, em
// revisão. Nunca usar curinga de host nem liberar método de escrita.
const assert = require('node:assert/strict');

const ORIGIN = 'https://cariocaticket.com.br';

// Lista explícita e fechada. Somente GET, somente neste host.
const PUBLIC_READONLY_ROUTES = Object.freeze([
  { method: 'GET', path: '/', why: 'home/agenda pública' },
  { method: 'GET', path: '/catalog', why: 'catálogo público de eventos' },
  { method: 'GET', path: '/checkout', why: 'página pública de checkout (sem pedido)' },
  { method: 'GET', path: '/quote', why: 'cotação pública somente leitura' },
  { method: 'GET', path: '/config', why: 'configuração pública' },
  { method: 'GET', path: '/mapa', why: 'links públicos de mapa' },
  { method: 'GET', path: '/auth/sessao', why: 'leitura de estado anônimo, sem escrita' },
  { method: 'GET', path: '/manifest.webmanifest', why: 'manifest público' },
  { method: 'GET', path: '/favicon.ico', why: 'favicon' },
  { method: 'GET', path: '/capa-bsw-folia.jpg', why: 'capa pública BSW' },
  { method: 'GET', path: '/capa-malokas.jpg', why: 'capa pública Malokas' },
  // Arquivos estáticos públicos: prefixo + extensões fechadas, sem "..".
  {
    method: 'GET',
    prefix: '/assets/',
    extensions: Object.freeze(['.js', '.css', '.jpg', '.jpeg', '.png', '.webp', '.svg', '.ico', '.woff', '.woff2', '.json']),
    why: 'assets estáticos públicos (JS/CSS/capas/fontes)',
  },
]);

function classify(method, urlString) {
  let u;
  try { u = new URL(urlString); } catch { return { allowed: false, reason: 'URL inválida' }; }
  if (u.origin !== ORIGIN) return { allowed: false, reason: 'host fora da lista: ' + u.origin };
  let pathname;
  try { pathname = decodeURIComponent(u.pathname); } catch { return { allowed: false, reason: 'path inválido' }; }
  if (pathname.includes('..') || pathname.includes('\\')) {
    return { allowed: false, reason: 'path com traversal: ' + pathname };
  }
  for (const route of PUBLIC_READONLY_ROUTES) {
    if (route.method !== method) continue;
    if (route.path && pathname === route.path) return { allowed: true, route };
    if (route.prefix && pathname.startsWith(route.prefix) &&
        route.extensions.some(ext => pathname.toLowerCase().endsWith(ext))) {
      return { allowed: true, route };
    }
  }
  return { allowed: false, reason: 'rota/método fora da lista pública somente leitura: ' + method + ' ' + pathname };
}

function assertAllowed(method, urlString) {
  const verdict = classify(method, urlString);
  assert.ok(verdict.allowed, 'Trava de rotas: ' + verdict.reason + ' (' + urlString + ')');
  return verdict;
}

// Instala a trava no contexto: permitido continua; o resto aborta e vira
// violação registrada. Retorna o array de violações (conferir no fim).
async function installGuard(ctx) {
  const violations = [];
  await ctx.route('**/*', route => {
    const req = route.request();
    const verdict = classify(req.method(), req.url());
    if (verdict.allowed) return route.continue();
    violations.push(req.method() + ' ' + req.url() + ' — ' + verdict.reason);
    return route.abort();
  });
  return violations;
}

function assertNoViolations(violations, label) {
  assert.deepEqual(violations, [],
    'Trava de rotas violada' + (label ? ' (' + label + ')' : '') +
    ': acesso fora da lista pública somente leitura:\n' + violations.join('\n'));
}

// Trava 2 (revisão Vega, PR #392): a métrica mobile só termina quando a capa
// está visível (carregada, com tamanho e visibilidade reais) E o botão
// principal está acionável (visível, habilitado, sem pointer-events:none).
// Load/DOMContentLoaded/diagnóstico pronto NÃO encerram a métrica.
// Retorna os ms desde startedAt até as duas condições valerem juntas.
async function waitCoverAndActionable({ cover, button, startedAt, budgetMs, label }) {
  const deadline = startedAt + budgetMs;
  let lastState = 'sem leitura';
  while (Date.now() <= deadline) {
    try {
      const [coverOk, buttonOk] = await Promise.all([
        cover.evaluate(el => {
          const r = el.getBoundingClientRect();
          const visible = typeof el.checkVisibility === 'function'
            ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
            : r.width > 0 && r.height > 0;
          return Boolean(el.complete && el.naturalWidth > 0 && r.width > 0 && r.height > 0 && visible);
        }, undefined, { timeout: 500 }),
        button.evaluate(el => {
          const r = el.getBoundingClientRect();
          const visible = typeof el.checkVisibility === 'function'
            ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
            : r.width > 0 && r.height > 0;
          const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
          return Boolean(r.width > 0 && r.height > 0 && visible &&
            !el.disabled && el.getAttribute('aria-disabled') !== 'true' &&
            (!style || style.pointerEvents !== 'none'));
        }, undefined, { timeout: 500 }),
      ]);
      lastState = 'capa=' + coverOk + ' botão=' + buttonOk;
      if (coverOk && buttonOk) return Date.now() - startedAt;
    } catch (e) {
      lastState = 'aguardando elementos (' + String(e.message || e).slice(0, 80) + ')';
    }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('Métrica mobile não fechou em ' + budgetMs + ' ms (' + (label || 'capa+botão') +
    '): capa visível + botão acionável não alcançados; último estado: ' + lastState);
}

// Prova de acionabilidade no viewport (após a métrica): o centro do botão
// precisa ser atingível pelo toque/clique, sem overlay por cima.
async function assertHitTest(button, label) {
  await button.scrollIntoViewIfNeeded();
  const hit = await button.evaluate(el => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    return Boolean(top && (top === el || el.contains(top)));
  });
  assert.ok(hit, 'Botão principal não acionável no viewport (overlay ou fora de alcance): ' + (label || ''));
}

module.exports = {
  ORIGIN,
  PUBLIC_READONLY_ROUTES,
  classify,
  assertAllowed,
  installGuard,
  assertNoViolations,
  waitCoverAndActionable,
  assertHitTest,
};
