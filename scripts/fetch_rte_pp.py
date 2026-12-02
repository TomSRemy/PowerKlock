#!/usr/bin/env python3
"""PP peak days (French capacity mechanism) from RTE's Signal API.

Since 1 November 2026 (reformed capacity mechanism) RTE signals a single kind of
peak day, the PP day, the day before (November to March); until then it signalled
PP1 and PP2 days. Either signal is read as a PP day. The API needs a free RTE Data
Portal account (data.rte-france.com) subscribed to the "Signal" API; its
client id and secret go in the GitHub secrets RTE_CLIENT_ID and
RTE_CLIENT_SECRET.

Since 1 November 2026 every PP day is also a red Tempo day (CRE deliberation of 21 October 2026),
and RTE publishes the Tempo colours without any account. When the Signal API cannot be read
(no account, or RTE refuses it), the red days from 1 November 2026 are read instead from the
Tempo colours: RTE's public calendar first, then api-couleur-tempo.fr, which republishes it.
"known" is the last day whose colour is published, so "no PP day tomorrow" is only said once
tomorrow's colour is out.

Writes data/rte_pp.json:
  {"updated", "source", "via", "known", "days": {"YYYY-MM-DD": {"pp": true}}, "apiError"}
The raw API answer of the last call is kept in data/rte_pp_raw.json so the
parser can be checked against the live format.
"""
import base64
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'rte_pp.json')
RAW = os.path.join(ROOT, 'data', 'rte_pp_raw.json')
TOKEN_URL = 'https://digital.iservices.rte-france.com/token/oauth/'
SIGNAL_URL = os.environ.get('RTE_PP_URL', 'https://digital.iservices.rte-france.com/open_api/signal/v1/signals')
PP_IS_RED = '2026-11-01'   # from this day, PP day = red Tempo day
TEMPO_URLS = ['https://www.services-rte.com/cms/open_data/v1/tempo?season={season}',
              'https://www.api-couleur-tempo.fr/api/joursTempo?periode={season}']
UA = {'User-Agent': 'PowerKlock (powerklock.com) PP days', 'Accept': 'application/json'}


LAST_ERROR = []


def note(msg):
    """Shown in the GitHub run summary (annotations are public, logs are not), and kept for rte_pp.json."""
    print('::warning::' + msg)
    LAST_ERROR.append(msg[:160])


def record_failure():
    """A failed call keeps the signalled days and says why, so the Data status page shows it (no secret in it)."""
    old = json.load(open(OUT)) if os.path.exists(OUT) else {}
    old.update({'checked': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'error': ' · '.join(LAST_ERROR)[:300]})
    old.setdefault('days', {})
    with open(OUT, 'w') as f:
        json.dump(old, f, separators=(',', ':'))


def http(req):
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', 'replace')


def token(cid, secret):
    req = urllib.request.Request(TOKEN_URL, data=b'', method='POST', headers={
        'Authorization': 'Basic ' + base64.b64encode(f'{cid}:{secret}'.encode()).decode(),
        'Content-Type': 'application/x-www-form-urlencoded'})
    code, body = http(req)
    if code != 200:
        note(f'RTE token: HTTP {code} {body[:200]}')
        return None
    return json.loads(body)['access_token']


def call(tok, start, end):
    """Try the documented resource with and without a date window, v1 then v2."""
    fmt = lambda d: d.strftime('%Y-%m-%dT00:00:00+01:00')
    q = '?' + urllib.parse.urlencode({'start_date': fmt(start), 'end_date': fmt(end)})
    urls = [SIGNAL_URL + q, SIGNAL_URL, SIGNAL_URL.replace('/v1/', '/v2/') + q, SIGNAL_URL.replace('/v1/', '/v2/')]
    for url in urls:
        code, body = http(urllib.request.Request(url, headers={'Authorization': 'Bearer ' + tok, 'Accept': 'application/json'}))
        path = url.split('open_api')[-1].split('?')[0] + (' (dates)' if '?' in url else '')
        if code == 200:
            print(f'RTE Signal API OK: {path}')
            return json.loads(body) if body.strip() else {}
        note(f'RTE Signal {path}: HTTP {code} {body[:200]}')
    return None


def parse(obj, days):
    """Walk the answer: any object carrying a date and a PP indication (PP, or PP1 / PP2 before Nov. 2026)."""
    if isinstance(obj, list):
        for x in obj:
            parse(x, days)
        return
    if not isinstance(obj, dict):
        return
    text = json.dumps(obj).upper()
    d = None
    for k, v in obj.items():
        if isinstance(v, str) and re.match(r'^\d{4}-\d{2}-\d{2}', v) and any(t in k.lower() for t in ('date', 'day', 'jour', 'start')):
            d = v[:10]
            break
    flat = {k.lower(): v for k, v in obj.items() if not isinstance(v, (dict, list))}
    if d:
        kind = ' '.join(str(flat.get(k, '')) for k in ('signal_type', 'type', 'signal', 'value')).upper()
        if any(flat.get(k) is True for k in ('pp', 'pp1', 'pp2')) or re.search(r'\bPP[12]?\b', kind) or re.search(r'"PP[12]?"', text):
            days[d] = {'pp': True}
    for v in obj.values():
        if isinstance(v, (dict, list)):
            parse(v, days)


