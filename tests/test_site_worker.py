"""The site Worker (worker.js): the licensed market files (js/protected-data.js) only reach a signed-in, approved account.

Run with node, the Worker's own code against a fake GitHub, a fake Supabase and a fake static-asset server:
  - a protected file without a token, with a token Supabase refuses, or with an account not yet approved: refused
    (401 / 403, Cache-Control no-store), never answered from the static assets;
  - with an approved account: the file, Cache-Control private, no-store, and Supabase asked once for several files;
  - Supabase silent: refused (503), unless the same token was checked within the hour;
  - a saved shared board (X-PK-Share: its id, sent by js/net.js on #solo=r<id>): the file; an unknown id: refused;
  - every other data file: as before (no token needed, no-cache, the static assets when GitHub has no such file).
And, without node: the list covers the files the market jobs write, the static assets leave them out (.assetsignore),
the page loads the list before js/net.js, and the MCP connector does not read them through the site."""
import fnmatch
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print('FAIL', msg)


src = open(os.path.join(ROOT, 'js', 'protected-data.js'), encoding='utf-8').read()
LIST = re.findall(r"^\s*'(data/[^']+)'", src, re.M)
check(len(LIST) >= 8, f'js/protected-data.js: list not read ({LIST})')


def locked(p):
    return any(p.startswith(e[:-1]) if e.endswith('*') else p == e for e in LIST)


# the files the market jobs write (fetch_fr_market.py, fetch_commodities.py, build_forward_monthly.py) are all protected
for p in ['data/fr_market.json', 'data/commodities.json', 'data/history/fr_market_series.json', 'data/history/commodities_series.json',
          'data/history/fr_market_calchain.json', 'data/history/fr_market_contracts.json', 'data/history/fr_market_contracts_FR.json',
          'data/history/fr_market/2026-12-01.json', 'data/history/fr_market_rolling.json', 'data/history/ttf_contracts.json',
          'data/history/fr_forward_monthly.json']:
    check(locked(p), f'{p} is not in js/protected-data.js')
for name in ('fetch_fr_market.py', 'fetch_commodities.py'):
    for p in re.findall(r'Path\("(data/[^"]+\.json)"\)', open(os.path.join(ROOT, 'scripts', name), encoding='utf-8').read()):
        check(locked(p), f'scripts/{name} writes {p}: add it to js/protected-data.js (or say here why it is not licensed)')
# indicators computed from them stay public
for p in ['data/prices.json', 'data/gas_storage.json', 'data/history/gas_storage.json', 'data/history/ppa_benchmark.json', 'data/market_digest.json', 'data/landing.json', 'data/history/daily/2026-12-01.json']:
    check(not locked(p), f'{p} should stay public')

# the static assets leave them out (gitignore patterns), so only the Worker can answer them
ign = [x.strip() for x in open(os.path.join(ROOT, '.assetsignore'), encoding='utf-8') if x.strip() and not x.startswith('#')]


def ignored(p):
    for g in ign:
        if '/' not in g.rstrip('/'):
            if any(fnmatch.fnmatch(part, g) for part in p.split('/')):
                return True
        elif fnmatch.fnmatch(p, g.lstrip('/')) or p.startswith(g.rstrip('/') + '/'):
            return True
    return False


for root, _, files in os.walk(os.path.join(ROOT, 'data')):
    for f in files:
        p = os.path.relpath(os.path.join(root, f), ROOT).replace(os.sep, '/')
        if locked(p):
            check(ignored(p), f'{p} is protected but still in the static assets: add it to .assetsignore')

html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
a, b = html.find('src="js/protected-data.js"'), html.find('src="js/net.js"')
check(0 <= a < b, 'index.html must load js/protected-data.js before js/net.js')
mcp = open(os.path.join(ROOT, 'workers', 'mcp', 'index.js'), encoding='utf-8').read()
check('pkProtectedData' in mcp and 'raw.githubusercontent.com' in mcp, 'workers/mcp reads the licensed files through the site, which refuses it')

