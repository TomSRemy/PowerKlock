#!/usr/bin/env python3
"""PowerKlock's hourly copy of the Open-Meteo answers the site's pages ask for (data/weather/).

The pages used to call Open-Meteo from each reader's browser; on 5 Dec. 2026 about a hundred views got HTTP 429
(too many requests) and showed empty weather cards. The browser now reads these files first and calls Open-Meteo
itself only when a file is missing or more than 3 hours old (js/meteo.js, js/market-analysis.js).

The places are read from the site's own code, so the two cannot drift apart:
  WX_CITIES in js/meteo.js       → forecast_<CC>.json, archive_<CC>.json (weather and degree-day pages, widgets)
  WX_POINTS in js/market-analysis.js → zones.json (market analysis, one reference point per zone)

Files (compact JSON, overwritten each run: nothing accumulates):
  forecast_<CC>.json  hourly temperature, 100 m wind, radiation, precipitation and the daily summary, 7 days back
                      and 14 ahead (the call the weather page makes), plus the daily mean temperature 92 days back
                      (the degree-day page). One array per city, in WX_CITIES order; the time axis is stored once.
  zones.json          hourly temperature and 100 m wind, 31 days back and 2 ahead, per zone point.
  archive_<CC>.json   ERA5 daily mean temperature per city since 2016 (the 2016–2025 normals), up to today − 6;
                      only the missing days are asked for, so once a day at most.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'weather')
FC = 'https://api.open-meteo.com/v1/forecast'
ARC = 'https://archive-api.open-meteo.com/v1/archive'
HOURLY = ['temperature_2m', 'wind_speed_100m', 'shortwave_radiation', 'precipitation']
DAILY = ['temperature_2m_max', 'temperature_2m_min', 'temperature_2m_mean', 'precipitation_sum', 'shortwave_radiation_sum']
ARCHIVE_START = '2016-01-01'
DEADLINE = time.monotonic() + 12 * 60


def js_cities():
    src = open(os.path.join(ROOT, 'js', 'meteo.js'), encoding='utf-8').read()
    block = re.search(r'const WX_CITIES = \{(.*?)\n\};', src, re.S).group(1)
    out = {}
    for cc, body in re.findall(r'(\w\w): \[(.*?\])\]', block, re.S):
        out[cc] = [(n, float(a), float(b)) for n, a, b, _w in re.findall(r"\['([^']+)', (-?[\d.]+), (-?[\d.]+), ([\d.]+)\]", body)]
    if not out or not all(out.values()):
        raise SystemExit('WX_CITIES not found in js/meteo.js')
    return out


def js_points():
    src = open(os.path.join(ROOT, 'js', 'market-analysis.js'), encoding='utf-8').read()
    block = re.search(r'const WX_POINTS = \{(.*?)\};', src, re.S).group(1)
    pts = {z: (float(a), float(b)) for z, a, b in re.findall(r'(\w+): \[(-?[\d.]+), (-?[\d.]+)\]', block)}
    if not pts:
        raise SystemExit('WX_POINTS not found in js/market-analysis.js')
    return pts


# Open-Meteo stamps radiation and precipitation at the END of the hour they cover (« Preceding hour mean / sum »,
# open-meteo.com/en/docs); temperature and wind are instantaneous. The files key an hour by its start: the value
# stamped T + 1 h moves to T, the last hour has none (same rule as scripts/fcst_backtest.py, tests/test_sources.py).
PRECEDING = ('shortwave_radiation', 'precipitation')


def hour_start(res):
    for r in res:
        h = r.get('hourly') if isinstance(r, dict) else None
        for k, v in (h or {}).items():
            if k.startswith(PRECEDING) and isinstance(v, list) and v:
                h[k] = v[1:] + [None]
    return res


def get(url, params, tries=3):
    q = url + '?' + urllib.parse.urlencode(params, safe=',')
    for k in range(tries):
        if time.monotonic() > DEADLINE:
            raise RuntimeError('time budget exhausted')
        try:
            with urllib.request.urlopen(urllib.request.Request(q, headers={'User-Agent': 'PowerKlock/1.0'}), timeout=60) as r:
                data = json.load(r)
            time.sleep(1)
            return hour_start(data if isinstance(data, list) else [data])
        except urllib.error.HTTPError as e:
            body = ''
            try:
                body = e.read().decode('utf-8', 'replace')[:200]
            except OSError:
                pass
            if e.code == 429 and 'Daily' in body:   # the daily quota: waiting will not help, keep the last files
                raise RuntimeError('Open-Meteo daily limit reached: ' + body)
            wait = 61 if e.code == 429 else 5 * (k + 1)
            print(f'   HTTP {e.code} {body[:80]}, waiting {wait}s')
            time.sleep(wait)
        except Exception as e:  # noqa: BLE001 (network errors of any kind: retry)
            print('   retry', k + 1, str(e)[:120])
            time.sleep(5 * (k + 1))
    raise RuntimeError('Open-Meteo unreachable: ' + url)


def compact(v):
    """Integral floats written as integers (0.0 → 0): about a quarter smaller on hourly precipitation and radiation."""
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return v


def series(res, block, var):
    return [[compact(x) for x in r[block][var]] for r in res]


def write(name, doc):
    path = os.path.join(OUT, name)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(doc, f, separators=(',', ':'), ensure_ascii=False)
    os.replace(tmp, path)
    print(f'   {name}: {os.path.getsize(path) // 1024} KB')


def coords(pts):
    return {'latitude': ','.join(str(p[1]) for p in pts), 'longitude': ','.join(str(p[2]) for p in pts)}


def check(res, n, block, var):
    if len(res) != n or not all(r.get(block) and r[block].get('time') and len(r[block].get(var) or []) == len(r[block]['time']) for r in res):
        raise RuntimeError(f'Open-Meteo answered without {block}.{var}')


def forecast(cc, cities, now):
    base = dict(coords(cities), timezone='Europe/Paris', wind_speed_unit='ms', forecast_days=14)
    # the call of the weather page (js/meteo.js _wxForecast(cc, 7))
    a = get(FC, dict(base, hourly=','.join(HOURLY), daily=','.join(DAILY), past_days=7))
    for v in HOURLY:
        check(a, len(cities), 'hourly', v)
    for v in DAILY:
        check(a, len(cities), 'daily', v)
    # the degree-day page asks 92 days back but only reads the daily mean: one variable, not nine
    b = get(FC, dict(base, daily='temperature_2m_mean', past_days=92))
    check(b, len(cities), 'daily', 'temperature_2m_mean')
    doc = {'updated': now, 'source': 'Open-Meteo forecast API (best match), fetched by PowerKlock',
           'cities': [c[0] for c in cities],
           'hourly': {'time': a[0]['hourly']['time'], **{v: series(a, 'hourly', v) for v in HOURLY}},
           'daily': {'time': a[0]['daily']['time'], **{v: series(a, 'daily', v) for v in DAILY}},
           'daily92': {'time': b[0]['daily']['time'], 'temperature_2m_mean': series(b, 'daily', 'temperature_2m_mean')}}
    write(f'forecast_{cc}.json', doc)


def zones(points, now):
    names = list(points)
    pts = [(z, points[z][0], points[z][1]) for z in names]
    res = get(FC, dict(coords(pts), hourly='temperature_2m,wind_speed_100m', wind_speed_unit='ms', timezone='Europe/Paris',
                       past_days=31, forecast_days=2))
    for v in ('temperature_2m', 'wind_speed_100m'):
        check(res, len(pts), 'hourly', v)
    t, w = series(res, 'hourly', 'temperature_2m'), series(res, 'hourly', 'wind_speed_100m')
    write('zones.json', {'updated': now, 'source': 'Open-Meteo forecast API (best match), fetched by PowerKlock',
                         'time': res[0]['hourly']['time'], 'points': {z: {'temp': t[i], 'wind': w[i]} for i, z in enumerate(names)}})


def archive(cc, cities, now, today):
    """Daily ERA5 mean temperature since 2016 up to today − 6 (the end the page asks for); only the missing days
    (and the last week again, in case ERA5 revised it) are asked for."""
    end = (today - timedelta(days=6)).isoformat()
    path = os.path.join(OUT, f'archive_{cc}.json')
    old = None
    try:
        old = json.load(open(path, encoding='utf-8'))
        if old.get('cities') != [c[0] for c in cities] or old.get('start') != ARCHIVE_START:
            old = None
    except (OSError, ValueError):
        pass
    if old and old.get('end', '') >= end:
        return
    start = ARCHIVE_START if not old else (date.fromisoformat(old['end']) - timedelta(days=7)).isoformat()
    res = get(ARC, dict(coords(cities), daily='temperature_2m_mean', timezone='Europe/Paris', start_date=start, end_date=end))
    check(res, len(cities), 'daily', 'temperature_2m_mean')
    new = series(res, 'daily', 'temperature_2m_mean')
    if old:
        keep = (date.fromisoformat(start) - date.fromisoformat(ARCHIVE_START)).days
        vals = [o[:keep] + n for o, n in zip(old['temperature_2m_mean'], new)]
    else:
        vals = new
    n = (date.fromisoformat(end) - date.fromisoformat(ARCHIVE_START)).days + 1
    if any(len(v) != n for v in vals):
        raise RuntimeError(f'archive {cc}: {len(vals[0])} days instead of {n}')
    write(f'archive_{cc}.json', {'updated': now, 'source': 'Open-Meteo historical archive (ERA5), fetched by PowerKlock',
                                 'cities': [c[0] for c in cities], 'start': ARCHIVE_START, 'end': end, 'temperature_2m_mean': vals})


def main():
    os.makedirs(OUT, exist_ok=True)
    now = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    today = datetime.now(ZoneInfo('Europe/Paris')).date()
    cities, ok, failed = js_cities(), 0, []
    steps = [(f'forecast {cc}', lambda cc=cc: forecast(cc, cities[cc], now)) for cc in cities]
    steps.append(('zones', lambda: zones(js_points(), now)))
    steps += [(f'archive {cc}', lambda cc=cc: archive(cc, cities[cc], now, today)) for cc in cities]
    for name, step in steps:
        print('▸', name)
        try:
            step()
            ok += 1
        except RuntimeError as e:
            print('  ✗', e)
            failed.append(name)
            if 'daily limit' in str(e):
                break
    print(f'{ok} done, {len(failed)} failed' + (': ' + ', '.join(failed) if failed else ''))
    # a partial run keeps the files it could not refresh (the pages then call Open-Meteo themselves once they are
    # more than 3 hours old); nothing at all is a failure, so the owner gets the e-mail
    if not ok:
        sys.exit(1)


if __name__ == '__main__':
    main()
