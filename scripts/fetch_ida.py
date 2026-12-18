#!/usr/bin/env python3
"""Prices of the SIDC intraday auctions (IDA1 15:00 D-1, IDA2 22:00 D-1, IDA3 10:00 D for 12:00-24:00) for France and
the Core zones around it, REBUILT from market-coupling identities: no free publisher prints the French IDA price
(ENTSO-E's A44 with contract A07 carries Spain since 2026 and Czechia since late 2026 only, probe of 18 Dec. 2026).

Identity (validated on 17 Dec. 2026, exact on every quarter-hour):
  JAO's Core intraday publication tool gives, for each auction and quarter-hour, the price spread of every Core
  border: border_A_B = price(B) - price(A) (border_FR_ES = ES - FR, border_FR_DE = DE - FR...).
  OMIE publishes the Spanish price of each auction (marginalpibc_YYYYMMDDSS.1, SS = 01, 02, 03).
  So FR = ES - border_FR_ES, and every Core zone linked by a border follows: DE_LU = FR + border_FR_DE, BE = FR +
  border_FR_BE, NL, AT, CZ, PL... The same identity on JAO's day-ahead spreads gives back the day-ahead prices of
  data/history/daily (tests/test_ida.py), which fixes the sign.
  Second anchor (optional, ENTSOE_TOKEN): ENTSO-E's Czech IDA price (A44, contract A07, classification sequence 1/2/3
  = IDA1/2/3); the rebuilt Czech price must equal it. The day records the largest gap; a day without a second anchor
  is marked checked: false. Without OMIE, ENTSO-E's Spanish IDA price is the anchor (when a key is set).
  OMIE files a day's auction prices the day after (18 Dec. 2026: no file for the 18th at 19:14, the 17th's there): without
  a key, the day's French price appears the next morning. JAO leaves the FR-ES spread empty on some IDA1 days (e.g.
  28 Jan. 2026, and at go-live in June 2024): there, only a published Czech price (ENTSO-E, key) can anchor France.

Sources and terms: JAO publication tool (public API, no key, fair use <= 10 requests a minute; JAO's terms restrict
redistributing its content and anything derived without written consent outside legitimate use: the owner accepts
that risk and keeps the page free, for teaching, 18 Dec. 2026), OMIE (public files, « source: OMIE » to be cited), ENTSO-E Transparency (key).

Writes
  data/history/ida/YYYY-MM.json   one file per month of delivery days
      {"days": {D: {"ida1": {zone: [96]} | null, "ida2": ..., "ida3": ...,       96 quarter-hours on the Paris clock
                    "avg": {"ida1": {zone: avg}, ...},                             on every delivered quarter-hour
                    "check": {"checked": bool, "maxDiff": float | null, "anchor2": str | null}}}}
      IDA3 covers 12:00-24:00: its first 48 slots are null. A cancelled or unpublished auction is null: never filled.
      Clock-change days follow data/history/daily (scripts/pk_time.py): the hour played twice in October is averaged
      into its four slots, the skipped hour in March left null; "avg" counts every delivered quarter-hour.
  data/history/ida/summary.json   per zone and day: IDA averages and the day-ahead average over the SAME slots
      (data/history/daily, not copied), and the mean absolute gap per quarter-hour, for the page's history.

  python scripts/fetch_ida.py                                  the last 3 days and tomorrow
  python scripts/fetch_ida.py --since 2024-06-14 [--until D]   backfill (IDA go-live: 13 June 2024 for 14 June)
  python scripts/fetch_ida.py --since 2024-06-14 --skip-done   resume a backfill: days already on file are skipped
  python scripts/fetch_ida.py --summary-only                   rebuild summary.json from the monthly files
"""
import json
import os
import sys
import time
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'history' / 'ida'
DAILY = ROOT / 'data' / 'history' / 'daily'
PARIS = ZoneInfo('Europe/Paris')
UTC = timezone.utc
UA = {'User-Agent': 'PowerKlock (github.com/TomSRemy/PowerKlock)'}
GO_LIVE = date(2024, 6, 14)