NODE = r"""
const calls = { supa: 0, assets: 0 };
let supabase = 'up', approved = 'approved', now = Date.now();
const realNow = Date.now; Date.now = () => now;
const store = new Map();
globalThis.caches = { default: { match: async k => { const r = store.get(k.url); return r ? r.clone() : undefined; }, put: async (k, r) => { store.set(k.url, r); } } };
globalThis.fetch = async (u, init) => {
  u = String(u);
  if (u.startsWith('https://xtqeslyjtjrbjpffpixn.supabase.co/')) {
    calls.supa++;
    if (supabase === 'down') return new Response('oops', { status: 503 });
    if (u.includes('/rest/v1/shared_boards')) { calls.share = (calls.share || 0) + 1; return Response.json(u.endsWith('id=eq.abcdef0123456789') ? [{ id: 'abcdef0123456789' }] : []); }
    const auth = new Headers(init && init.headers).get('Authorization');
    if (auth !== 'Bearer good' && auth !== 'Bearer pending') return new Response('{"msg":"bad jwt"}', { status: 403 });
    if (u.includes('/auth/v1/user')) return Response.json({ id: auth === 'Bearer good' ? 'u1' : 'u2' });
    if (u.includes('/rest/v1/user_access')) return Response.json(auth === 'Bearer good' ? [{ status: approved }] : [{ status: 'pending' }]);
  }
  if (u.startsWith('https://raw.githubusercontent.com/')) {
    if (u.includes('missing')) return new Response('404', { status: 404 });
    if (u.includes('broken')) throw new Error('down');
    return new Response('{"ok":1}', { status: 200 });
  }
  throw new Error('unexpected fetch ' + u);
};
const env = { ASSETS: { fetch: async () => { calls.assets++; return new Response('asset', { status: 200, headers: { 'X-From': 'assets' } }); } } };
const w = (await import(process.argv[1])).default;
const go = async (path, token, method = 'GET', share) => {
  const headers = token ? { Authorization: 'Bearer ' + token } : {}; if (share) headers['X-PK-Share'] = share;
  const r = await w.fetch(new Request('https://powerklock.com' + path, { method, headers }), env, { waitUntil: p => p });
  return { status: r.status, cc: r.headers.get('Cache-Control'), acao: r.headers.get('Access-Control-Allow-Origin'), from: r.headers.get('X-From') || r.headers.get('X-PK-Data'), body: method === 'HEAD' ? '' : await r.text() };
};
const out = {};
out.noToken = await go('/data/fr_market.json');
out.encoded = await go('/data/fr%5Fmarket.json');
out.doubleSlash = await go('/data//history//commodities_series.json');
out.daily = await go('/data/history/fr_market/2026-12-01.json');
out.split = await go('/data/history/fr_market_contracts_FR.json');
out.bad = await go('/data/fr_market.json', 'forged');
out.pending = await go('/data/commodities.json', 'pending');
let before = calls.supa;
out.good = await go('/data/fr_market.json', 'good');
out.good2 = await go('/data/history/fr_market_calchain.json', 'good');
out.goodHead = await go('/data/commodities.json', 'good', 'HEAD');
out.supaCallsGood = calls.supa - before;
out.lockedMissing = await go('/data/history/fr_market/missing.json', 'good');
out.lockedBroken = await go('/data/history/fr_market/broken.json', 'good');
now += 10 * 60 * 1000; supabase = 'down';
out.downRecent = await go('/data/fr_market.json', 'good');
now += 2 * 60 * 60 * 1000;
out.downOld = await go('/data/fr_market.json', 'good');
supabase = 'up';
before = calls.supa; let a0 = calls.assets;
out.publicFile = await go('/data/prices.json');
out.publicMissing = await go('/data/missing.json');
out.publicSupa = calls.supa - before; out.publicAssets = calls.assets - a0;
out.page = await go('/index.html');
out.shareOk = await go('/data/history/fr_market_calchain.json', null, 'GET', 'abcdef0123456789');
out.shareOk2 = await go('/data/history/commodities_series.json', null, 'GET', 'abcdef0123456789');
out.shareCalls = calls.share;
out.shareUnknown = await go('/data/fr_market.json', null, 'GET', '0000000000000000');
out.shareBad = await go('/data/fr_market.json', null, 'GET', '../x');
out.sharePending = await go('/data/fr_market.json', 'pending', 'GET', 'ffff00000000ffff');
Date.now = realNow;
console.log(JSON.stringify(out));
"""
try:
    r = subprocess.run(['node', '--input-type=commonjs', '-e', f'(async()=>{{{NODE}}})().catch(e=>{{console.error(e);process.exit(1)}})',
                        'file://' + os.path.join(ROOT, 'worker.js')], capture_output=True, text=True, timeout=60)
    o = json.loads(r.stdout) if r.returncode == 0 else None
    check(o is not None, f'worker.js could not be run with node: {r.stderr[-600:]}')