def colour(v):
    """R, W or B from a Tempo colour (text in French or English, or the 1-3 code); None when not yet known."""
    if isinstance(v, bool):
        return None
    if isinstance(v, int):
        return {1: 'B', 2: 'W', 3: 'R'}.get(v)
    if isinstance(v, str):
        u = v.upper()
        for keys, c in ((('ROUGE', 'RED'), 'R'), (('BLANC', 'WHITE'), 'W'), (('BLEU', 'BLUE'), 'B')):
            if any(k in u for k in keys):
                return c
    return None


DATE = re.compile(r'^\d{4}-\d{2}-\d{2}')


def tempo_parse(obj, out):
    """Any {"YYYY-MM-DD": colour} map, or any object with a date and a colour field, anywhere in the answer."""
    if isinstance(obj, list):
        for x in obj:
            tempo_parse(x, out)
        return
    if not isinstance(obj, dict):
        return
    d = c = None
    for k, v in obj.items():
        if DATE.match(str(k)) and not isinstance(v, (dict, list)):
            cc = colour(v)
            if cc:
                out[str(k)[:10]] = cc
        elif isinstance(v, str) and DATE.match(v) and any(t in k.lower() for t in ('date', 'jour', 'day')):
            d = v[:10]
        elif k.lower() in ('codejour', 'couleur', 'color', 'colour', 'couleurjour', 'value', 'libcouleur', 'tempo'):
            c = colour(v) or c
    if d and c:
        out[d] = c
    for v in obj.values():
        if isinstance(v, (dict, list)):
            tempo_parse(v, out)


def tempo():
    """Tempo colours of this season (September to August), from the first source that answers."""
    t = date.today()
    y = t.year if t.month >= 9 else t.year - 1
    for tpl in TEMPO_URLS:
        url = tpl.format(season=f'{y}-{y + 1}')
        try:
            code, body = http(urllib.request.Request(url, headers=UA))
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            note(f'Tempo {url.split("/")[2]}: {e}')
            continue
        if code != 200:
            note(f'Tempo {url.split("/")[2]}: HTTP {code}')
            continue
        try:
            ans = json.loads(body)
        except ValueError:
            note(f'Tempo {url.split("/")[2]}: not JSON')
            continue
        cols = {}
        tempo_parse(ans, cols)
        if cols:
            print(f'Tempo colours read from {url.split("/")[2]}: {len(cols)} days, last {max(cols)}')
            return url, ans, cols
        note(f'Tempo {url.split("/")[2]}: no colour found')
    return None


def kept_days():
    if not os.path.exists(OUT):
        return {}
    with open(OUT) as f:   # days kept from PP1 / PP2 (before Nov. 2026) count as PP days
        return {d: {'pp': True} for d, e in json.load(f).get('days', {}).items() if e.get('pp') or e.get('pp1') or e.get('pp2')}


def write(days, source, via, known=None):
    now = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    out = {'updated': now, 'checked': now, 'source': source, 'via': via, 'days': dict(sorted(days.items()))}
    if known:
        out['known'] = known
    if via != 'signal' and LAST_ERROR:
        out['apiError'] = ' · '.join(LAST_ERROR)[:300]   # the Signal API is still broken: shown on the Data status page
    with open(OUT, 'w') as f:
        json.dump(out, f, separators=(',', ':'))


def from_tempo():
    got = tempo()
    if not got:
        return False
    url, ans, cols = got
    with open(RAW, 'w') as f:
        json.dump({'tempo': url, 'answer': ans}, f, indent=1)
    days = {d: e for d, e in kept_days().items() if d < PP_IS_RED}
    red = {d: {'pp': True} for d, c in cols.items() if d >= PP_IS_RED and c == 'R'}
    days.update(red)
    write(days, 'RTE, red Tempo days (= PP days since 1 Nov. 2026) via ' + url.split('/')[2], 'tempo', max(cols))
    print(f'rte_pp.json: {len(red)} PP days from the Tempo colours, known up to {max(cols)}')
    return True


def main():
    cid, secret = os.environ.get('RTE_CLIENT_ID'), os.environ.get('RTE_CLIENT_SECRET')
    ans = None
    if cid and secret:
        today = date.today()
        start, end = today - timedelta(days=30), today + timedelta(days=2)
        tok = token(cid, secret)
        ans = call(tok, start, end) if tok else None
    else:
        note('RTE_CLIENT_ID / RTE_CLIENT_SECRET not set')
    if ans is None:
        if from_tempo():
            return 0
        record_failure()
        return 1
    with open(RAW, 'w') as f:
        json.dump(ans, f, indent=1)
    old = kept_days()
    days = {}
    parse(ans, days)
    old.update(days)
    write(old, 'RTE Data Portal, Signal API (PP peak days)', 'signal')
    print(f'rte_pp.json: {len(days)} signalled days in the last call, {len(old)} in total')
    return 0


if __name__ == '__main__':
    sys.exit(main())
