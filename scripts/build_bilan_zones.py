#!/usr/bin/env python3
"""The yearly review of every country the site has a generation history for (owner, 1 Dec. 2026: the review follows
the zone chosen at the top). Built from files the site already has, no new source:
  data/history/genmix_daily/<year>.json   daily mean generation by fuel, MW (Energy-Charts public power), 10 zones
  data/history/summary.json               daily day-ahead average and negative hours by zone (ENTSO-E)
  data/history/daily/<D>.json             the published day-ahead steps of delivery day D (hours above 100 €/MWh)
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


def high_hours(zones, since='2015'):
    """{zone: {day: hours above 100 €/MWh}}, counted on the published steps of data/history/daily/<D>.json: each
    step lasts 24 h / number of steps (96 steps = a quarter-hour, also for hourly days written as 4 equal steps).
    summary.json's highH is not used: the daily price job does not write it (0 or missing since 25 Oct. 2026)."""
    out = {z: {} for z in zones}
    folder = os.path.join(H, 'daily')
    for f in sorted(os.listdir(folder)):
        if not f.endswith('.json') or f[:4] < since:
            continue
        zz = json.load(open(os.path.join(folder, f))).get('zones') or {}
        for z in zones:
            steps = (zz.get(z) or {}).get('hourly') or []
            if steps:
                out[z][f[:10]] = sum(1 for v in steps if v is not None and v > 100) * round(24 * 60 / len(steps)) / 60
    return out


def main():
    gm = {}
    for f in sorted(os.listdir(os.path.join(H, 'genmix_daily'))):
        if f.endswith('.json'):
            j = json.load(open(os.path.join(H, 'genmix_daily', f)))
            gm[int(j['year'])] = j
    prices = json.load(open(os.path.join(H, 'summary.json')))['zones']
    zones = sorted({z for j in gm.values() for z in j['zones']})
    hi = high_hours(zones, str(min(gm)))
    # complete days only: the day in progress when Energy-Charts was last read covers part of the day (its missing
    # hours repeat the last known one), and so does today
    paris = ZoneInfo('Europe/Paris')
    today = datetime.now(paris).date().isoformat()
    read = [datetime.fromisoformat(j['updated']).astimezone(paris).date().isoformat() for j in gm.values() if j.get('updated')]
    cut_day = min([today] + ([max(read)] if read else []))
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
        hz = hi.get(z, {})
        days = {d: v for d, v in days.items() if d < cut_day}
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
                             'high_h': r(sum(hz.get(p['d']) or 0 for p in pp), 1) if pp else None, 'days': len(pp)}}

        years, months = {}, {}
        # the years of the dates themselves: early in January the new year's days are still in last year's file
        for y in sorted({int(d[:4]) for d in days}):
            a = agg(lambda d, y=y: d.startswith(str(y)))
            if not a:
                continue
            years[str(y)] = a
            months[str(y)] = [agg(lambda d, y=y, m=m: d.startswith(f'{y}-{m:02d}')) for m in range(1, 13)]
        cut = last[5:]
        out_z[z] = {'to': last, 'years': years, 'months': months,
                    'prev_same_period': agg(lambda d: d.startswith(str(int(last[:4]) - 1)) and d[5:] <= cut)}
    last_year = max(int(v['to'][:4]) for v in out_z.values())
    out = {'updated': datetime.now(paris).isoformat(timespec='minutes'), 'year': last_year,
           'source': 'Energy-Charts public power (Fraunhofer ISE), ENTSO-E day-ahead', 'fuels': FUELS, 'zones': out_z}
    path = os.path.join(H, 'bilan_zones.json')
    with open(path, 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('Wrote', path, f'({os.path.getsize(path) // 1024} KB) · zones:', ', '.join(out_z))


if __name__ == '__main__':
    main()
