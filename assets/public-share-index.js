(function (root) {
  'use strict';
  var HOME = 'https://cariocaticket.com.br/';
  function validId(id) { return typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,219}$/.test(id); }
  function detail(value, id) {
    try {
      var u = new URL(value);
      return u.origin === HOME.slice(0, -1) && !u.username && !u.password && !u.hash &&
        (u.pathname === '/evento/' || u.pathname === '/evento-v2/') &&
        u.search === '?evento=' + encodeURIComponent(id) ? u.href : null;
    } catch (_) { return null; }
  }
  function select(index, id, now) {
    if (!Number.isFinite(now) || !validId(id) || !index || index.schema !== 'CT_PUBLISHED_SHARE_INDEX_V1' ||
        !/^[a-f0-9]{64}$/.test(index.revision || '') || !Number.isFinite(Date.parse(index.generatedAt)) ||
        !Array.isArray(index.entries) || !Array.isArray(index.fallbacks) ||
        (index.direct !== undefined && !Array.isArray(index.direct))) return HOME;
    var seen = new Set(), result = HOME;
    for (var row of index.entries.concat(index.fallbacks, index.direct || [])) {
      if (!row || !validId(row.eventId) || seen.has(row.eventId) || !detail(row.detailUrl, row.eventId)) return HOME;
      seen.add(row.eventId);
      if (index.entries.indexOf(row) !== -1 || (index.direct || []).indexOf(row) !== -1) {
        var directOnly = (index.direct || []).indexOf(row) !== -1;
        if ((directOnly ? row.sharePath !== undefined : row.sharePath !== '/compartilhar/' + encodeURIComponent(row.eventId) + '/') ||
            typeof row.endsAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(row.endsAt) ||
            !Number.isFinite(Date.parse(row.endsAt)) ||
            new Date(row.endsAt).toISOString() !== row.endsAt.replace(/Z$/, '.000Z').replace(/\.([0-9]{3})\.000Z$/, '.$1Z')) return HOME;
        if (row.eventId === id && now < Date.parse(row.endsAt)) result = directOnly ? row.detailUrl : HOME.slice(0, -1) + row.sharePath;
      } else {
        if (row.reason !== 'NO_VERIFIABLE_END') return HOME;
        if (row.eventId === id) result = row.detailUrl;
      }
    }
    return result;
  }
  async function resolveIndex(id) {
    // No retained index/destination: every user action rechecks published evidence.
    if (!validId(id)) return HOME;
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 5000);
    try {
      var response = await fetch('/assets/social-event-pages.json', {
        cache:'no-store', credentials:'omit', redirect:'error', signal:controller.signal
      });
      if (!response.ok) return HOME;
      var raw = await response.text();
      if (raw.length > 1000000) return HOME;
      return select(JSON.parse(raw), id, Date.now());
    } catch (_) { return HOME; }
    finally { clearTimeout(timer); }
  }
  var CATALOG = 'https://script.google.com/macros/s/AKfycbz28keO65PIIElB8dWMBt8nnEBw9CzBxWnc6nOhAKKGNDkMZnYbWjrhTtr_v-lEI2IAJA/exec';
  function directFromPublicCatalog(result, id, clock, lease, ticket) {
    if (!validId(id) || !result || result.sucesso !== true || result.cacheStale === true ||
        !Array.isArray(result.eventos) || result.total !== result.eventos.length ||
        !lease.accept(result, ticket) || !lease.isFresh()) return HOME;
    var rows = result.eventos.filter(function (row) { return row && row.id === id; });
    if (rows.length !== 1) return HOME;
    var row = rows[0], temporal = row.temporal;
    if (row.modoAcesso !== 'PUBLICO' || row.editorial || row.capaInlineV2 === true || !temporal) return HOME;
    // Only explicitly dated, currently admitted events can create a new link.
    // No name, query string, cache, customer data or link supplied by the visitor.
    if (temporal.state !== 'TEMPORAL_V1' || temporal.temporalVersion !== 1 ||
        !(clock.instant(temporal.fimEm) > clock.instant(temporal.inicioEm)) ||
        !(lease.remainingUntil(temporal.fimEm) > 0) || !detail(row.links && row.links.evento, id)) return HOME;
    return HOME + 'evento/?evento=' + encodeURIComponent(id);
  }
  function resolvePublicCatalog(id) {
    var doc = root.document, clock = root.CTPublicCatalogClock;
    if (!validId(id) || !doc || doc.hidden || root.location.origin !== HOME.slice(0, -1) ||
        !root.crypto || typeof root.crypto.randomUUID !== 'function' || !clock ||
        clock.eligibilityContract !== 'CT_PUBLIC_ELIGIBILITY_EXCLUSIVE_V1') return Promise.resolve(HOME);
    return new Promise(function (done) {
      var name = 'ctAgendaPub_' + root.crypto.randomUUID().replace(/-/g, '');
      if (!/^ctAgendaPub_[a-f0-9]{32}$/.test(name) || name in root) { done(HOME); return; }
      var script = doc.createElement('script'), settled = false;
      var lease = clock.create({maxAgeMs:300000}), ticket = lease.begin();
      var timeout = setTimeout(function () { finish(HOME); }, 8000);
      function hidden() { if (doc.hidden) finish(HOME); }
      function revoked() { finish(HOME); }
      function finish(value) {
        if (settled) return;
        settled = true; clearTimeout(timeout); delete root[name]; lease.dispose();
        doc.removeEventListener('visibilitychange', hidden);
        root.removeEventListener('pagehide', revoked);
        script.remove(); done(value);
      }
      root[name] = function (result) {
        try { finish(doc.hidden ? HOME : directFromPublicCatalog(result, id, clock, lease, ticket)); }
        catch (_) { finish(HOME); }
      };
      var url = new URL(CATALOG);
      url.searchParams.set('ctAgendaPublicaRapida', '1'); url.searchParams.set('callback', name);
      script.async = true; script.referrerPolicy = 'no-referrer';
      script.onerror = script.onload = revoked; script.src = url.href;
      doc.addEventListener('visibilitychange', hidden);
      root.addEventListener('pagehide', revoked);
      try { doc.head.appendChild(script); } catch (_) { finish(HOME); }
    });
  }
  async function resolve(id) {
    var published = await resolveIndex(id);
    return published === HOME ? await resolvePublicCatalog(id) : published;
  }
  root.CTPublishedShareIndex = { resolve:resolve };
  if (typeof module !== 'undefined' && module.exports) module.exports = { select:select, directFromPublicCatalog:directFromPublicCatalog, resolve:resolve, HOME:HOME };
}(typeof window !== 'undefined' ? window : globalThis));