except FileNotFoundError:
    o = None
    print('node not found: worker.js itself not checked')
if o:
    for k in ('noToken', 'encoded', 'doubleSlash', 'daily', 'split', 'bad'):
        check(o[k]['status'] == 401 and o[k]['cc'] == 'no-store' and json.loads(o[k]['body']) == {'error': 'sign in required'}, f'{k}: expected 401 sign in required, got {o[k]}')
    check(o['pending']['status'] == 403 and o['pending']['cc'] == 'no-store', f'account not approved: expected 403, got {o["pending"]}')
    for k in ('good', 'good2', 'goodHead'):
        check(o[k]['status'] == 200 and o[k]['cc'] == 'private, no-store' and not o[k]['acao'], f'{k}: expected 200 private, no-store, got {o[k]}')
    check(o['good']['body'] == '{"ok":1}', f'approved account: the file itself, got {o["good"]["body"]!r}')
    check(o['supaCallsGood'] == 2, f'one Supabase check (2 calls) for 3 files of one token, got {o["supaCallsGood"]} calls')
    check(o['lockedMissing']['status'] == 404 and o['lockedMissing']['from'] != 'assets', f'protected file missing on GitHub: 404, not the static assets, got {o["lockedMissing"]}')
    check(o['lockedBroken']['status'] == 502 and o['lockedBroken']['from'] != 'assets', f'GitHub down: 502 for a protected file, not the static assets, got {o["lockedBroken"]}')
    check(o['downRecent']['status'] == 200, f'Supabase down, token checked 10 min ago: still open, got {o["downRecent"]}')
    check(o['downOld']['status'] == 503 and o['downOld']['cc'] == 'no-store', f'Supabase down, token not checked within the hour: 503, got {o["downOld"]}')
    check(o['publicFile']['status'] == 200 and o['publicFile']['cc'] == 'no-cache' and o['publicFile']['acao'] == '*', f'public data file changed: {o["publicFile"]}')
    check(o['publicMissing']['from'] == 'assets' and o['publicAssets'] == 1, f'public file missing on GitHub: the static assets, got {o["publicMissing"]}')
    check(o['publicSupa'] == 0, 'public data files must not ask Supabase')
    check(o['page']['from'] == 'assets', 'pages come from the static assets')
    for k in ('shareOk', 'shareOk2'):
        check(o[k]['status'] == 200 and o[k]['cc'] == 'private, no-store' and not o[k]['acao'], f'{k}: a saved shared board opens the file (private, no-store), got {o[k]}')
    check(o['shareCalls'] == 1, f'one Supabase check for two files of one shared board, got {o["shareCalls"]}')
    for k in ('shareUnknown', 'shareBad'):
        check(o[k]['status'] == 401, f'{k}: an unknown or malformed share id stays refused, got {o[k]}')
    check(o['sharePending']['status'] == 403, f'pending account with an unknown share: still 403, got {o["sharePending"]}')

print(f'site worker: {len(FAILS)} failure(s)' if FAILS else 'site worker: all checks pass')
sys.exit(1 if FAILS else 0)
