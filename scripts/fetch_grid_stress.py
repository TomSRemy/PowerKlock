#!/usr/bin/env python3
"""Grid under stress, day by day (Paris delivery days) → data/history/grid_stress.json.

One line per day, used by Markets › Day-ahead › Balancing (js/grid-stress.js) and by the « grid under stress »
alert (js/alerts.js, scripts/alerts.py):
  freq    grid frequency, Energy-Charts / Fraunhofer ISE (CC BY 4.0), one value per second measured at Freiburg
          (the continental European grid is synchronous, so it is France's frequency too): daily minimum and its time,
          seconds below 49.95 Hz in all, and the longest stretch below 49.95 Hz (from, to)
  be      Belgian prices of upward balancing energy per minute (Elia open data ods165, no key): the marginal
          incremental price (MIP, the highest price of the upward aFRR and mFRR energy activated in the minute):
          minutes exactly at the €15,000/MWh cap, daily maximum and its time; and the aFRR price alone (r2priceup,
          the common PICASSO price): its maximum and the minutes from 14,999 €/MWh (it nears the cap, not on it)
  de, nl  prices of activated balancing energy (ENTSO-E A84, aFRR and mFRR, upward), per quarter-hour: maximum and
          quarter-hours at the cap; needs ENTSOE_TOKEN (skipped without it)
  fr      from files the site already keeps (no new source):
          forecast error (data/history/forecast: TSO day-ahead forecasts and actuals, Energy-Charts / ENTSO-E,
          hourly): largest gap demand − forecast, solar and wind shortfalls, residual shortfall = the three added;
          French imbalance price PRE− (data/history/fr_imbalance_price, ENTSO-E A85): max and quarter-hours > 1,000;
          oil and coal running (data/history/rte, éCO2mix): daily average MW
  stress  the alert thresholds met that day (imbalance > 1,000 €/MWh, frequency under 49.95 Hz for more than 10
          minutes in a row, residual shortfall above 5 GW)

    python scripts/fetch_grid_stress.py            # the last 4 days (60 when there is no file yet)
    python scripts/fetch_grid_stress.py --days 30
"""
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'history', 'grid_stress.json')
PARIS = ZoneInfo('Europe/Paris')
UA = {'User-Agent': 'PowerKlock data job'}
CAP = 15000.0            # harmonised cap of the European balancing platforms, €/MWh (set by ACER)
F_LOW = 49.95            # Hz
AFRR_TOL = 1.0           # €/MWh: the aFRR price counts as at the cap from 14,999 €/MWh
THR = {'imb': 1000.0, 'freqMin': 10.0, 'gapGW': 5.0}
DE_AREAS = ['10YDE-RWENET---I', '10YDE-EON------1', '10YDE-ENBW-----N', '10YDE-VE-------2']   # the four German control areas
NL_AREA = '10YNL----------L'
DIAG = []


def bounds(d):
    a = datetime(d.year, d.month, d.day, tzinfo=PARIS)
    b = datetime.combine(d + timedelta(days=1), datetime.min.time(), tzinfo=PARIS)
    return a, b


def hms(ts):
    return datetime.fromtimestamp(ts, timezone.utc).astimezone(PARIS).strftime('%H:%M:%S')


def get(url, **kw):
    for k in range(3):
        try:
            r = requests.get(url, headers=UA, timeout=90, **kw)
            if r.status_code == 200:
                return r
            DIAG.append(f'{url.split("?")[0]} HTTP {r.status_code}')
            if r.status_code == 429:          # rate limit (Energy-Charts): wait, then try again
                time.sleep(30 * (k + 1))
        except requests.RequestException as e:
            DIAG.append(f'{url.split("?")[0]} {type(e).__name__}')
    return None


