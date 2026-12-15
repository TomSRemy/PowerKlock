#!/usr/bin/env python3
"""Norwegian pipeline gas into Europe: daily physical flows from the ENTSOG Transparency Platform API.

Source: ENTSOG Transparency Platform (transparency.entsog.eu/api/v1/operationaldata), free, no key. Its terms of use
(TRA0285-16, art. 4) allow downloading, storing and using the data with the source credited as
« ENTSOG TP [section] [DD-MM-YYYY] https://transparency.entsog.eu/ »; art. 4.7 forbids extraction that slows the site,
so the job sends one small request per point (9 a day, two seconds apart) and backfills only once.

Points: every landing point of Gassco's pipelines, indicator « Physical Flow », gas day (06:00 to 06:00 CET), kWh/d,
read on the receiving operator's side (Gassco publishes nothing on ENTSOG):
  DE  Dornum (Europipe I and II): OGE and GUD each report the whole point's flow (their allocations add up to it),
      so ONE of them is counted
  DE  Emden EPT1 (Norpipe): OGE + (GUD or Thyssengas: they share one meter and both report its flow) + GTS (NL side)
  BE  Zeebrugge ZPT (Zeepipe), FR Dunkerque (Franpipe), DK North Sea Entry (Baltic Pipe's tie-in from Europipe II)
The UK landing points (Easington, St. Fergus) are left out: National Gas reports there the whole terminal, British
fields included (about 35 bcm in 2026 against 18 bcm delivered to Britain by Gassco), so only the EU is counted.
Check (15 Dec. 2026): 1 Jan. to 30 Nov. 2026 these points add up to 81 bcm at 11.06 kWh/m³, Gassco's key figures give
84 bcm delivered to Germany, Belgium, France and others in 2026 to date.
A day's total exists only when every group has its value (a missing point would read as a fall in supply).

Gassco's urgent market messages (umm.gassco.no, outages) are not read: the site sits behind a click-through
disclaimer and offers no feed (15 Dec. 2026), so "outages" stays null until the owner decides.

Writes data/history/norway_gas.json (Norway → EU):
  {"updated", "source", "credit", "unit": "GWh/d", "kwh_per_m3", "groups": [{"key", "label", "country"}],
   "rows": [["YYYY-MM-DD", total GWh/d, {group: GWh/d}], …], "latest": {…} | null, "outages": null, "outages_note"}
The first run fetches every day since START; later runs fetch the last REFETCH_DAYS days (provisional values are
revised) and merge.
"""
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'history', 'norway_gas.json')
API = 'https://transparency.entsog.eu/api/v1/operationaldata'
START = '2024-10-01'
REFETCH_DAYS = 12
# a standard cubic metre of Norwegian gas: Gassco delivered 1,271 TWh in 114.9 bcm in 2025 (key figures) = 11.06 kWh
KWH_PER_M3 = 11.06

# (group key, label, country, ENTSOG point keys: the first one with a value counts)
GROUPS = [
    ('dornum', 'Dornum (Europipe I, II)', 'DE', ['ITP-00126', 'ITP-00188']),
    ('emden_oge', 'Emden EPT1 · OGE', 'DE', ['ITP-00080']),
    ('emden_gud', 'Emden EPT1 · GUD / Thyssengas', 'DE', ['ITP-00081', 'ITP-00105']),
    ('emden_gts', 'Emden EPT1 · GTS', 'NL', ['ITP-00160']),
    ('zeebrugge', 'Zeebrugge ZPT (Zeepipe)', 'BE', ['ITP-00106']),
    ('dunkerque', 'Dunkerque (Franpipe)', 'FR', ['ITP-00045']),
    ('north_sea_entry', 'North Sea Entry (Baltic Pipe)', 'DK', ['ITP-00630']),
]
UNIT = {'kWh/d': 1e-6, 'MWh/d': 1e-3, 'GWh/d': 1.0}   # → GWh/d


def parse(doc):
    """ENTSOG operationaldata answer → {point key: {gas day: GWh/d}}, entry side, Physical Flow only"""
    out = {}
    for r in (doc or {}).get('operationaldata') or []:
        if r.get('indicator') != 'Physical Flow' or r.get('directionKey') != 'entry' or r.get('periodType', 'day') != 'day':
            continue
        f = UNIT.get(r.get('unit'))
        try:
            v = float(r.get('value'))
        except (TypeError, ValueError):
            continue
        if f is None or not r.get('periodFrom'):
            continue
        out.setdefault(r['pointKey'], {})[r['periodFrom'][:10]] = round(v * f, 3)
    return out