JAO = 'https://publicationtool.jao.eu/coreID/api/data/ID{n}_priceSpread'
JAO_DA = 'https://publicationtool.jao.eu/core/api/data/priceSpread'
OMIE = 'https://www.omie.es/en/file-download?parents=marginalpibc&filename=marginalpibc_{d}{s:02d}.1'
ENTSOE = 'https://web-api.tp.entsoe.eu/api'
EIC = {'ES': '10YES-REE------0', 'CZ': '10YCZ-CEPS-----N'}
JAO_GAP = float(os.environ.get('IDA_JAO_GAP', '6.5'))   # seconds between two JAO requests: at most 10 a minute (fair use);
                                                         # two backfills side by side set 12 each
OMIE_GAP = 0.4

# zones kept (the site's names); JAO names DE for Germany-Luxembourg and DK1 for West Denmark
ZONES = ('FR', 'BE', 'DE_LU', 'NL', 'AT', 'CZ', 'PL', 'ES')
JAO_NAME = {'DE': 'DE_LU', 'DK1': 'DK_W'}
AUCTIONS = ('ida1', 'ida2', 'ida3')

SOURCES = [
    {'name': 'JAO publication tool, Core intraday auctions, price spreads per border (publicationtool.jao.eu/coreID)',
     'terms': 'public API, no key, fair use <= 10 requests a minute; redistribution of derived content outside legitimate use needs JAO\'s written consent; shown free, for teaching'},
    {'name': 'OMIE, marginal prices of the intraday auctions, Spain (omie.es, marginalpibc files)', 'terms': 'public files, source to be cited: OMIE'},
    {'name': 'ENTSO-E Transparency Platform, A44 prices with contract A07 (intraday auctions), Czechia (second anchor) and Spain', 'terms': 'free account key, optional'},
]
METHOD = ('Rebuilt, not published: FR = ES - border_FR_ES, where ES is OMIE\'s Spanish price of the auction and '
          'border_A_B = price(B) - price(A) is JAO\'s Core spread; every other zone = FR + the spreads of the borders '
          'linking it. Check: the rebuilt Czech price equals ENTSO-E\'s published one (maxDiff, EUR/MWh); checked: false '
          'when no second anchor was available. Calculation: PowerKlock.')


# ── time ──────────────────────────────────────────────────────────────

def day_start_utc(d):
    return datetime(d.year, d.month, d.day, tzinfo=PARIS).astimezone(UTC)


def qkey(t):
    """quarter-hour index of an UTC instant"""
    return int(t.timestamp()) // 900


def day_quarters(d):
    """the delivered quarter-hours of Paris day d (92, 96 or 100), as UTC quarter indexes"""
    a, b = qkey(day_start_utc(d)), qkey(day_start_utc(d + timedelta(days=1)))
    return list(range(a, b))