def frequency(d):
    a, b = bounds(d)
    r = get('https://api.energy-charts.info/frequency', params={'region': 'DE-Freiburg', 'start': a.isoformat(), 'end': b.isoformat()})
    if not r:
        return None
    try:
        j = r.json()
    except ValueError:
        return None
    pts = [(t, v) for t, v in zip(j.get('unix_seconds') or [], j.get('data') or []) if v is not None and a.timestamp() <= t < b.timestamp()]
    if len(pts) < 3600:          # less than an hour of data: not a day
        return None
    t_min, v_min = min(pts, key=lambda p: p[1])
    below = sum(1 for _, v in pts if v < F_LOW)
    best, run, start, best_from, best_to, prev = 0, 0, None, None, None, None
    for t, v in pts:
        if v < F_LOW and prev is not None and t - prev <= 2 and run:
            run += t - prev
        elif v < F_LOW:
            run, start = 1, t
        else:
            run = 0
        if v < F_LOW and run > best:
            best, best_from, best_to = run, start, t
        prev = t
    return {'min': round(v_min, 3), 'minAt': hms(t_min), 'belowMin': round(below / 60, 1), 'n': len(pts),
            'longestMin': round(best / 60, 1), 'longestFrom': hms(best_from) if best_from else None, 'longestTo': hms(best_to) if best_to else None}


def elia(d):
    a, b = bounds(d)
    au, bu = a.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), b.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    rows = None
    for ds in ('ods165', 'ods161'):   # validated history, then near real time
        r = get(f'https://opendata.elia.be/api/explore/v2.1/catalog/datasets/{ds}/exports/json',
                params={'select': 'datetime,marginalincrementalprice' + (',r2priceup' if ds == 'ods165' else ''), 'where': f'datetime>="{au}" and datetime<"{bu}"', 'order_by': 'datetime'})
        try:
            rows = [x for x in (r.json() if r else []) if x.get('marginalincrementalprice') is not None]
        except ValueError:
            rows = []
        if len(rows) >= 60:
            break
    if not rows or len(rows) < 60:
        return None
    top = max(rows, key=lambda x: x['marginalincrementalprice'])
    at_cap = [x for x in rows if x['marginalincrementalprice'] >= CAP - 0.01]
    out = {'max': round(top['marginalincrementalprice'], 2), 'maxAt': datetime.fromisoformat(top['datetime']).astimezone(PARIS).strftime('%H:%M'),
           'capMin': len(at_cap), 'n': len(rows)}
    hm = lambda x: datetime.fromisoformat(x['datetime']).astimezone(PARIS).strftime('%H:%M')
    if at_cap:
        out['capFrom'], out['capTo'] = hm(at_cap[0]), hm(at_cap[-1])
    # the Belgian aFRR price (r2priceup): the common PICASSO price, which nears the cap without settling exactly on
    # it (14,999.93 to 14,999.99 €/MWh on 7 Dec. 2026): counted at the cap from 14,999 €/MWh, within 1 €
    af = [x for x in rows if x.get('r2priceup') is not None]
    if len(af) >= 60:
        top_a = max(af, key=lambda x: x['r2priceup'])
        near = [x for x in af if x['r2priceup'] >= CAP - AFRR_TOL]
        out['afrr'] = {'max': round(top_a['r2priceup'], 2), 'maxAt': hm(top_a), 'capMin': len(near)}
        if near:
            out['afrr']['capFrom'], out['afrr']['capTo'] = hm(near[0]), hm(near[-1])
    return out


def _iso_step(res):
    """PT15M, PT1M, PT4S, PT1H → seconds"""
    m = re.match(r'PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$', res or '')
    return (int(m.group(1) or 0) * 3600 + int(m.group(2) or 0) * 60 + int(m.group(3) or 0)) if m else 900


