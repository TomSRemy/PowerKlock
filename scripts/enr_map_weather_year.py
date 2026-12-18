#!/usr/bin/env python3
"""Grid map mockup: weather of a whole year for the year view, fetched once (Open-Meteo, CC BY 4.0, never from the browser).

One point per 1° box holding weather cells (each 0.5° cell takes its box's weather), the year in one request per point:
the archive (reanalysis) up to a few days ago, the historical forecast for the last days. Open-Meteo counts a request
by its length (one call per 14 days and per point), so the year costs about 26 calls a point. The counter is shared
with the day build (data/enr_map/openmeteo_calls.json) and stops at the daily cap; run again the next day to go on.
Raw answers are kept in .cache/enr_map/om_<year>/ and never fetched again.

    python scripts/enr_map_weather_year.py 2026 2026-12-17 OUT_DIR
    → OUT_DIR/weather/<day>.json, the day build's format (25 hourly values from the day's midnight, Paris time)
"""
import json
import math
import os
import sys
import time
import urllib.parse
from datetime import date, datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import enr_map_build as M   # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OM_HIST = 'https://historical-forecast-api.open-meteo.com/v1/forecast'
BATCH = 8            # points per request: 8 × 26 calls stays well under Open-Meteo's 600 a minute
PAUSE = 30           # seconds between year requests


def box(c):
    return (math.floor(c[0]) + 0.5, math.floor(c[1]) + 0.5)


def main(year, last, out):
    fleet = json.load(open(os.path.join(ROOT, 'data', 'enr_map', 'fleet.json')))
    cells = sorted({(u[0], u[1]) for u in fleet['u']})
    pts = sorted({box(c) for c in cells})
    raw = os.path.join(ROOT, '.cache', 'enr_map', f'om_{year}')
    os.makedirs(raw, exist_ok=True)
    d0, d1 = date(year, 1, 1), date.fromisoformat(last) + timedelta(days=1)    # the next midnight too
    split = min(d1, datetime.now(timezone.utc).date() - timedelta(days=7))    # archive up to here, then the historical forecast
    parts = [(M.OM_ARCHIVE, d0, split - timedelta(days=1)), (OM_HIST, split, d1)]
    qp, q = M.quota_load()
    today = datetime.now(timezone.utc).date().isoformat()
    used = q.get(today, 0)
    print(f'{len(cells)} weather cells in {len(pts)} boxes of 1°; Open-Meteo used today {used:g} / {M.OM_DAILY_CAP}')
    for k, (url, a, b) in enumerate(parts):
        n_days = (b - a).days + 1
        weight = max(1.0, len(M.OM_VARS) / 10) * max(1.0, n_days / 14)
        todo = [p for p in pts if not os.path.exists(os.path.join(raw, f'{p[0]}_{p[1]}_{k}.json'))]
        print(f'part {k}: {a} → {b}, {weight:.1f} calls a point, {len(todo)} points to fetch')
        for i in range(0, len(todo), BATCH):
            batch = todo[i:i + BATCH]
            if used + len(batch) * weight > M.OM_DAILY_CAP:
                print(f'daily cap reached ({used:g}): stopping, run again tomorrow to go on')
                return False
            params = {'latitude': ','.join(str(p[1]) for p in batch), 'longitude': ','.join(str(p[0]) for p in batch),
                      'hourly': ','.join(M.OM_VARS), 'wind_speed_unit': 'ms', 'timezone': 'Europe/Paris',
                      'start_date': a.isoformat(), 'end_date': b.isoformat()}
            used += len(batch) * weight      # counted before the request: a request cut off may still count there
            q[today] = used
            with open(qp, 'w') as f:
                json.dump(q, f)
            res = None
            for t in range(4):
                try:
                    res = M.get(url + '?' + urllib.parse.urlencode(params))
                    break
                except OSError as e:
                    print(f'  request failed ({e}), retry in {60 * (t + 1)} s', flush=True)
                    time.sleep(60 * (t + 1))
            if res is None:
                print('stopping: Open-Meteo did not answer; run again later to go on')
                return False
            res = res if isinstance(res, list) else [res]
            for p, r in zip(batch, res):
                with open(os.path.join(raw, f'{p[0]}_{p[1]}_{k}.json'), 'w') as f:
                    json.dump(r['hourly'], f, separators=(',', ':'))
            print(f'  {i + len(batch)} / {len(todo)} points; Open-Meteo calls today {used:g}', flush=True)
            if i + BATCH < len(todo):
                time.sleep(PAUSE * (weight / 26))
    # one file per day, in the day build's format
    series = {}
    for p in pts:
        hs = [json.load(open(os.path.join(raw, f'{p[0]}_{p[1]}_{k}.json'))) for k in range(len(parts))]
        series[p] = {'time': sum((h['time'] for h in hs), []), **{v: sum((h[v] for h in hs), []) for v in M.OM_VARS}}
    os.makedirs(os.path.join(out, 'weather'), exist_ok=True)
    idx = {t: i for i, t in enumerate(series[pts[0]]['time'])}
    d, n, holes = d0, 0, 0
    while d < d1:
        i = idx.get(f'{d.isoformat()}T00:00')
        doc = {'date': d.isoformat(), 'vars': list(M.OM_VARS), 'source': 'Open-Meteo, 1° boxes', 'cells': {}}
        for c in cells:
            s = series[box(c)]
            vals = [[(x if x is not None else 0.0) for x in s[v][i:i + 25]] for v in M.OM_VARS]
            holes += sum(x is None for v in M.OM_VARS for x in s[v][i:i + 25])
            doc['cells'][f'{c[0]},{c[1]}'] = vals
        with open(os.path.join(out, 'weather', f'{d.isoformat()}.json'), 'w') as f:
            json.dump(doc, f, separators=(',', ':'))
        d += timedelta(days=1)
        n += 1
    print(f'{n} daily weather files in {out}/weather (missing values set to 0: {holes}); Open-Meteo calls today {used:g}')
    return True


if __name__ == '__main__':
    main(int(sys.argv[1]), sys.argv[2], sys.argv[3])
