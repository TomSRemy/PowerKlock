// PowerKlock site Worker (wrangler.jsonc). The pages, scripts and styles are the static assets of the `site` branch,
// deployed by Cloudflare Workers Builds once Site tests pass. The data (data/*) is read straight from `main` on GitHub
// instead, where the collection bots write it: their commits (GitHub's own token) start neither Publish nor a build,
// so the deployed copy, and even the `site` branch, ran hours behind (30 Nov. 2026: the app showed the night's edition
// at 07:45; at 22:56 `site` still held the data of 07:49). Data needs no test gate: Publish moved it at once anyway.
// GitHub's raw files are at most about five minutes old; when GitHub fails, the deployed copy answers.
//
// Market prices under a third-party licence (the list: js/protected-data.js) are answered only to a signed-in account
// that the owner approved, as the site itself does (js/gate.js): the request carries the user's Supabase access token
// (js/net.js adds it), checked here with Supabase's own API and the user's own token: GET /auth/v1/user (a live session),
// then the user's row of public.user_access (row-level security: a user reads only their own row) must say 'approved'.
// The project address and publishable key are the public ones the pages already ship (js/account.js). A good answer is
// remembered 5 minutes per token (Cache API, keyed by a hash of the token), so a page load asks Supabase once.
// These files never come from the static assets (left out in .assetsignore) and are never cached for others.
// Shared dashboards (owner, 8 Dec. 2026: « les infos CAL disparaissent » on a shared link): a page opened from a saved
// share link (#solo=r<id>, a row of public.shared_boards that its owner can republish) sends the id as X-PK-Share
// (js/net.js); the files open when that row exists. Only saved links count: an inline link (#solo=z…/j…) can be written
// by anyone, a saved id is made by a PowerKlock user sharing a board. A good id is remembered 5 minutes too.
import './js/protected-data.js';

const RAW = 'https://raw.githubusercontent.com/TomSRemy/PowerKlock/main';
const SUPABASE_URL = 'https://xtqeslyjtjrbjpffpixn.supabase.co';
const SUPABASE_KEY = 'sb_publishable_mfgTs1zA6ZT69hU0DhXpnA_YmjpkRQ1';   // publishable key, public by design (js/account.js)
const FRESH = 5 * 60 * 1000;    // a checked token is trusted 5 minutes
const STALE = 60 * 60 * 1000;   // while Supabase does not answer, a token checked within the hour still opens
const TYPES = {
  json: 'application/json; charset=utf-8', csv: 'text/csv; charset=utf-8', ics: 'text/calendar; charset=utf-8',
  html: 'text/html; charset=utf-8', txt: 'text/plain; charset=utf-8', xml: 'application/xml; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp', gif: 'image/gif',
  pdf: 'application/pdf', geojson: 'application/geo+json', js: 'text/javascript; charset=utf-8',
};

const refuse = (status, error) => new Response(JSON.stringify({ error }), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-PK-Data': 'protected' },
});

async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// → 'ok' (signed in and approved), 'no' (no valid session), 'pending' (signed in, not approved) or 'down' (Supabase silent)
async function access(token, origin, ctx) {
  const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  const key = new Request(origin + '/__pk_access/' + await sha256(token));
  let seen = null;
  if (cache) {
    try { const hit = await cache.match(key); if (hit) seen = (await hit.json()).at; } catch (_) { /* no cache: ask Supabase */ }
  }
  if (seen && Date.now() - seen < FRESH) return 'ok';
  const headers = { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token, Accept: 'application/json' };
  try {
    const u = await fetch(SUPABASE_URL + '/auth/v1/user', { headers });
    if (u.status >= 400 && u.status < 500) return 'no';                     // expired, revoked or forged token
    if (!u.ok) throw new Error('auth ' + u.status);
    const user = await u.json();
    if (!user || !user.id) return 'no';
    const a = await fetch(SUPABASE_URL + '/rest/v1/user_access?select=status&user_id=eq.' + encodeURIComponent(user.id), { headers });
    if (a.status === 401 || a.status === 403) return 'no';
    if (a.ok) {
      const rows = await a.json();
      if (!(Array.isArray(rows) && rows[0] && rows[0].status === 'approved')) return 'pending';
    }
    // the access table not readable (a database hiccup): a signed-in user is not locked out, as js/gate.js does
    if (cache) {
      const put = cache.put(key, new Response(JSON.stringify({ at: Date.now() }), { headers: { 'Cache-Control': 'max-age=' + STALE / 1000 } })).catch(() => {});
      if (ctx && ctx.waitUntil) ctx.waitUntil(put); else await put;
    }
    return 'ok';
  } catch (_) {
    return seen && Date.now() - seen < STALE ? 'ok' : 'down';
  }
}