def _up_prices(xml):
    """{utc quarter-hour start: highest upward activation price in it} from an A84 document, any resolution"""
    out = {}
    for ts in re.findall(r'<TimeSeries>(.*?)</TimeSeries>', xml or '', re.S):
        if (re.search(r'<flowDirection.direction>(\w+)<', ts) or [None, None])[1] != 'A01':
            continue
        for per in re.findall(r'<Period>(.*?)</Period>', ts, re.S):
            st = re.search(r'<start>(.*?)</start>', per)
            if not st:
                continue
            t0 = datetime.strptime(st.group(1).strip(), '%Y-%m-%dT%H:%MZ').replace(tzinfo=timezone.utc)
            step = _iso_step((re.search(r'<resolution>(.*?)</resolution>', per) or [None, ''])[1].strip())
            for pos, val in re.findall(r'<position>(\d+)</position>.*?<activation_Price.amount>([-\d.]+)</activation_Price.amount>', per, re.S):
                t = t0 + timedelta(seconds=step * (int(pos) - 1))
                q = t.replace(minute=t.minute - t.minute % 15, second=0)
                out[q] = max(float(val), out.get(q, float('-inf')))
    return out


# what each zone publishes on ENTSO-E (A84, upward and downward, checked 11 Dec. 2026 with --diag): Germany per control
# area as realised (A16) aFRR (A96) and mFRR (A97); the Netherlands by process: aFRR central (A67, PICASSO) and local
# (A68) selection, mFRR scheduled (A60) and direct (A61) activation
QUERIES = {
    'de': [(a, 'A16', bt) for a in DE_AREAS for bt in ('A96', 'A97')],
    'nl': [(NL_AREA, pt, None) for pt in ('A67', 'A68', 'A60', 'A61')],
}


def entsoe_up(key, d0, d1):
    """highest upward activation price per quarter-hour of a zone, days d0..d1 included, a week per request
    → {day: {max, maxAt, capQh, n}}"""
    if not os.environ.get('ENTSOE_TOKEN'):
        return {}
    try:
        from fetch_fr_imbalance_cost import fetch
    except Exception as e:   # noqa: BLE001
        DIAG.append(f'ENTSO-E helpers: {e}')
        return {}
    vals = {}
    d = d0
    while d <= d1:
        nxt = min(d + timedelta(days=7), d1 + timedelta(days=1))
        p0 = bounds(d)[0].astimezone(timezone.utc).strftime('%Y%m%d%H%M')
        p1 = bounds(nxt)[0].astimezone(timezone.utc).strftime('%Y%m%d%H%M')
        for area, pt, bt in QUERIES[key]:
            q = {'documentType': 'A84', 'processType': pt, 'controlArea_Domain': area, 'periodStart': p0, 'periodEnd': p1}
            if bt:
                q['businessType'] = bt
            try:
                got = _up_prices(fetch(q))
            except Exception as e:   # noqa: BLE001
                DIAG.append(f'A84 {key} {area} {pt} {bt}: {str(e)[:80]}')
                continue
            for t, v in got.items():
                vals[t] = max(v, vals.get(t, v))
        d = nxt
    by = {}
    for t, v in vals.items():
        by.setdefault(t.astimezone(PARIS).date().isoformat(), {})[t] = v
    out = {}
    for day, dv in by.items():
        t, v = max(dv.items(), key=lambda p: p[1])
        out[day] = {'max': round(v, 2), 'maxAt': t.astimezone(PARIS).strftime('%H:%M'), 'capQh': sum(1 for x in dv.values() if x >= CAP - 0.01), 'n': len(dv)}
    return out


def _load(rel):
    try:
        return json.load(open(os.path.join(ROOT, 'data', 'history', rel)))
    except (OSError, ValueError):
        return None


