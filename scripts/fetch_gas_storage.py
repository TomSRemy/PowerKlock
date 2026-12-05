#!/usr/bin/env python3
"""EU gas storage from GIE AGSI+ (agsi.gie.eu): the EU and the six largest storage countries.

AGSI+ publishes, per gas day (06:00 to 06:00 CET) and country: gas in storage (TWh), working gas volume (TWh),
filling level (%), injection and withdrawal (GWh/d). Free, needs a free key (AGSI_API_KEY, header x-key).
The data is published the evening after the gas day (18:00 and 19:30 CET), revised the following days.

Writes
  data/history/gas_storage.json  every day since 2011 (the projection replays these winters):
      {"updated", "source", "areas": {"EU": {"name", "rows": [["YYYY-MM-DD", full %, TWh in storage,
       working gas volume TWh, net withdrawal GWh/d], …]}, …}}
  data/gas_storage.json          what the page draws (Carbon & Fuels › Gas), see build_view().
The first run fetches everything since 2011; later runs fetch the last REFETCH_DAYS days (revisions) and merge.
"""
import json
import os
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_HIST = os.path.join(ROOT, 'data', 'history', 'gas_storage.json')
OUT = os.path.join(ROOT, 'data', 'gas_storage.json')
API = 'https://agsi.gie.eu/api'
START = '2011-01-01'
REFETCH_DAYS = 45
AREAS = {'EU': 'European Union', 'DE': 'Germany', 'FR': 'France', 'IT': 'Italy',
         'NL': 'Netherlands', 'AT': 'Austria', 'ES': 'Spain'}
BAND_YEARS = 5           # min-max and mean: the five gas years before the current one
SHOWN_YEARS = BAND_YEARS + 1
EU_TARGET = 90           # % (Regulation (EU) 2022/1032 as amended in 2025: 90 % at any time between 1 Oct. and 1 Dec.)


def _num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def _get(url, key):
    req = urllib.request.Request(url, headers={'x-key': key, 'User-Agent': 'PowerKlock gas storage job'})
    for k in range(5):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            if k == 4:
                raise
            print(f'  {e}, retrying')
            time.sleep(5 * (k + 1))


def _row(d):
    day, full = d.get('gasDayStart'), _num(d.get('full'))
    if not day or full is None:
        return None
    wd = _num(d.get('netWithdrawal'))
    if wd is None:
        inj, wit = _num(d.get('injection')), _num(d.get('withdrawal'))
        wd = None if inj is None or wit is None else wit - inj
    return [day, round(full, 2), _num(d.get('gasInStorage')), _num(d.get('workingGasVolume')), None if wd is None else round(wd, 1)]


def fetch_range(code, start, till, key):
    """Rows of one area between two days (at most a year: two pages). AGSI+ sometimes answers a page with no data or
    with a wrong page count, without an error (first run, 5 Dec. 2026: Germany got its last 300 days only, Italy,
    Austria and Spain lost 300 days in the middle): the range is asked again until every day of it has come."""
    params = {'type': 'EU'} if code == 'EU' else {'country': code}
    want = (min(date.fromisoformat(till), date.today()) - date.fromisoformat(start)).days + 1
    best = {}
    for attempt in range(4):
        got, page, last = {}, 1, 1
        while page <= last:
            q = dict(params, **{'from': start, 'till': till, 'size': 300, 'page': page})
            j = _get(API + '?' + urllib.parse.urlencode(q), key)
            last = max(last, int(j.get('last_page') or 1))
            for d in j.get('data') or []:
                r = _row(d)
                if r:
                    got[r[0]] = r
            page += 1
            time.sleep(0.6)
        best.update(got)   # the days of every attempt add up
        # the gas day of today and yesterday may not be published yet
        if len(best) >= want - 2:
            break
        print(f'  {code} {start} → {till}: {len(best)} days of {want}, asking again')
        time.sleep(10 * (attempt + 1))
    return best


