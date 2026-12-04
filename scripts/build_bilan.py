"""data/history/bilan.json: the yearly review of the French power system, RTE "Bilan électrique" style, rebuilt every
day so the current year reads "to date" and every past year is complete.

Per year (2015 → this year), and for this year also the same period of the year before:
  consumption, peak, production by source, low-carbon share, net exports, exports by border (physical, from 2020),
  direct CO₂ (tonnes and g/kWh), spot (average, negative hours, hours above 100 €, highest day), installed capacity
Per month, every year: production by source, consumption, spot average, negative hours (for the monthly charts)
Sources: RTE éCO2mix daily (history/rte/fr_daily.json), day-ahead history (history/summary.json, France),
Energy-Charts physical flows (history/flows), installed capacity (history/capacity.json).
Checked on 2025 against RTE's Bilan électrique 2025: nuclear 373.0 TWh (RTE 373.0), production 545.8 (547.5),
net exports 93.2 (92.3), spot 61.1 €/MWh (61), negative hours 509 (513).   python scripts/build_bilan.py"""
import collections
import glob
import json
import os
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from build_bilan_zones import high_hours

H = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'history')
SRC = {'nuclear': 'nuclearAvg', 'hydro': 'hydroAvg', 'wind': 'windAvg', 'solar': 'solarAvg', 'bio': 'bioAvg', 'gas': 'gasAvg', 'coal': 'coalAvg', 'oil': 'oilAvg'}
FOSSIL = ('gas', 'coal', 'oil')
r1 = lambda v, n=1: None if v is None else round(v, n)   # noqa: E731