def combine(by_point):
    """{point: {day: GWh}} → rows [[day, total, {group: GWh}]] for the days on which every group has a value"""
    days = sorted({d for s in by_point.values() for d in s})
    rows = []
    for d in days:
        parts = {}
        for key, _, _, pts in GROUPS:
            v = next((by_point[p][d] for p in pts if d in by_point.get(p, {})), None)
            if v is None:
                break
            parts[key] = round(v, 1)
        else:
            rows.append([d, round(sum(parts.values()), 1), parts])
    return rows


def summary(rows):
    """latest complete day, its 7-day mean and the same 7 days a year earlier (364 days: same weekdays)"""
    if not rows:
        return None
    by = {r[0]: r[1] for r in rows}
    d0 = date.fromisoformat(rows[-1][0])
    week = [by.get((d0 - timedelta(days=k)).isoformat()) for k in range(7)]
    ly = [by.get((d0 - timedelta(days=364 + k)).isoformat()) for k in range(7)]
    m = lambda xs: round(sum(xs) / len(xs), 1) if xs and all(x is not None for x in xs) else None  # noqa: E731
    mcm = lambda g: round(g / KWH_PER_M3, 1) if g is not None else None  # noqa: E731   GWh → million m³
    a7, l7 = m(week), m(ly)
    countries = {}
    for k, _, c, _ in GROUPS:
        countries[c] = round(countries.get(c, 0) + rows[-1][2][k], 1)
    return {'date': rows[-1][0], 'gwh': rows[-1][1], 'mcm': mcm(rows[-1][1]), 'avg7_gwh': a7, 'avg7_mcm': mcm(a7),
            'ly_avg7_gwh': l7, 'ly_avg7_mcm': mcm(l7),
            'vs_ly_pct': round((a7 / l7 - 1) * 100, 1) if a7 and l7 else None, 'by_country_gwh': countries}


def _get(params):
    url = API + '?' + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={'User-Agent': 'PowerKlock Norway gas job'})
    for k in range(6):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                doc = json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:        # ENTSOG answers « No result found » with a 404
                return {}
            doc = {'message': f'HTTP {e.code}'}
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            doc = {'message': str(e)}
        msg = doc.get('message') or ''
        if 'operationaldata' in doc or msg == 'No result found':
            return doc
        print(f'  {params["pointKey"]}: {msg}, retrying')
        time.sleep(20 * (k + 1))     # « Too many exports are running. Retry later. »
    raise RuntimeError(f'ENTSOG did not answer for {params["pointKey"]}')


def main():
    try:
        old = json.load(open(OUT))
    except (OSError, ValueError):
        old = {}
    today = datetime.now(timezone.utc).date()
    start = START if not old.get('rows') else (today - timedelta(days=REFETCH_DAYS)).isoformat()
    by_point = {}
    for _, _, _, pts in GROUPS:
        for p in pts:
            doc = _get({'pointKey': p, 'indicator': 'Physical Flow', 'periodType': 'day', 'from': start,
                        'to': today.isoformat(), 'timezone': 'CET', 'limit': -1})
            for k, s in parse(doc).items():
                by_point.setdefault(k, {}).update(s)
            time.sleep(2)
    new = combine(by_point)
    rows = {r[0]: r for r in old.get('rows') or [] if r[0] < start}
    rows.update({r[0]: r for r in new})
    rows = [rows[d] for d in sorted(rows)]
    out = {
        'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'source': 'ENTSOG Transparency Platform, operational data (Physical Flow), receiving operators of the Norwegian landing points in the EU',
        'credit': f'ENTSOG TP Operational data {today.strftime("%d-%m-%Y")} https://transparency.entsog.eu/',
        'unit': 'GWh/d', 'kwh_per_m3': round(KWH_PER_M3, 3),
        'groups': [{'key': k, 'label': lab, 'country': c, 'points': pts} for k, lab, c, pts in GROUPS],
        'rows': rows, 'latest': summary(rows),
        'outages': None,
        'outages_note': 'Gassco UMM (umm.gassco.no) not read: click-through disclaimer, no feed',
    }
    if not rows:
        raise SystemExit('no complete day: nothing written')
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print(json.dumps(out['latest'], ensure_ascii=False))


if __name__ == '__main__':
    main()