def fetch_area(code, start, till, key):
    """Rows [date, full, gis, wgv, netWithdrawal] for one area, oldest first, fetched a year at a time."""
    rows, d0, end = {}, date.fromisoformat(start), date.fromisoformat(till)
    while d0 <= end:
        d1 = min(end, date(d0.year, 12, 31))
        rows.update(fetch_range(code, d0.isoformat(), d1.isoformat(), key))
        d0 = d1 + timedelta(days=1)
    return [rows[k] for k in sorted(rows)]


def first_gap(rows, since):
    """First day of a hole of a week or more since `since` (None when there is none): where the next run starts again.
    A day or two missing here and there is AGSI+'s own gap, not asked again every run."""
    have = {r[0] for r in rows}
    d, last, run = date.fromisoformat(since), date.fromisoformat(rows[-1][0]) if rows else date.fromisoformat(since), 0
    while d <= last:
        run = 0 if d.isoformat() in have else run + 1
        if run >= 7:
            return d - timedelta(days=6)
        d += timedelta(days=1)
    return None


# ── gas years: 1 April to 31 March, 365 slots (29 February is left out, so a slot is always the same calendar day)
def gas_year(day):
    return day.year if day.month >= 4 else day.year - 1


def slot(day):
    """Index 0..364 of a day in its gas year, None for 29 February."""
    if day.month == 2 and day.day == 29:
        return None
    ref = date(2001 if day.month >= 4 else 2002, day.month, day.day)
    return (ref - date(2001, 4, 1)).days


def by_gas_year(rows, col):
    out = {}
    for r in rows:
        d = date.fromisoformat(r[0])
        i = slot(d)
        if i is None or r[col] is None:
            continue
        out.setdefault(gas_year(d), [None] * 365)[i] = r[col]
    return out


def rolling7(a):
    """7-day trailing mean (at least 4 values in the window)."""
    out = []
    for i in range(len(a)):
        w = [x for x in a[max(0, i - 6):i + 1] if x is not None]
        out.append(round(sum(w) / len(w)) if len(w) >= 4 else None)
    return out


def projection(rows, today_row):
    """Each past winter's day-by-day change in TWh, replayed from today's stock until 31 March, as % of today's
    working gas volume (floored at 0). Returns (start slot, {gas year: path}) for the winters with complete data."""
    d0 = date.fromisoformat(today_row[0])
    cur, i0 = gas_year(d0), slot(d0)
    if i0 is None:
        i0 = slot(d0 - timedelta(days=1))
    gis = by_gas_year(rows, 2)
    wgv, full0 = today_row[3], today_row[1]
    paths = {}
    if not wgv:
        return i0, paths
    for g, a in gis.items():
        if g >= cur or a[i0] is None or sum(x is None for x in a[i0:]) > 5:
            continue
        p, last = [], a[i0]
        for i in range(i0, 365):
            v = a[i] if a[i] is not None else last
            last = v
            p.append(round(max(0.0, full0 + (v - a[i0]) / wgv * 100), 2))
        paths[g] = p
    return i0, paths


def _q(v, q):
    v = sorted(v)
    k = (len(v) - 1) * q
    lo = int(k)
    hi = min(lo + 1, len(v) - 1)
    return v[lo] + (v[hi] - v[lo]) * (k - lo)


def build_area(rows, scenario=True):
    if not rows:
        return None
    today = rows[-1]
    d0 = date.fromisoformat(today[0])
    cur = gas_year(d0)
    full = by_gas_year(rows, 1)
    years = [g for g in range(cur - BAND_YEARS, cur + 1) if g in full]
    band = [g for g in range(cur - BAND_YEARS, cur) if g in full]
    i0, paths = projection(rows, today) if scenario else (slot(d0) or slot(d0 - timedelta(days=1)), {})
    stats = {'min': [], 'max': [], 'mean': []}
    for i in range(365):
        v = [full[g][i] for g in band if full[g][i] is not None]
        stats['min'].append(min(v) if v else None)
        stats['max'].append(max(v) if v else None)
        stats['mean'].append(round(statistics.fmean(v), 2) if v else None)
    proj = None
    if paths:
        cols = list(zip(*paths.values()))
        ends = sorted(((g, p[-1]) for g, p in paths.items()), key=lambda x: x[1])
        proj = {'from': i0, 'winters': sorted(paths),
                'median': [round(_q(c, .5), 2) for c in cols], 'min': [min(c) for c in cols], 'max': [max(c) for c in cols],
                'tightest': {'year': ends[0][0], 'end': ends[0][1]}, 'loosest': {'year': ends[-1][0], 'end': ends[-1][1]}}
    ly = full.get(cur - 1, [None] * 365)[slot(d0) or i0]
    return {
        'date': today[0], 'full': today[1], 'twh': today[2], 'wgv': today[3],
        'lastYear': ly, 'mean5': stats['mean'][i0], 'gasYear': cur, 'slot': i0,
        'bandYears': band, 'years': {str(g): full[g] for g in years}, 'band': stats, 'projection': proj,
    }