def slots96(d, values):
    """{utc quarter: price} of day d → 96 slots on the Paris clock (scripts/pk_time.py convention: the repeated hour
    averaged, the skipped hour None); None where the auction gave nothing"""
    acc = {}
    for q in day_quarters(d):
        v = values.get(q)
        if v is None:
            continue
        loc = datetime.fromtimestamp(q * 900, UTC).astimezone(PARIS)
        acc.setdefault(loc.hour * 4 + loc.minute // 15, []).append(v)
    return [round(sum(acc[k]) / len(acc[k]), 2) if k in acc else None for k in range(96)]


# ── JAO ───────────────────────────────────────────────────────────────

def zone_of(code):
    return JAO_NAME.get(code, code)


def parse_jao(rows):
    """JAO rows → {utc quarter: {(A, B): price(B) - price(A)}}; an hourly row covers its four quarters"""
    out = {}
    for r in rows or []:
        t = r.get('dateTimeUtc')
        if not t:
            continue
        u = datetime.fromisoformat(t.replace('Z', '+00:00'))
        sp = {}
        for k, v in r.items():
            if k.startswith('border_') and v is not None:
                a, _, b = k[7:].partition('_')
                sp[(zone_of(a), zone_of(b))] = float(v)
        if sp:
            out[qkey(u)] = sp
    return out


def spread_zones(anchor_zone, anchor_price, spreads):
    """every zone reachable from the anchor through the borders: price(B) = price(A) + border_A_B"""
    prices = {anchor_zone: anchor_price}
    todo = [anchor_zone]
    while todo:
        a = todo.pop()
        for (x, y), s in spreads.items():
            if x == a and y not in prices:
                prices[y] = prices[a] + s
                todo.append(y)
            elif y == a and x not in prices and (y, x) not in spreads:
                prices[x] = prices[a] - s
                todo.append(x)
    return prices


_last_jao = [0.0]


def jao_get(url, t0, t1, session=None):
    """rows between two UTC instants (at most 2 days a call), paced under 10 requests a minute; None if no answer"""
    import requests
    s = session or requests
    for k in range(4):
        wait = JAO_GAP - (time.time() - _last_jao[0])
        if wait > 0:
            time.sleep(wait)
        _last_jao[0] = time.time()
        try:
            r = s.get(url, params={'FromUtc': t0.strftime('%Y-%m-%dT%H:%M:%S.000Z'), 'ToUtc': t1.strftime('%Y-%m-%dT%H:%M:%S.000Z')},
                      headers=UA, timeout=120)
            if r.status_code == 200:
                return r.json().get('data') or []
            if r.status_code == 429:
                time.sleep(60)
        except ValueError:
            pass
        except Exception as e:   # noqa: BLE001 (network: try again)
            print('  JAO', type(e).__name__, flush=True)
        time.sleep(10 * (k + 1))
    return None


# ── OMIE ──────────────────────────────────────────────────────────────

def parse_omie(text, d):
    """an OMIE marginalpibc file → {utc quarter: Spanish price} for Paris day d (Spain keeps the same clock).
    Lines 'year;month;day;period;PT;ES;'; periods count from local midnight, quarter-hours (92/96/100 a day) since
    the 15-minute switch (19 March 2025 for the auctions), hours (23/24/25) before: told apart in each file."""
    rows = []
    for line in (text or '').splitlines():
        p = line.strip().split(';')
        if len(p) < 6 or not p[0].isdigit():
            continue
        try:
            if date(int(p[0]), int(p[1]), int(p[2])) != d:
                continue
            per = int(p[3])
            es = float(p[5]) if p[5].strip() not in ('', '-') else None
        except ValueError:
            continue
        if es is not None:
            rows.append((per, es))
    if not rows:
        return {}
    n_day = len(day_quarters(d))
    hourly = max(p for p, _ in rows) <= n_day // 4
    step = 4 if hourly else 1
    q0 = qkey(day_start_utc(d))
    out = {}
    for per, es in rows:
        for j in range(step):
            out[q0 + (per - 1) * step + j] = es
    return out


def omie_get(d, session_no, session=None):
    import requests
    s = session or requests
    url = OMIE.format(d=d.strftime('%Y%m%d'), s=session_no)
    for k in range(3):
        try:
            time.sleep(OMIE_GAP)
            r = s.get(url, headers=UA, timeout=60)
            if r.status_code == 200:
                txt = r.content.decode('latin-1')
                return txt if 'MARGINALPIBC' in txt.upper() else ''
            if r.status_code == 404:
                return ''
        except Exception as e:   # noqa: BLE001
            print('  OMIE', type(e).__name__, flush=True)
        time.sleep(5 * (k + 1))
    return None


# ── ENTSO-E (optional, key) ───────────────────────────────────────────

def parse_entsoe_ida(xml_text):
    """A44 document with contract A07 → {1|2|3: {utc quarter: price}}, the auction told apart by the classification
    sequence position (1 = IDA1, 2 = IDA2, 3 = IDA3). Curve A03: a missing position repeats the last one."""
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return {}
    loc = lambda e: e.tag.split('}')[-1]   # noqa: E731

    def child(e, name):
        for c in e:
            if loc(c) == name:
                return c
        return None

    out = {}
    for ts in root.iter():
        if loc(ts) != 'TimeSeries':
            continue
        seq = 1
        for c in ts.iter():
            if loc(c) == 'classificationSequence_AttributeInstanceComponent.position':
                try:
                    seq = int((c.text or '1').strip())
                except ValueError:
                    pass
        for per in ts:
            if loc(per) != 'Period':
                continue
            ti = child(per, 'timeInterval')
            res = (child(per, 'resolution').text or 'PT60M').strip() if child(per, 'resolution') is not None else 'PT60M'
            mins = {'PT15M': 15, 'PT30M': 30, 'PT60M': 60}.get(res)
            if ti is None or not mins:
                continue
            t0 = datetime.strptime(child(ti, 'start').text.strip(), '%Y-%m-%dT%H:%MZ').replace(tzinfo=UTC)
            t1 = datetime.strptime(child(ti, 'end').text.strip(), '%Y-%m-%dT%H:%MZ').replace(tzinfo=UTC)
            pts = {}
            for pt in per:
                if loc(pt) != 'Point':
                    continue
                pos, pr = child(pt, 'position'), child(pt, 'price.amount')
                if pos is not None and pr is not None:
                    pts[int(pos.text)] = float(pr.text)
            n = int((t1 - t0).total_seconds() // 60 // mins)
            last = None
            dst = out.setdefault(seq, {})
            for i in range(1, n + 1):
                last = pts.get(i, last)
                if last is None:
                    continue
                for j in range(mins // 15):
                    dst[qkey(t0) + (i - 1) * (mins // 15) + j] = last
    return out


def entsoe_get(zone, t0, t1):
    tok = os.environ.get('ENTSOE_TOKEN')
    if not tok:
        return None
    import requests
    try:
        r = requests.get(ENTSOE, params={'securityToken': tok, 'documentType': 'A44', 'in_Domain': EIC[zone], 'out_Domain': EIC[zone],
                                         'contract_MarketAgreement.type': 'A07', 'periodStart': t0.strftime('%Y%m%d%H%M'),
                                         'periodEnd': t1.strftime('%Y%m%d%H%M')}, timeout=120)
        return parse_entsoe_ida(r.text) if r.status_code == 200 else {}
    except Exception as e:   # noqa: BLE001
        print('  ENTSO-E', type(e).__name__, flush=True)
        return None


# ── rebuilding a day ──────────────────────────────────────────────────

def rebuild_day(d, n, spreads, es, cz=None):
    """auction n of day d → (record {zone: [96]} or None, avg {zone: x}, max |CZ rebuilt - CZ published| or None).
    spreads: {utc quarter: {(A, B): spread}} (JAO); es: {utc quarter: Spanish price}; cz: {utc quarter: Czech price}.
    A quarter-hour is priced only when the auction covered it (JAO row) and an anchor is known (Spain with the FR-ES
    spread, else the published Czech price): nothing invented."""
    per_zone = {z: {} for z in ZONES}
    diff = None
    for q in day_quarters(d):
        sp, e = spreads.get(q), es.get(q)
        if sp is None:
            continue
        if e is not None and (('FR', 'ES') in sp or ('ES', 'FR') in sp):
            fr = e - sp[('FR', 'ES')] if ('FR', 'ES') in sp else e + sp[('ES', 'FR')]
            prices = spread_zones('FR', fr, sp)
            prices['ES'] = e
        elif cz and q in cz:
            # no FR-ES spread that quarter-hour (JAO leaves it empty on some IDA1 days): the published Czech price
            # anchors instead (ENTSO-E, key); then there is no second anchor to check against
            prices = spread_zones('CZ', cz[q], sp)
            if 'FR' not in prices:
                continue
            for z in ZONES:
                if z in prices:
                    per_zone[z][q] = prices[z]
            continue
        else:
            continue
        for z in ZONES:
            if z in prices:
                per_zone[z][q] = prices[z]
        if cz and q in cz and 'CZ' in prices:
            g = abs(prices['CZ'] - cz[q])
            diff = g if diff is None or g > diff else diff
    if not per_zone['FR']:
        return None, None, diff
    rec, avg = {}, {}
    for z, vals in per_zone.items():
        if vals:
            rec[z] = slots96(d, vals)
            avg[z] = round(sum(vals.values()) / len(vals), 2)
    return rec, avg, diff


def fetch_range(d0, d1, skip=frozenset()):
    """every auction of the Paris days d0..d1 → {day iso: record}"""
    import requests
    s = requests.Session()
    out = {}
    d = d0
    while d <= d1:
        w1 = min(d + timedelta(days=1), d1)                   # two delivery days a request (JAO: at most 48 hours)
        if day_start_utc(w1 + timedelta(days=1)) - day_start_utc(d) > timedelta(hours=48):
            w1 = d                                            # with the 25-hour day, two days are 49 hours: one at a time
        days = [d + timedelta(days=i) for i in range((w1 - d).days + 1)]
        days = [x for x in days if x.isoformat() not in skip]
        if not days:
            d = w1 + timedelta(days=1)
            continue
        t0, t1 = day_start_utc(days[0]), day_start_utc(days[-1] + timedelta(days=1))
        cz_pub = entsoe_get('CZ', t0, t1) or {}
        es_pub = None
        recs = {x.isoformat(): {'ida1': None, 'ida2': None, 'ida3': None, 'avg': {}, 'check': {'checked': False, 'maxDiff': None, 'anchor2': None}} for x in days}
        for n in (1, 2, 3):
            rows = jao_get(JAO.format(n=n), t0, t1, s)
            spreads = parse_jao(rows) if rows else {}
            for x in days:
                rec = recs[x.isoformat()]
                txt = omie_get(x, n, s)
                es = parse_omie(txt, x) if txt else {}
                if not es and os.environ.get('ENTSOE_TOKEN'):
                    if es_pub is None:
                        es_pub = entsoe_get('ES', t0, t1) or {}
                    es = es_pub.get(n, {})
                r, avg, diff = rebuild_day(x, n, spreads, es, cz_pub.get(n))
                key = f'ida{n}'
                rec[key] = r
                if avg:
                    rec['avg'][key] = avg
                if diff is not None:
                    c = rec['check']
                    c['maxDiff'] = round(max(diff, c['maxDiff'] or 0), 3)
                    c['anchor2'] = 'ENTSO-E CZ (A44, contract A07)'
                    c['checked'] = True
                if rows is None or txt is None:
                    rec.setdefault('unanswered', []).append(key)   # no answer from a server: tried again next run
        for x in days:
            rec = recs[x.isoformat()]
            got = [k for k in AUCTIONS if rec[k]]
            print(x, 'FR', ' '.join(f"{k}={rec['avg'].get(k, {}).get('FR')}" for k in AUCTIONS), '' if got else '(nothing)', flush=True)
            out[x.isoformat()] = rec
        yield out
        out = {}
        d = w1 + timedelta(days=1)


# ── files ─────────────────────────────────────────────────────────────

def month_doc(ym):
    f = OUT / f'{ym}.json'
    if f.exists():
        return json.loads(f.read_text())
    return {'month': ym, 'unit': 'EUR/MWh', 'zones': list(ZONES), 'auctions': {'ida1': 'IDA1, 15:00 D-1, 00:00-24:00', 'ida2': 'IDA2, 22:00 D-1, 00:00-24:00',
            'ida3': 'IDA3, 10:00 D, 12:00-24:00'}, 'slots': '96 quarter-hours of the delivery day on the Paris clock (first = 00:00-00:15)',
            'sources': SOURCES, 'method': METHOD, 'days': {}}


def write(path, doc):
    """written whole or not at all (a reader never sees half a file)"""
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(doc, separators=(',', ':'), ensure_ascii=False))
    os.replace(tmp, path)


def save(recs):
    by_month = {}
    for d, r in recs.items():
        by_month.setdefault(d[:7], {})[d] = r
    OUT.mkdir(parents=True, exist_ok=True)
    for ym, dd in by_month.items():
        doc = month_doc(ym)
        for d, r in dd.items():
            old = doc['days'].get(d)
            # a server that did not answer keeps what was on file
            if old and r.get('unanswered'):
                for k in r['unanswered']:
                    if old.get(k) and not r.get(k):
                        r[k] = old[k]
                        if k in old.get('avg', {}):
                            r['avg'][k] = old['avg'][k]
            if not any(r.get(k) for k in AUCTIONS) and not old and d >= datetime.now(PARIS).date().isoformat():
                continue   # a day to come with nothing yet: not filed
            doc['days'][d] = r
        doc['days'] = dict(sorted(doc['days'].items()))
        doc['sources'], doc['method'] = SOURCES, METHOD
        write(OUT / f'{ym}.json', doc)


def da_slots(d, zone):
    f = DAILY / f'{d}.json'
    if not f.exists():
        return None
    try:
        z = json.loads(f.read_text()).get('zones', {}).get(zone) or {}
    except ValueError:
        return None
    h = z.get('hourly')
    return h if isinstance(h, list) and len(h) == 96 else None


def gap_stats(ida, da):
    """(IDA average, day-ahead average, mean |IDA - DA|) on the slots both priced; None when none"""
    if not ida or not da:
        return None
    pairs = [(a, b) for a, b in zip(ida, da) if a is not None and b is not None]
    if not pairs:
        return None
    n = len(pairs)
    return [round(sum(a for a, _ in pairs) / n, 2), round(sum(b for _, b in pairs) / n, 2), round(sum(abs(a - b) for a, b in pairs) / n, 2)]


def summary():
    zones = {z: {} for z in ZONES}
    checked = {}
    for f in sorted(OUT.glob('20??-??.json')):
        for d, r in json.loads(f.read_text())['days'].items():
            checked[d] = (r.get('check') or {}).get('maxDiff') if (r.get('check') or {}).get('checked') else None
            for z in ZONES:
                da = da_slots(d, z)
                row = []
                for k in AUCTIONS:
                    row += gap_stats((r.get(k) or {}).get(z), da) or [None, None, None]
                if any(v is not None for v in row):
                    zones[z][d] = row
    doc = {'about': 'Per zone and delivery day: [IDA1 avg, day-ahead avg on the same quarter-hours, mean |IDA1 - DA|, then IDA2, then IDA3] '
                    '(EUR/MWh, on the 96 Paris-clock slots both priced). IDA prices rebuilt (see the monthly files); day-ahead from data/history/daily.',
           'sources': SOURCES, 'method': METHOD, 'updated': datetime.now(UTC).strftime('%Y-%m-%dT%H:%MZ'),
           'checked': {d: v for d, v in checked.items() if v is not None},
           'zones': {z: dict(sorted(v.items())) for z, v in zones.items() if v}}
    OUT.mkdir(parents=True, exist_ok=True)
    write(OUT / 'summary.json', doc)
    print('summary', {z: len(v) for z, v in doc['zones'].items()})


def main():
    a = sys.argv
    if '--summary-only' in a:
        summary()
        return
    today = datetime.now(PARIS).date()
    d0 = date.fromisoformat(a[a.index('--since') + 1]) if '--since' in a else today - timedelta(days=3)
    d1 = date.fromisoformat(a[a.index('--until') + 1]) if '--until' in a else today + timedelta(days=1)
    d0 = max(d0, GO_LIVE)
    skip = set()
    if '--skip-done' in a:
        for f in OUT.glob('20??-??.json'):
            for d, r in json.loads(f.read_text())['days'].items():
                if not r.get('unanswered') and date.fromisoformat(d) < today - timedelta(days=3):
                    skip.add(d)
    for chunk in fetch_range(d0, d1, skip):
        save(chunk)
    summary()


if __name__ == '__main__':
    main()
