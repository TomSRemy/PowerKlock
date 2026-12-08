// ════════════════════════════════════════════════════════════════════
// net.js · loaded first. Three guards for the whole site:
//   - every request gives up after a delay (after 2 minutes, even a large data file on a slow phone)
//     instead of leaving "Loading…" forever when a server does not answer;
//   - errors are no longer lost: kept in PK_ERRORS (shown on Data status);
//   - pkTodayISO(): today's date in Paris (not UTC, which is yesterday
//     between midnight and 1-2 am in Paris).
// ════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  const native = window.fetch && window.fetch.bind(window);
  if (native && window.AbortSignal && AbortSignal.timeout) {
    window.fetch = function (input, init) {
      if (init && init.signal) return native(input, init);
      return native(input, Object.assign({}, init, { signal: AbortSignal.timeout(120000) }));
    };
  }
  // the same data file asked for by several modules (Today asked for commodities_series.json 4 times) is
  // downloaded once: requests for one file within a minute share the answer, each caller reading its own copy.
  // Cache-busting parameters (?t=, ?v=) and the way the address is written (data/, ./data/) are ignored for this; a
  // request with cache 'no-store' or 'reload' goes out.
  // A delivery day that cannot be published yet is not asked for (it answered 404 on every page, several times a day):
  // data/history/daily/<D>.json is written after the day-ahead auction of D-1 (results from 12:45 in Paris), and
  // history/monthly/<YYYY-MM>.json and history/fr_hourly/<YYYY>.json with their first day. Before that the answer is
  // known: 404, no request sent.
  // From 12:45 until the file is there the request goes out as before (only the server knows).
  const parisNow = () => { const p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).forEach(x => { p[x.type] = x.value; }); return { day: p.year + '-' + p.month + '-' + p.day, hm: +p.hour * 100 + +p.minute }; };
  const nextDay = iso => { const a = iso.split('-').map(Number); return new Date(Date.UTC(a[0], a[1] - 1, a[2] + 1)).toISOString().slice(0, 10); };
  const notYet = url => {
    const m = /(?:^|\/)data\/history\/(daily\/(\d{4}-\d{2}-\d{2})|monthly\/(\d{4}-\d{2})|fr_hourly\/(\d{4}))\.json(?:\?|$)/.exec(url); if (!m) return false;
    try { const now = parisNow(), last = now.hm >= 1245 ? nextDay(now.day) : now.day;   // the latest delivery day that can exist
      return m[2] ? m[2] > last : m[3] ? m[3] > last.slice(0, 7) : m[4] > last.slice(0, 4); } catch (_) { return false; }
  };
  const timed = window.fetch, SHARE = new Map(), TTL = 60000;
  if (timed) window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input && input.url;
    const method = (init && init.method) || (input && input.method) || 'GET';
    if (url && (method === 'GET' || method === 'HEAD') && notYet(url)) return Promise.resolve(new Response('', { status: 404, statusText: 'Not published yet' }));
    if (!url || method !== 'GET' || (init && (init.cache === 'no-store' || init.cache === 'reload' || init.body)) || !(/(^|\/)data\/[^?]+\.(json|csv)(\?|$)/.test(url) || /opendatasoft\.com\/api\//.test(url))) return timed(input, init);
    // 'data/x.json' and './data/x.json' are one file (Today downloaded commodities_series.json twice, 0.8 MB)
    let abs = url; try { abs = new URL(url, location.href).href; } catch (_) { /* keep the address as written */ }
    const key = /opendatasoft/.test(url) ? url : abs.replace(/[?&](t|v|_)=[^&]*/g, '').replace(/\?$/, '');
    const hit = SHARE.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.p.then(r => r.clone());
    const p = timed(input, init).then(r => { if (r.status >= 500 || r.status === 401 || r.status === 403) SHARE.delete(key); return r; }, e => { SHARE.delete(key); throw e; });   // a 404 (file not published yet) is an answer too
    SHARE.set(key, { at: Date.now(), p });
    setTimeout(() => { if (SHARE.get(key) && SHARE.get(key).p === p) SHARE.delete(key); }, TTL);
    return p.then(r => r.clone());
  };
  // market prices under a third-party licence (js/protected-data.js): the site's Worker answers them only to a signed-in,
  // approved account, so the site's own requests for them carry the user's Supabase access token. Signed out, the request
  // goes as before (the local test server answers it; the live site refuses it) and a refusal comes back with an empty
  // body: r.ok is false and r.json() fails, as for a missing file, so each page shows its usual "no data" message.
  // The token is the one supabase-js keeps in this browser (sb-<project>-auth-token); an expired one is renewed first.
  const shared = window.fetch, isLocked = window.pkProtectedData;
  const stored = () => {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (/^sb-[a-z0-9]+-auth-token$/.test(k)) { const s = JSON.parse(localStorage.getItem(k)); if (s && s.access_token) return s; }
      }
    } catch (_) { /* storage blocked: signed out */ }
    return null;
  };
  async function accessToken() {
    const s = stored();
    if (!s) return null;
    if (!s.expires_at || s.expires_at * 1000 > Date.now() + 60000) return s.access_token;
    const A = window.PKAccount;
    if (!A || !A.configured) return s.access_token;
    try { await A.ready(); const c = A.client(); const { data } = c ? await c.auth.getSession() : {}; return data && data.session ? data.session.access_token : null; } catch (_) { return null; }
  }
  const lockedPath = url => {
    try { const u = new URL(url, location.href); if (u.origin !== location.origin) return false; const i = u.pathname.indexOf('/data/'); return i >= 0 && isLocked(u.pathname.slice(i)); } catch (_) { return false; }
  };
  if (shared && typeof isLocked === 'function') window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input && input.url;
    if (!url || !lockedPath(url)) return shared(input, init);
    // a dashboard opened from a saved share link (#solo=r<id>) shows them to anyone holding the link (worker.js)
    const share = (/^#solo=r([0-9a-f]+)$/.exec(location.hash) || [])[1];
    return accessToken().then(tok => {
      if (tok || share) {
        const h = new Headers((init && init.headers) || (input instanceof Request ? input.headers : undefined));
        if (tok) h.set('Authorization', 'Bearer ' + tok);
        if (share) h.set('X-PK-Share', share);
        init = Object.assign({}, init, { headers: h });
      }
      return shared(input, init);
    }).then(r => r.status === 401 || r.status === 403 ? new Response('', { status: r.status, statusText: 'Sign in required' }) : r);
  };
  window.PK_ERRORS = [];
  const keep = (msg, where) => { if (window.PK_ERRORS.length < 50) window.PK_ERRORS.push({ at: new Date().toISOString(), page: (document.querySelector('.page.active') || {}).id || '', msg: String(msg || '').slice(0, 300), where: String(where || '').slice(0, 200) }); };
  window.addEventListener('error', e => { if (e && e.message) keep(e.message, (e.filename || '').split('/').pop() + ':' + (e.lineno || '')); });
  window.addEventListener('unhandledrejection', e => { const r = e && e.reason; if (r && r.name === 'AbortError') return; keep(r && (r.message || r), 'promise'); });
  window.pkTodayISO = () => window.PK ? PK.today() : new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
})();