// → 'ok' when the shared board exists, 'no' when it does not, 'down' when Supabase does not answer
async function shareAccess(id, origin, ctx) {
  if (!/^[0-9a-f]{8,32}$/.test(id)) return 'no';
  const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  const key = new Request(origin + '/__pk_share/' + id);
  let seen = null;
  if (cache) {
    try { const hit = await cache.match(key); if (hit) seen = (await hit.json()).at; } catch (_) { /* no cache: ask Supabase */ }
  }
  if (seen && Date.now() - seen < FRESH) return 'ok';
  try {
    const r = await fetch(SUPABASE_URL + '/rest/v1/shared_boards?select=id&id=eq.' + encodeURIComponent(id), { headers: { apikey: SUPABASE_KEY, Accept: 'application/json' } });
    if (!r.ok) throw new Error('share ' + r.status);
    const rows = await r.json();
    if (!(Array.isArray(rows) && rows.length)) return 'no';
    if (cache) {
      const put = cache.put(key, new Response(JSON.stringify({ at: Date.now() }), { headers: { 'Cache-Control': 'max-age=' + STALE / 1000 } })).catch(() => {});
      if (ctx && ctx.waitUntil) ctx.waitUntil(put); else await put;
    }
    return 'ok';
  } catch (_) {
    return seen && Date.now() - seen < STALE ? 'ok' : 'down';
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname.startsWith('/data/')) {
      let path;
      try { path = decodeURI(url.pathname).replace(/\/{2,}/g, '/'); } catch (_) { return new Response('Bad request', { status: 400 }); }
      const locked = globalThis.pkProtectedData(path);
      if (locked) {
        const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization') || '');
        let ok = m ? await access(m[1], url.origin, ctx) : 'no';
        const share = (request.headers.get('X-PK-Share') || '').trim();
        if (ok !== 'ok' && share) { const s = await shareAccess(share, url.origin, ctx); if (s === 'ok' || ok === 'no') ok = s; }
        if (ok === 'no') return refuse(401, 'sign in required');
        if (ok === 'pending') return refuse(403, 'account awaiting approval');
        if (ok === 'down') return refuse(503, 'sign-in check unavailable, try again shortly');
      }
      if (!path.includes('..')) {
        try {
          const res = await fetch(RAW + path.split('/').map(encodeURIComponent).join('/'), {
            cf: { cacheTtl: 60, cacheEverything: true },       // one GitHub call a minute per file at most, whatever the traffic
          });
          if (res.ok) {
            const ext = (path.split('.').pop() || '').toLowerCase();
            const h = new Headers();
            h.set('Content-Type', TYPES[ext] || res.headers.get('Content-Type') || 'application/octet-stream');
            if (locked) {
              h.set('Cache-Control', 'private, no-store');     // never kept by Cloudflare or the browser for anyone else
            } else {
              h.set('Cache-Control', ext === 'ics' ? 'max-age=3600' : 'no-cache');
              h.set('Access-Control-Allow-Origin', '*');
            }
            h.set('X-PK-Data', 'github');
            return new Response(request.method === 'HEAD' ? null : res.body, { status: 200, headers: h });
          }
          if (res.status === 404) return locked ? refuse(404, 'not found') : env.ASSETS.fetch(request);   // not on GitHub (yet): the deployed copy, else the site's 404
        } catch (_) { /* GitHub unreachable: the deployed copy below */ }
      }
      if (locked) return refuse(502, 'data source unavailable');    // not in the static assets: nothing else can answer it
    }
    return env.ASSETS.fetch(request);
  },
};