def forecast_error(d):
    """hourly (Energy-Charts: TSO day-ahead forecasts and actuals); the same calculation as js/grid-stress.js"""
    j = _load(f'forecast/{d:%Y-%m}.json')
    fr = ((j or {}).get('days') or {}).get(d.isoformat(), {}).get('FR')
    if not fr:
        return None

    def gap(k, sign):
        s = fr.get(k) or {}
        fc, act = s.get('fc') or [], s.get('act') or []
        return [sign * (a - f) if a is not None and f is not None else None for a, f in zip(act, fc)]
    load, solar, wind = gap('load', 1), gap('solar', -1), gap('wind', -1)
    n = len(load)
    if not n or all(x is None for x in load):
        return None
    resid = [None if load[i] is None else load[i] + (solar[i] if i < len(solar) and solar[i] is not None else 0) + (wind[i] if i < len(wind) and wind[i] is not None else 0) for i in range(n)]
    hours = [i for i, x in enumerate(resid) if x is not None]
    if len(hours) < 20:          # a day still being published
        return None
    i = max(hours, key=lambda k: resid[k])
    il = max((k for k in hours if load[k] is not None), key=lambda k: load[k])
    return {'residMaxMW': round(resid[i]), 'residAt': f'{i:02d}:00', 'loadAtMW': round(load[i]), 'solarAtMW': round(solar[i] or 0), 'windAtMW': round(wind[i] or 0),
            'loadMaxMW': round(load[il]), 'loadAt': f'{il:02d}:00'}


def fr_imbalance(d):
    j = _load(f'fr_imbalance_price/{d:%Y-%m}.json')
    v = (((j or {}).get('days') or {}).get(d.isoformat()) or {}).get('short') or []
    v = [x for x in v if x is not None]
    if len(v) < 90:
        return None
    return {'shortMax': round(max(v), 2), 'over1000': sum(1 for x in v if x > THR['imb'])}


def fossil(d):
    j = _load(f'rte/{d:%Y-%m}.json')
    day = ((j or {}).get('days') or {}).get(d.isoformat())
    if not day:
        return None
    out = {}
    for k in ('oil', 'coal'):
        v = [x for x in (day.get(k) or []) if x is not None]
        if len(v) >= 80:
            out[k] = round(sum(v) / len(v))
    return out or None


def stress(rec):
    f, fe, im = rec.get('freq') or {}, rec.get('fe') or {}, rec.get('imb') or {}
    s = []
    if im.get('shortMax') is not None and im['shortMax'] > THR['imb']:
        s.append('imb')
    if f.get('longestMin') is not None and f['longestMin'] > THR['freqMin']:
        s.append('freq')
    if fe.get('residMaxMW') is not None and fe['residMaxMW'] > THR['gapGW'] * 1000:
        s.append('gap')
    return s


