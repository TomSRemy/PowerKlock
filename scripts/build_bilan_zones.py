#!/usr/bin/env python3
"""The yearly review of every country the site has a generation history for (owner, 1 Dec. 2026: the review follows
the zone chosen at the top). Built from files the site already has, no new source:
  data/history/genmix_daily/<year>.json   daily mean generation by fuel, MW (Energy-Charts public power), 10 zones
  data/history/summary.json               daily day-ahead average and negative hours by zone (ENTSO-E)
Writes data/history/bilan_zones.json: for each zone and year, production by fuel (TWh), its total, the renewable and
low-carbon shares, the day-ahead average and the negative hours, month by month; for the running year, the same
period of the year before. France keeps its own review from RTE (scripts/build_bilan.py); it is here too, from the
same European source, so that every country is read the same way.

  python3 scripts/build_bilan_zones.py
"""
import json
import os
from datetime import datetime
from zoneinfo import ZoneInfo

H = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'history')
FUELS = ['nuclear', 'hydro', 'biomass', 'wind', 'solar', 'fossil', 'other']
RENEW = ('hydro', 'biomass', 'wind', 'solar')
LOW = RENEW + ('nuclear',)


def r(v, d=1):
    return None if v is None else round(v, d)


def main():
    gm = {}
    for f in sorted(os.listdir(os.path.join(H, 'genmix_daily'))):
        if f.endswith('.json'):
            j = json.load(open(os.path.join(H, 'genmix_daily', f)))
            gm[int(j['year'])] = j
    prices = json.load(open(os.path.join(H, 'summary.json')))['zones']
    zones = sorted({z for j in gm.values() for z in j['zones']})
    last_year = max(gm)
    out_z = {}
    for z in zones:
        days = {}   # date → {fuel: MWh of the day}
        for y, j in gm.items():
            zz = j['zones'].get(z)
            if not zz:
                continue
            for i, d in enumerate(zz['days']):
                row = {k: (zz[k][i] if i < len(zz.get(k) or []) and zz[k][i] is not None else None) for k in FUELS}
                if all(v is None for v in row.values()):
                    continue
                days[d] = {k: (v or 0) * 24 for k, v in row.items()}   # daily mean MW → MWh
        px = {p['d']: p for p in prices.get(z, [])}
        today = datetime.now(ZoneInfo('Europe/Paris')).date().isoformat()
        days = {d: v for d, v in days.items() if d < today}   # complete days only: today's mean covers part of the day
        if not days:
            continue
        last = max(days)

        def agg(sel):
            ds = [d for d in days if sel(d)]
            if not ds:
                return None
            twh = {k: r(sum(days[d][k] for d in ds) / 1e6, 2) for k in FUELS}
            tot = sum(twh.values())
            pp = [px[d] for d in ds if d in px and px[d].get('avg') is not None]
            return {'days': len(ds), 'production': r(tot, 1), 'by_source': twh,
                    'renew_share': r(sum(twh[k] for k in RENEW) / tot * 100, 1) if tot else None,
                    'low_share': r(sum(twh[k] for k in LOW) / tot * 100, 1) if tot else None,
                    # the published daily averages (a 25-hour day keeps its own average): their mean, baseload
                    'spot': {'avg': r(sum(p['avg'] for p in pp) / len(pp), 2) if pp else None,
                             'neg_h': r(sum(p.get('negH') or 0 for p in pp), 1) if pp else None,
                             'high_h': r(sum(p.get('highH') or 0 for p in pp), 1) if pp else None, 'days': len(pp)}}

        years, months = {}, {}
        for y in sorted(gm):
            a = agg(lambda d, y=y: d.startswith(str(y)))
            if not a:
                continue
            years[str(y)] = a
            months[str(y)] = [agg(lambda d, y=y, m=m: d.startswith(f'{y}-{m:02d}')) for m in range(1, 13)]
        cut = last[5:]
        out_z[z] = {'to': last, 'years': years, 'months': months,
                    'prev_same_period': agg(lambda d: d.startswith(str(int(last[:4]) - 1)) and d[5:] <= cut)}
    out = {'updated': datetime.now(ZoneInfo('Europe/Paris')).isoformat(timespec='minutes'), 'year': last_year,
           'source': 'Energy-Charts public power (Fraunhofer ISE), ENTSO-E day-ahead', 'fuels': FUELS, 'zones': out_z}
    path = os.path.join(H, 'bilan_zones.json')
    with open(path, 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('Wrote', path, f'({os.path.getsize(path) // 1024} KB) · zones:', ', '.join(out_z))


if __name__ == '__main__':
    main()
