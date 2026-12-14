#!/usr/bin/env python3
"""One-off for the grid map mockup: actual generation of each French generation unit (ENTSO-E A73) for one day.

Writes data/enr_map/raw/units_<day>.json: {"day", "source", "diag", "units": {name: [psrType, [24 hourly MW, Paris hours]]}}

    ENTSOE_TOKEN=… python scripts/enr_map_fetch_units.py 2026-04-05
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


def main(day):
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
    units = {n: [p, [round(s / k, 1) if k else None for s, k in v]] for n, (p, v) in acc.items()}
    DIAG.append(f'{len(units)} units')
    out = os.path.join(ROOT, 'data', 'enr_map', 'raw', f'units_{day}.json')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'w') as f:
        json.dump({'day': day, 'source': 'ENTSO-E Transparency Platform, actual generation per generation unit (A73)',
                   'diag': DIAG, 'units': units}, f, ensure_ascii=False, separators=(',', ':'))
    print(DIAG)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '2026-04-05')
