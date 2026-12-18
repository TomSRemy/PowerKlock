#!/usr/bin/env python3
"""One-off for the grid map mockup: actual generation of each French generation unit (ENTSO-E A73) for one day.

Writes data/enr_map/raw/units_<day>.json: {"day", "source", "diag", "units": {name: [psrType, [24 hourly MW, Paris hours]]}}

    ENTSOE_TOKEN=… python scripts/enr_map_fetch_units.py 2026-04-05
    ENTSOE_TOKEN=… python scripts/enr_map_fetch_units.py 2026-01-01 2026-12-17   # a range → raw/units_<year>.json.gz
"""
import json
import os
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch_fr_imbalance_cost import fetch, local, minutes, DIAG, FR, ROOT   # same ENTSO-E access (token, retries)

PARIS = ZoneInfo('Europe/Paris')


def day_units(day):
    d0 = datetime.fromisoformat(day).replace(tzinfo=PARIS)
    t0, t1 = d0.astimezone(timezone.utc), (d0 + timedelta(days=1)).astimezone(timezone.utc)
    xml = fetch({'documentType': 'A73', 'processType': 'A16', 'in_Domain': FR,
                 'periodStart': t0.strftime('%Y%m%d%H%M'), 'periodEnd': t1.strftime('%Y%m%d%H%M')})
    acc = {}
    root = ET.fromstring(xml) if xml else None
    for ts in ([] if root is None else [e for e in root.iter() if local(e.tag) == 'TimeSeries']):
        name = psr = ''
        for e in ts.iter():
            if local(e.tag) == 'name' and not name:
                name = (e.text or '').strip()
            if local(e.tag) == 'psrType':
                psr = (e.text or '').strip()
        for per in (e for e in ts if local(e.tag) == 'Period'):
            start = res = None
            for e in per.iter():
                if local(e.tag) == 'start':
                    start = datetime.fromisoformat(e.text.replace('Z', '+00:00'))
                if local(e.tag) == 'resolution':
                    res = e.text
            step = minutes(res)
            for pt in (e for e in per if local(e.tag) == 'Point'):
                pos = q = None
                for e in pt:
                    if local(e.tag) == 'position':
                        pos = int(e.text)
                    if local(e.tag) == 'quantity':
                        q = float(e.text)
                t = (start + timedelta(minutes=step * (pos - 1))).astimezone(PARIS)
                if t.date().isoformat() != day:
                    continue
                a = acc.setdefault(name, [psr, [[0.0, 0] for _ in range(24)]])
                a[1][t.hour][0] += q
                a[1][t.hour][1] += 1
    return {n: [p, [round(s / k, 1) if k else None for s, k in v]] for n, (p, v) in acc.items()}


def main(day):
    units = day_units(day)
    DIAG.append(f'{len(units)} units')
    out = os.path.join(ROOT, 'data', 'enr_map', 'raw', f'units_{day}.json')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'w') as f:
        json.dump({'day': day, 'source': 'ENTSO-E Transparency Platform, actual generation per generation unit (A73)',
                   'diag': DIAG, 'units': units}, f, ensure_ascii=False, separators=(',', ':'))
    print(DIAG)


def main_range(d0, d1, budget=45 * 60):
    """every day from d0 to d1 into one compressed file, resumed from the file already there; four requests at a time,
    failed days tried again, stops after `budget` seconds so the job can commit what it has (run it again for the rest)"""
    import gzip
    import time
    from concurrent.futures import ThreadPoolExecutor
    path = os.path.join(ROOT, 'data', 'enr_map', 'raw', f'units_{d0[:4]}.json.gz')
    out = json.load(gzip.open(path, 'rt', encoding='utf-8'))['days'] if os.path.exists(path) else {}
    days, d = [], datetime.fromisoformat(d0).date()
    while d <= datetime.fromisoformat(d1).date():
        days.append(d.isoformat())
        d += timedelta(days=1)
    t0 = time.time()

    def one(day):
        try:
            return day, day_units(day)
        except Exception as e:   # one bad day does not stop the year
            print(day, 'failed:', str(e)[:160], flush=True)
            return day, None

    for attempt in range(3):
        todo = [x for x in days if x not in out]
        if not todo or time.time() - t0 > budget:
            break
        print(f'attempt {attempt + 1}: {len(todo)} days to fetch', flush=True)
        with ThreadPoolExecutor(4) as ex:
            futs = []
            for day in todo:
                futs.append(ex.submit(one, day))
            for f in futs:
                day, u = f.result()
                if u:
                    out[day] = u
                if len(out) % 30 == 0:
                    print(f'{len(out)} days so far', flush=True)
                if time.time() - t0 > budget:
                    for g in futs:
                        g.cancel()
                    break
    os.makedirs(os.path.dirname(path), exist_ok=True)
    missing = [x for x in days if x not in out]
    with gzip.open(path, 'wt', encoding='utf-8') as f:
        json.dump({'source': 'ENTSO-E Transparency Platform, actual generation per generation unit (A73)', 'missing': missing,
                   'days': dict(sorted(out.items()))}, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{len(out)} days in {path}, missing {len(missing)}: {missing[:20]}')


if __name__ == '__main__':
    if len(sys.argv) > 2:
        main_range(sys.argv[1], sys.argv[2])
    else:
        main(sys.argv[1] if len(sys.argv) > 1 else '2026-04-05')