def diagnose(day='2026-12-07'):
    """--diag: what ENTSO-E sends back for the Netherlands (A84) and for the French imbalance prices (A85) on one day,
    printed to the job's log only (no data written): why the Netherlands stay empty, and every price ENTSO-E gives for
    the quarter-hour 15:15 Paris of 7 Dec. 2026 (8,186 €/MWh seen elsewhere vs 4,711 in the site's file)."""
    import fetch_fr_imbalance_cost as F
    d = datetime.fromisoformat(day).date()
    a, b = bounds(d)
    p0, p1 = a.astimezone(timezone.utc).strftime('%Y%m%d%H%M'), b.astimezone(timezone.utc).strftime('%Y%m%d%H%M')
    for area in (NL_AREA,):
        for pt, bt in [('A16', 'A96'), ('A16', 'A97'), ('A16', None)] + [(x, None) for x in ('A47', 'A51', 'A60', 'A61', 'A67', 'A68')]:
            q = {'documentType': 'A84', 'processType': pt, 'controlArea_Domain': area, 'periodStart': p0, 'periodEnd': p1}
            if bt:
                q['businessType'] = bt
            try:
                x = F.fetch(q) or ''
            except Exception as e:   # noqa: BLE001
                print('NL A84', pt, bt, 'error', str(e)[:300])
                continue
            print('NL A84', pt, bt, 'len', len(x), 'TimeSeries', x.count('<TimeSeries>'), 'directions', sorted(set(re.findall(r'<flowDirection.direction>(\w+)<', x))),
                  'businessTypes', sorted(set(re.findall(r'<businessType>(\w+)<', x))), 'head', x[:160].replace('\n', ' ') if x.count('<TimeSeries>') == 0 else '')
    x = F.fetch({'documentType': 'A85', 'controlArea_Domain': F.FR, 'periodStart': p0, 'periodEnd': p1}) or ''
    print('FR A85 len', len(x), 'TimeSeries', len(re.findall(r'<TimeSeries>', x)))
    want = datetime(d.year, d.month, d.day, 15, 15, tzinfo=PARIS).astimezone(timezone.utc)
    for i, ts in enumerate(re.findall(r'<TimeSeries>(.*?)</TimeSeries>', x, re.S)):
        head = {k: (re.search(f'<{k}>(.*?)</{k}>', ts) or [None, None])[1] for k in ('mRID', 'businessType', 'price_Measure_Unit.name')}
        for per in re.findall(r'<Period>(.*?)</Period>', ts, re.S):
            st = datetime.strptime(re.search(r'<start>(.*?)</start>', per).group(1), '%Y-%m-%dT%H:%MZ').replace(tzinfo=timezone.utc)
            res = re.search(r'<resolution>(.*?)</resolution>', per).group(1)
            step = F.minutes(res)
            pos = int((want - st).total_seconds() // 60 // step) + 1
            for pt in re.findall(r'<Point>(.*?)</Point>', per, re.S):
                if int(re.search(r'<position>(\d+)</position>', pt).group(1)) == pos:
                    print('  A85 series', i, head, res, 'start', st.isoformat(), 'pos', pos, '→', re.sub(r'\s+', ' ', pt)[:400])
    print('helper diag:', F.DIAG[-12:])


def extract(out_dir, day='2026-12-07', t0='14:00', t1='16:30'):
    """--extract DIR: every balancing document ENTSO-E gives for France and Germany on one day, kept raw (one XML per
    request) plus one long CSV of the quarter-hours between t0 and t1 Paris; for the 7 Dec. 2026 film (the owner,
    12 Dec. 2026). Written to DIR (a workflow artifact), never to the repository's data."""
    import csv
    import fetch_fr_imbalance_cost as F
    os.makedirs(out_dir, exist_ok=True)
    d = datetime.fromisoformat(day).date()
    a, b = bounds(d)
    p0, p1 = a.astimezone(timezone.utc).strftime('%Y%m%d%H%M'), b.astimezone(timezone.utc).strftime('%Y%m%d%H%M')
    lo = datetime.combine(d, datetime.strptime(t0, '%H:%M').time(), tzinfo=PARIS)
    hi = datetime.combine(d, datetime.strptime(t1, '%H:%M').time(), tzinfo=PARIS)
    FR = F.FR
    DE_BLOCK = '10Y1001A1001A82H'
    NB = {'BE': '10YBE----------2', 'DE': DE_BLOCK, 'CH': '10YCH-SWISSGRIDZ', 'IT': '10YIT-GRTN-----B', 'ES': '10YES-REE------0', 'GB': '10YGB----------A'}
    procs = [('A16', 'A96'), ('A16', 'A97'), ('A16', 'A98'), ('A16', None), ('A67', None), ('A68', None), ('A60', None), ('A61', None), ('A51', None), ('A47', None)]
    asks = []
    for zone, areas in (('FR', [FR]), ('DE', DE_AREAS + [DE_BLOCK])):
        for area in areas:
            for doc in ('A83', 'A84'):
                for pt, bt in procs:
                    q = {'documentType': doc, 'processType': pt, 'controlArea_Domain': area}
                    if bt:
                        q['businessType'] = bt
                    asks.append((zone, q))
            for doc in ('A85', 'A86'):
                asks.append((zone, {'documentType': doc, 'controlArea_Domain': area}))
    for code, nb in NB.items():   # exchanged balancing energy (17.1.J), France with each neighbour
        for doc in ('A88',):
            asks.append(('FR', {'documentType': doc, 'acquiring_Domain': FR, 'connecting_Domain': nb}))
            asks.append(('FR', {'documentType': doc, 'acquiring_Domain': nb, 'connecting_Domain': FR}))
    rows, index = [], []
    tag = lambda q: '_'.join(str(v)[:16] for k, v in q.items() if k not in ('periodStart', 'periodEnd')).replace('-', '')
    for zone, q in asks:
        q = dict(q, periodStart=p0, periodEnd=p1)
        name = f"{zone}_{tag(q)}"
        try:
            x = F.fetch(q) or ''
            status = 'ok' if '<TimeSeries' in x else 'no data'
        except Exception as e:   # noqa: BLE001
            x, status = '', 'error: ' + str(e)[:200]
        if x:
            open(os.path.join(out_dir, name + '.xml'), 'w').write(x)
        n = 0
        for ts in re.findall(r'<TimeSeries>(.*?)</TimeSeries>', x, re.S):
            head = {k: (re.search(f'<{k}>([^<]*)</{k}>', ts) or [None, ''])[1] for k in
                    ('mRID', 'businessType', 'flowDirection.direction', 'quantity_Measure_Unit.name', 'price_Measure_Unit.name',
                     'currency_Unit.name', 'acquiring_Domain.mRID', 'connecting_Domain.mRID', 'type_MarketAgreement.type', 'mktPSRType.psrType', 'standard_MarketProduct.marketProductType', 'original_MarketProduct.marketProductType')}
            for per in re.findall(r'<Period>(.*?)</Period>', ts, re.S):
                st = re.search(r'<start>(.*?)</start>', per)
                if not st:
                    continue
                start = datetime.strptime(st.group(1).strip(), '%Y-%m-%dT%H:%MZ').replace(tzinfo=timezone.utc)
                step = _iso_step((re.search(r'<resolution>(.*?)</resolution>', per) or [None, ''])[1].strip())
                for pt in re.findall(r'<Point>(.*?)</Point>', per, re.S):
                    pos = int(re.search(r'<position>(\d+)</position>', pt).group(1))
                    t = (start + timedelta(seconds=step * (pos - 1))).astimezone(PARIS)
                    if not (lo <= t <= hi):
                        continue
                    cat = (re.search(r'<imbalance_Price.category>(\w+)<', pt) or [None, ''])[1]
                    for k, v in re.findall(r'<([\w.]+)>(-?[\d.]+)</\1>', pt):
                        if k == 'position':
                            continue
                        rows.append([zone, q.get('controlArea_Domain') or (q.get('acquiring_Domain', '') + '>' + q.get('connecting_Domain', '')),
                                     q['documentType'], q.get('processType', ''), q.get('businessType', ''), head['businessType'],
                                     head['flowDirection.direction'], head['standard_MarketProduct.marketProductType'], head['mRID'],
                                     t.strftime('%H:%M:%S'), step, k, v, cat, head['quantity_Measure_Unit.name'] or head['price_Measure_Unit.name']])
                        n += 1
        index.append([name, status, n])
        print(f'{name}: {status}, {n} values in the window')
    with open(os.path.join(out_dir, 'quarter_hours.csv'), 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['zone', 'area', 'document', 'processType_asked', 'businessType_asked', 'businessType', 'direction', 'product', 'series',
                    'time_paris', 'step_s', 'field', 'value', 'category', 'unit'])
        w.writerows(rows)
    with open(os.path.join(out_dir, 'requests.csv'), 'w', newline='') as f:
        csv.writer(f).writerows([['request', 'status', 'values_in_window']] + index)
    print(len(rows), 'values written;', sum(1 for i in index if i[1] == 'ok'), 'requests with data of', len(index))


def extract_intraday(out_dir, days=('2026-12-02', '2026-12-06', '2026-12-07')):
    """--extract-id DIR: day-ahead and intraday-auction prices (ENTSO-E A44: contract types A01 day-ahead, A07
    intraday, with and without the auction position 1/2/3) for FR, DE-LU and BE, and France's intraday scheduled
    exchanges (A09) on 7 Dec. 2026, every quarter-hour, kept raw plus one long CSV; for the 7 Dec. film (the owner,
    14 Dec. 2026). Written to DIR, never to the repository's data. Which parameters ENTSO-E answers is part of the
    result: each request and its answer are listed in requests.csv."""
    import csv
    import fetch_fr_imbalance_cost as F
    os.makedirs(out_dir, exist_ok=True)
    Z = {'FR': F.FR, 'DE_LU': '10Y1001A1001A82H', 'BE': '10YBE----------2'}
    NB = {'BE': '10YBE----------2', 'DE_LU': '10Y1001A1001A82H', 'CH': '10YCH-SWISSGRIDZ', 'IT_NORD': '10Y1001A1001A73I', 'ES': '10YES-REE------0', 'GB': '10YGB----------A'}
    asks = []
    for day in days:
        d = datetime.fromisoformat(day).date()
        p0, p1 = (x.astimezone(timezone.utc).strftime('%Y%m%d%H%M') for x in bounds(d))
        for z, eic in Z.items():
            base = {'documentType': 'A44', 'in_Domain': eic, 'out_Domain': eic, 'periodStart': p0, 'periodEnd': p1}
            for ct in ('A01', 'A07', None):
                q = dict(base)
                if ct:
                    q['contract_MarketAgreement.type'] = ct
                asks.append((day, z, q))
            for pos in ('1', '2', '3'):
                asks.append((day, z, dict(base, **{'contract_MarketAgreement.type': 'A07', 'classificationSequence_AttributeInstanceComponent.position': pos})))
        if day == days[-1]:
            for code, nb in NB.items():
                for a, b in ((F.FR, nb), (nb, F.FR)):
                    for ct in ('A07', 'A01', 'A05'):
                        asks.append((day, 'FR_x_' + code, {'documentType': 'A09', 'in_Domain': b, 'out_Domain': a,
                                                           'contract_MarketAgreement.type': ct, 'periodStart': p0, 'periodEnd': p1}))
    short = {'contract_MarketAgreement.type': 'ct', 'classificationSequence_AttributeInstanceComponent.position': 'pos'}
    rows, index = [], []
    for day, z, q in asks:
        name = f"{day}_{z}_" + '_'.join(f"{short.get(k, k[:3])}{v}" for k, v in q.items() if k not in ('periodStart', 'periodEnd', 'in_Domain', 'out_Domain', 'documentType')) + '_' + q['documentType'] + ('_' + q['in_Domain'][:8] + '-' + q['out_Domain'][:8] if q['documentType'] == 'A09' else '')
        name = name.replace('-', '')
        try:
            x = F.fetch(q) or ''
            status = 'ok' if '<TimeSeries' in x else 'no data'
        except Exception as e:   # noqa: BLE001
            x, status = '', 'error: ' + str(e)[:200]
        if x:
            open(os.path.join(out_dir, name + '.xml'), 'w').write(x)
        n = 0
        for ts in re.findall(r'<TimeSeries>(.*?)</TimeSeries>', x, re.S):
            head = {k: (re.search(f'<{k}>([^<]*)</{k}>', ts) or [None, ''])[1] for k in
                    ('mRID', 'auction.type', 'businessType', 'contract_MarketAgreement.type', 'classificationSequence_AttributeInstanceComponent.position',
                     'in_Domain.mRID', 'out_Domain.mRID', 'currency_Unit.name', 'price_Measure_Unit.name', 'quantity_Measure_Unit.name')}
            for per in re.findall(r'<Period>(.*?)</Period>', ts, re.S):
                st = re.search(r'<start>(.*?)</start>', per)
                if not st:
                    continue
                start = datetime.strptime(st.group(1).strip(), '%Y-%m-%dT%H:%MZ').replace(tzinfo=timezone.utc)
                step = _iso_step((re.search(r'<resolution>(.*?)</resolution>', per) or [None, ''])[1].strip())
                for pt in re.findall(r'<Point>(.*?)</Point>', per, re.S):
                    pos = int(re.search(r'<position>(\d+)</position>', pt).group(1))
                    t = (start + timedelta(seconds=step * (pos - 1))).astimezone(PARIS)
                    for k, v in re.findall(r'<([\w.]+)>(-?[\d.]+)</\1>', pt):
                        if k != 'position':
                            rows.append([day, z, q['documentType'], q.get('contract_MarketAgreement.type', ''),
                                         q.get('classificationSequence_AttributeInstanceComponent.position', ''),
                                         head['contract_MarketAgreement.type'], head['classificationSequence_AttributeInstanceComponent.position'],
                                         head['auction.type'], head['in_Domain.mRID'], head['out_Domain.mRID'], head['mRID'],
                                         t.strftime('%Y-%m-%d %H:%M'), step, k, v])
                            n += 1
        index.append([name, status, n])
        print(f'{name}: {status}, {n} values')
    with open(os.path.join(out_dir, 'prices_and_schedules.csv'), 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['day', 'zone', 'document', 'contract_asked', 'position_asked', 'contract', 'position', 'auction_type',
                    'in_domain', 'out_domain', 'series', 'time_paris', 'step_s', 'field', 'value'])
        w.writerows(rows)
    with open(os.path.join(out_dir, 'requests.csv'), 'w', newline='') as f:
        csv.writer(f).writerows([['request', 'status', 'values']] + index)
    print(len(rows), 'values written;', sum(1 for i in index if i[1] == 'ok'), 'requests with data of', len(index))


def main():
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    if '--extract-id' in sys.argv:
        return extract_intraday(sys.argv[sys.argv.index('--extract-id') + 1])
    if '--extract' in sys.argv:
        return extract(sys.argv[sys.argv.index('--extract') + 1])
    if '--diag' in sys.argv:
        return diagnose()
    old = _load('grid_stress.json') or {'days': {}}
    days = old.get('days') or {}
    n = int(sys.argv[sys.argv.index('--days') + 1]) if '--days' in sys.argv else (4 if days else 60)
    today = datetime.now(PARIS).date()
    ent = {key: entsoe_up(key, today - timedelta(days=n), today - timedelta(days=1)) for key in QUERIES}
    for k in range(n, 0, -1):
        d = today - timedelta(days=k)
        rec = dict(days.get(d.isoformat()) or {})
        for key, fn in (('freq', frequency), ('be', elia), ('fe', forecast_error), ('imb', fr_imbalance), ('fossil', fossil)):
            if key in ('freq', 'be') and rec.get(key) and k > 4 and (key != 'be' or 'afrr' in rec[key]):   # a day read whole is not read again (the last 4 are)
                continue
            v = fn(d)
            if v is not None:
                rec[key] = v
        for key in ('de', 'nl'):
            if ent[key].get(d.isoformat()):
                rec[key] = ent[key][d.isoformat()]
        rec['stress'] = stress(rec)
        days[d.isoformat()] = rec
        print(d, json.dumps(rec)[:300])
    if not any(v.get('freq') or v.get('be') for v in days.values()):
        sys.exit('no frequency and no Elia price read: ' + '; '.join(DIAG[-5:]))
    json.dump({'updated': datetime.now(timezone.utc).isoformat(timespec='seconds'),
               'source': 'Energy-Charts / Fraunhofer ISE (frequency, CC BY 4.0; TSO forecasts), Elia open data (ods165), ENTSO-E (A84, A85), RTE éCO2mix',
               'thresholds': THR, 'cap': CAP, 'diag': DIAG[-10:], 'days': dict(sorted(days.items())[-400:])},
              open(OUT, 'w'), separators=(',', ':'))


if __name__ == '__main__':
    main()
