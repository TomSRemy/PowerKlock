// PowerKlock site Worker (wrangler.jsonc). The pages, scripts and styles are the static assets of the `site` branch,
// deployed by Cloudflare Workers Builds. The data (data/*) is read straight from the `site` branch on GitHub instead:
// the collection bots commit every few minutes, each commit starts a new build, and the builds queue up, so the deployed
// copy of data/ ran hours behind (30 Nov. 2026: the app showed the night's edition at 07:45, the 07:00 one was out).
// GitHub's raw files are at most about five minutes old; when GitHub fails, the deployed copy answers.
const RAW = 'https://raw.githubusercontent.com/TomSRemy/PowerKlock/site';
const TYPES = {
  json: 'application/json; charset=utf-8', csv: 'text/csv; charset=utf-8', ics: 'text/calendar; charset=utf-8',
  html: 'text/html; charset=utf-8', txt: 'text/plain; charset=utf-8', xml: 'application/xml; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp', gif: 'image/gif',
  pdf: 'application/pdf', geojson: 'application/geo+json', js: 'text/javascript; charset=utf-8',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname.startsWith('/data/') && !url.pathname.includes('..')) {
      try {
        const res = await fetch(RAW + decodeURI(url.pathname).split('/').map(encodeURIComponent).join('/'), {
          cf: { cacheTtl: 60, cacheEverything: true },       // one GitHub call a minute per file at most, whatever the traffic
        });
        if (res.ok) {
          const ext = (url.pathname.split('.').pop() || '').toLowerCase();
          const h = new Headers();
          h.set('Content-Type', TYPES[ext] || res.headers.get('Content-Type') || 'application/octet-stream');
          h.set('Cache-Control', ext === 'ics' ? 'max-age=3600' : 'no-cache');
          h.set('Access-Control-Allow-Origin', '*');
          h.set('X-PK-Data', 'github');
          return new Response(request.method === 'HEAD' ? null : res.body, { status: 200, headers: h });
        }
        if (res.status === 404) return env.ASSETS.fetch(request);   // not on GitHub (yet): the deployed copy, else the site's 404
      } catch (_) { /* GitHub unreachable: the deployed copy below */ }
    }
    return env.ASSETS.fetch(request);
  },
};