def main():
    rows = json.load(open(os.path.join(H, 'rte', 'fr_daily.json')))['rows']
    summ = json.load(open(os.path.join(H, 'summary.json')))['zones'].get('FR', [])
    px = {r['d']: r for r in summ if r.get('avg') is not None}
    # hours above 100 €/MWh counted on the published steps (summary.json's highH is not written by the daily job)
    hi = high_hours(['FR'], '2015')['FR']
    last = max(r['d'] for r in rows)
    today = datetime.now(ZoneInfo('Europe/Paris')).date().isoformat()
    last = min(last, today)
    cut = last[5:]   # the current year runs to this day: the comparison year is cut at the same day

    def agg(year, upto=None):
        t = collections.Counter()
        days, peak, peak_d, co2_t = 0, 0, None, 0.0
        for r in rows:
            if r['d'][:4] != str(year) or (upto and r['d'][5:] > upto) or r['d'] > last:
                continue
            days += 1
            prod_gwh = 0.0
            for k, f in SRC.items():
                v = r.get(f) or 0
                t[k] += v * 24 / 1e6
                prod_gwh += v * 24 / 1e3
            t['load'] += (r.get('loadAvg') or 0) * 24 / 1e6
            t['exch'] += (r.get('exchAvg') or 0) * 24 / 1e6
            t['export_days'] += 1 if (r.get('exchAvg') or 0) < 0 else 0
            co2_t += (r.get('co2Avg') or 0) * prod_gwh   # g/kWh × GWh = t
            if (r.get('loadMax') or 0) > peak:
                peak, peak_d = r['loadMax'], r['d']
        if not days:
            return None
        prod = sum(t[k] for k in SRC)
        p = [px[d] for d in sorted(px) if d[:4] == str(year) and (not upto or d[5:] <= upto) and d <= last]
        # the production mix the way EEX publishes it (the residual-mix files): pumped-storage output left out, it is
        # stored energy, not primary production
        ps = sum((r.get('hydroPSAvg') or 0) * 24 / 1e6 for r in rows if r['d'][:4] == str(year) and (not upto or r['d'][5:] <= upto) and r['d'] <= last)
        prod_x = prod - ps
        mix_eex_way = {k: r1(100 * (t[k] - (ps if k == 'hydro' else 0)) / prod_x, 2) for k in SRC} if prod_x > 0 else None
        out = {'days': days, 'load': r1(t['load']), 'peak_gw': r1(peak / 1000), 'peak_day': peak_d, 'production': r1(prod),
               'by_source': {k: r1(t[k], 2) for k in SRC}, 'low_carbon_pct': r1(100 * (prod - sum(t[k] for k in FOSSIL)) / prod) if prod else None,
               'net_export': r1(-t['exch']), 'export_days_pct': r1(100 * t['export_days'] / days),
               'co2_mt': r1(co2_t / 1e6, 2), 'pumped_storage_twh': r1(ps, 2), 'production_ex_ps': r1(prod_x), 'mix_ex_ps': mix_eex_way, 'co2_g_kwh': r1(co2_t / (prod * 1e6) * 1e3) if prod else None}
        if p:
            mx = max(p, key=lambda r: r['avg'])
            out['spot'] = {'avg': r1(sum(r['avg'] for r in p) / len(p), 2), 'neg_h': r1(sum(r.get('negH') or 0 for r in p), 0), 'high_h': r1(sum(hi.get(r['d']) or 0 for r in p), 0),
                           'max_day': mx['d'], 'max_day_avg': r1(mx['avg'], 2), 'days': len(p)}
        return out

    def borders(year, upto=None):
        acc = collections.Counter()
        n = 0
        for fp in sorted(glob.glob(os.path.join(H, 'flows', f'{year}-*.json'))):
            for d, z in (json.load(open(fp)).get('days') or {}).items():
                if (upto and d[5:] > upto) or d > last or 'FR' not in z:
                    continue
                n += 1
                for nb, arr in z['FR'].items():
                    vals = [v for v in arr if v is not None]
                    if vals:
                        acc[nb] += sum(vals) / len(vals) * 24 / 1e6   # MW → TWh (+ import, − export)
        return {nb: r1(-v, 2) for nb, v in acc.items()} if n else None   # positive = net export to that neighbour

    def months(year):
        m = collections.defaultdict(lambda: collections.Counter())
        for r in rows:
            if r['d'][:4] == str(year) and r['d'] <= last:
                mm = r['d'][:7]
                for k, f in SRC.items():
                    m[mm][k] += (r.get(f) or 0) * 24 / 1e6
                m[mm]['load'] += (r.get('loadAvg') or 0) * 24 / 1e6
        sp = collections.defaultdict(list)
        neg = collections.Counter()
        for d, r in px.items():
            if d[:4] == str(year) and d <= last:
                sp[d[:7]].append(r['avg'])
                neg[d[:7]] += r.get('negH') or 0
        return {mm: dict({k: r1(v, 2) for k, v in m[mm].items()}, spot=r1(sum(sp[mm]) / len(sp[mm]), 2) if sp[mm] else None, neg_h=r1(neg[mm], 0)) for mm in sorted(m)}

    def forecast(A, Bp, Bf, y0, last):
        """the running year to its end (Tom 2 Nov. 2026: see where the year is going before RTE's Bilan): what is known so
        far, plus the rest of last year at this year's pace (each volume × this year to date ÷ the same period last year);
        the spot of the months left from their forward (the month in delivery: the next month's), their negative hours as last
        year's; the peak and the highest day stay those seen so far"""
        if not A or not Bp or not Bf:
            return None
        sc = lambda a, bp, bf: None if a is None or bp in (None, 0) or bf is None else r1(a + (bf - bp) * a / bp, 2)
        bys = {k: sc(A['by_source'][k], Bp['by_source'][k], Bf['by_source'][k]) for k in SRC}
        prod = sum(v for v in bys.values() if v is not None)
        f = {'days': 366 if y0 % 4 == 0 else 365, 'estimated': True, 'from': last, 'load': sc(A['load'], Bp['load'], Bf['load']),
             'peak_gw': A['peak_gw'], 'peak_day': A['peak_day'], 'production': r1(prod), 'by_source': bys,
             'low_carbon_pct': r1(100 * (prod - sum(bys[k] or 0 for k in FOSSIL)) / prod) if prod else None,
             'net_export': sc(A['net_export'], Bp['net_export'], Bf['net_export']), 'co2_mt': sc(A['co2_mt'], Bp['co2_mt'], Bf['co2_mt'])}
        f['co2_g_kwh'] = r1(f['co2_mt'] * 1e6 / (prod * 1e6) * 1e3) if f['co2_mt'] and prod else None
        # spot: the days left priced at their month's forward
        try:
            fw = json.load(open(os.path.join(H, 'fr_forward_monthly.json'))).get('months', {})
        except (OSError, ValueError):
            fw = {}
        sa, sb, sf = A.get('spot') or {}, Bp.get('spot') or {}, Bf.get('spot') or {}
        d0 = datetime.strptime(last, '%Y-%m-%d').date()
        left = collections.Counter()
        d = d0
        while d.year == y0:
            d = d + timedelta(days=1)
            if d.year == y0:
                left[f'{y0}-{d.month:02d}'] += 1
        # the month in delivery has no forward any more: the next month's
        fwm = lambda m: (fw.get(m) or {}).get('value') or next((fw[k]['value'] for k in sorted(fw) if k > m and fw[k].get('value')), None)
        fwv = [(n, fwm(m)) for m, n in left.items()]
        if sa.get('avg') is not None and all(v is not None for _, v in fwv):
            nl = sum(n for n, _ in fwv)
            f['spot'] = {'avg': r1((sa['avg'] * sa['days'] + sum(n * v for n, v in fwv)) / (sa['days'] + nl), 2),
                         'neg_h': r1((sa.get('neg_h') or 0) + max(0, (sf.get('neg_h') or 0) - (sb.get('neg_h') or 0)), 0),
                         'high_h': r1((sa.get('high_h') or 0) + max(0, (sf.get('high_h') or 0) - (sb.get('high_h') or 0)), 0), 'max_day': sa.get('max_day'), 'max_day_avg': sa.get('max_day_avg'), 'days': sa['days'] + nl,
                         'forwards': {m: fwm(m) for m in left}}
        # month by month, from the month in course to December: last year's month at this year's pace, its spot at the
        # forward, its negative hours as last year's (the monthly charts draw them after the known months)
        pm = months(y0 - 1)
        rk = {k: (A['by_source'][k] / Bp['by_source'][k]) if Bp['by_source'].get(k) else 1.0 for k in SRC}
        rk['load'] = A['load'] / Bp['load'] if Bp.get('load') else 1.0
        fm = {}
        for mo in range(d0.month, 13):
            src = pm.get(f'{y0 - 1}-{mo:02d}')
            if not src:
                continue
            e = {k: r1(src[k] * rk[k], 2) for k in list(SRC) + ['load'] if src.get(k) is not None}
            e['spot'] = fwm(f'{y0}-{mo:02d}')
            e['neg_h'] = src.get('neg_h')
            fm[f'{y0}-{mo:02d}'] = e
        f['months'] = fm
        return f

    cap = {}
    try:
        c = json.load(open(os.path.join(H, 'capacity.json')))['countries']['FR']
        groups = {'nuclear': ['Nuclear'], 'solar': ['Solar AC', 'Solar'], 'wind_on': ['Wind onshore'], 'wind_off': ['Wind offshore'], 'hydro': ['Hydro Run-of-River', 'Hydro water reservoir', 'Hydro pumped storage'],
                  'gas': ['Fossil gas'], 'bio': ['Biomass']}
        for i, y in enumerate(c['years']):
            cap[str(y)] = {g: r1(sum((c['types'].get(t) or [None] * 99)[i] or 0 for t in ts), 2) for g, ts in groups.items()}
    except Exception as e:   # noqa: BLE001 — capacity is optional
        print('capacity skipped:', e)

    y0 = int(last[:4])
    years = {}
    for y in range(2015, y0 + 1):
        a = agg(y)
        if a:
            a['complete'] = y < y0
            a['borders'] = borders(y) if y >= 2020 else None
            a['capacity'] = cap.get(str(y))
            if a['capacity'] is None and str(y - 1) in cap and str(y - 2) in cap and str(y - 3) in cap:
                # the running year's end is not published yet: wind and solar at the end of the year before plus the mean
                # growth of the last two years (Tom 2 Nov. 2026: the load factor otherwise divides this year's output by
                # last year's fleet and comes out too high); the other sources kept at the year before
                c1, c2, c3 = cap[str(y - 1)], cap[str(y - 2)], cap[str(y - 3)]
                est = dict(c1)
                for g in ('solar', 'wind_on', 'wind_off'):
                    if c1.get(g) is not None and c2.get(g) is not None and c3.get(g) is not None:
                        est[g] = r1(c1[g] + max(0.0, (c1[g] - c3[g]) / 2), 2)
                a['capacityEst'] = est
            years[str(y)] = a
    cur = {'year': y0, 'to': last, 'now': years.get(str(y0)), 'prev_same_period': agg(y0 - 1, cut), 'prev_borders_same_period': borders(y0 - 1, cut)}
    cur['forecast'] = forecast(years.get(str(y0)), cur['prev_same_period'], years.get(str(y0 - 1)), y0, last)
    out = {'updated': datetime.now(ZoneInfo('Europe/Paris')).isoformat(timespec='minutes'), 'to': last,
           'source': 'RTE éCO2mix (production, consumption, exchanges, CO₂), ENTSO-E day-ahead, Energy-Charts (flows by border, capacity)',
           'current': cur, 'years': years, 'months': {str(y): months(y) for y in range(2015, y0 + 1)},   # every year: its monthly charts and the events they show
           'check_2025': {'note': 'PowerKlock vs RTE Bilan électrique 2025', 'nuclear': [r1(years.get('2025', {}).get('by_source', {}).get('nuclear')), 373.0],
                          'production': [years.get('2025', {}).get('production'), 547.5], 'net_export': [years.get('2025', {}).get('net_export'), 92.3],
                          'spot': [years.get('2025', {}).get('spot', {}).get('avg'), 61.0], 'neg_h': [years.get('2025', {}).get('spot', {}).get('neg_h'), 513]}}
    path = os.path.join(H, 'bilan.json')
    with open(path, 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('Wrote', path, f'({os.path.getsize(path) // 1024} KB) · to {last} · check 2025:', out['check_2025'])


if __name__ == '__main__':
    main()