def build_view(hist):
    areas = {}
    for code, a in hist['areas'].items():
        v = build_area(a['rows'], scenario=code == 'EU')   # the scenario to 31 March for the EU alone (owner, 5 Dec. 2026)
        if v:
            v['name'] = a['name']
            areas[code] = v
    eu = hist['areas'].get('EU')
    if eu and 'EU' in areas:
        wd = by_gas_year(eu['rows'], 4)
        v = areas['EU']
        cur = v['gasYear']
        w7 = {g: rolling7(a) for g, a in wd.items() if cur - BAND_YEARS <= g <= cur}
        band = [g for g in v['bandYears'] if g in w7]
        s = {'min': [], 'max': [], 'mean': []}
        for i in range(365):
            x = [w7[g][i] for g in band if w7[g][i] is not None]
            s['min'].append(min(x) if x else None)
            s['max'].append(max(x) if x else None)
            s['mean'].append(round(statistics.fmean(x)) if x else None)
        cw = w7.get(cur, [])
        v['withdrawal'] = {'unit': 'GWh/d', 'years': {str(g): a for g, a in w7.items()}, 'band': s,
                           'last7': next((x for x in reversed(cw[:v['slot'] + 1]) if x is not None), None),
                           'mean5': s['mean'][v['slot']]}
    return {'updated': hist['updated'], 'source': 'GIE AGSI+ (agsi.gie.eu)', 'target': EU_TARGET, 'areas': areas}


def main():
    key = os.environ.get('AGSI_API_KEY', '').strip()
    if not key:
        sys.exit('AGSI_API_KEY is not set')
    hist = {'areas': {}}
    if os.path.exists(OUT_HIST):
        with open(OUT_HIST) as f:
            hist = json.load(f)
    till = date.today().isoformat()
    for code, name in AREAS.items():
        area = hist['areas'].get(code, {})
        old = area.get('rows', [])
        # 'from': the first day AGSI+ has for the area, known once a run asked from START and got every year;
        # from the first missing day if the history has a hole, else the last REFETCH_DAYS days (revisions)
        since = area.get('from', START)
        gap = first_gap(old, since) if old else date.fromisoformat(START)
        recent = date.fromisoformat(old[-1][0]) - timedelta(days=REFETCH_DAYS) if old else gap
        start = min(gap, recent).isoformat() if gap else recent.isoformat()
        new = fetch_area(code, start, till, key)
        merged = {r[0]: r for r in old}
        merged.update({r[0]: r for r in new})
        rows = [merged[k] for k in sorted(merged)]
        hist['areas'][code] = {'name': name, 'rows': rows}
        if start == START and new:
            hist['areas'][code]['from'] = new[0][0]
        elif 'from' in area:
            hist['areas'][code]['from'] = area['from']
        print(f'{code}: {len(new)} rows fetched from {start}, {len(rows)} in all, last {rows[-1][0] if rows else "-"}')
    if not hist['areas'].get('EU', {}).get('rows'):
        sys.exit('AGSI+ returned no EU data')
    hist['updated'] = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    hist['source'] = 'GIE AGSI+ (agsi.gie.eu)'
    os.makedirs(os.path.dirname(OUT_HIST), exist_ok=True)
    with open(OUT_HIST, 'w') as f:
        json.dump(hist, f, separators=(',', ':'))
    with open(OUT, 'w') as f:
        json.dump(build_view(hist), f, separators=(',', ':'))
    print('written', OUT, os.path.getsize(OUT) // 1024, 'KB')


if __name__ == '__main__':
    main()
