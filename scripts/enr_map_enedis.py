#!/usr/bin/env python3
"""Grid map mockup, Enedis trial: the distribution grid (HTA and LV lines) of one département, lit by local activity.

Illustration, not a power flow. For each commune and hour, the local balance on each voltage level:
  - LV (BT): small solar connected in LV (national registry, ODRÉ) × the day's recalibrated solar load factor of its
    weather cell, minus residential and small business consumption (Enedis 2025 consumption per commune, shaped by the
    region's hourly éCO2mix consumption of the day);
  - HTA: solar and wind connected in HTA (registry) × their load factors, minus large-customer consumption (Enedis).
A positive balance means the commune injects towards its primary substation, a negative one that it draws.

The line routes come from Enedis open data (Licence Ouverte 2.0). The output is written OUTSIDE the repository (it is
several MB and only the published mockup uses it):

    python scripts/enr_map_enedis.py 2026-04-05 11 /path/to/11.json        (one département)
    python scripts/enr_map_enedis.py 2026-04-05 all /path/to/enedis/       (all, HTA only but the Aude)
"""

import csv
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import enr_map_build as M  # noqa: E402
import enr_map_flow as FL  # noqa: E402

ENEDIS = 'https://opendata.enedis.fr/data-fair/api/v1/datasets/'
LINES = {'hta': ['7p9-paqaf6cckipnjiubcncw', 'dld8womlmzxpcox425-7yhma'],     # HTA overhead, underground
         'bt': ['hxx7-ja0txok7ipb5tgsz4kv', 't8t1f6gz4u4jupflxkob-yj2']}       # LV overhead, underground
CONSO = 'j75xc8cglfk5cp800y9uwqx9'                                            # consumption per commune and sector


def fetch(dataset, dep, fields, cache):
    p = os.path.join(M.CACHE, cache)
    if os.path.exists(p):
        return json.load(open(p))
    url, out = ENEDIS + dataset + '/lines?' + urllib.parse.urlencode({'size': 5000, 'qs': f'code_departement:{dep}', 'select': fields}), []
    while url:
        for attempt in range(4):
            try:
                j = json.load(urllib.request.urlopen(url, timeout=120))
                break
            except OSError:
                if attempt == 3:
                    raise
                time.sleep(3)
        out += j['results']
        url = j.get('next') if j['results'] else None
    json.dump(out, open(p, 'w'))
    return out


def simplify(q, tol=2):
    """Douglas-Peucker on integer points (1e-4°): drop vertices closer than tol to the chord (2 = about 20 m)"""
    if len(q) < 3:
        return q
    keep, stack = [0, len(q) - 1], [(0, len(q) - 1)]
    while stack:
        i, j = stack.pop()
        (x1, y1), (x2, y2) = q[i], q[j]
        dx, dy = x2 - x1, y2 - y1
        n = math.hypot(dx, dy) or 1
        best, k = -1.0, -1
        for m in range(i + 1, j):
            d = abs(dy * (q[m][0] - x1) - dx * (q[m][1] - y1)) / n
            if d > best:
                best, k = d, m
        if best > tol:
            keep.append(k)
            stack += [(i, k), (k, j)]
    return [q[i] for i in sorted(keep)]


def main(day, dep, out_path, levels=('hta', 'bt')):
    D = json.load(open(os.path.join(M.ROOT, 'data', 'enr_map', 'day', f'{day}.json')))
    F = json.load(open(os.path.join(M.ROOT, 'data', 'enr_map', 'fleet.json')))
    com = M.centroids('communes-version-simplifiee.geojson')

    # line routes, quantised to 1e-4° (about 10 m), delta-encoded per segment
    segs, ccode, cidx, length = [], [], {}, defaultdict(float)
    for kind, sets in LINES.items():
        if kind not in levels:
            continue
        for ds in sets:
            for r in fetch(ds, dep, 'code_commune,geometry', f'enedis_{ds}_{dep}.json'):
                g = json.loads(r['geometry'])
                if g['type'] not in ('LineString', 'MultiLineString'):
                    continue
                parts = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
                c = r.get('code_commune') or ''
                if c not in cidx:
                    cidx[c] = len(ccode)
                    ccode.append(c)
                for pts in parts:
                    q = []
                    for x, y in pts:
                        p = (round(x * 1e4), round(y * 1e4))
                        if not q or p != q[-1]:
                            q.append(p)
                    q = simplify(q)
                    if len(q) < 2:
                        continue
                    flat = [q[0][0], q[0][1]]
                    for a, b in zip(q, q[1:]):
                        flat += [b[0] - a[0], b[1] - a[1]]
                        length[(c, kind)] += math.hypot((b[0] - a[0]) * 0.69, b[1] - a[1]) * 11.1e-3   # km
                    segs.append([0 if kind == 'hta' else 1, cidx[c]] + flat)

    # consumption: Enedis 2025 per commune, LV (residential + small business) and HTA (large customers)
    region = None
    annual = defaultdict(lambda: [0.0, 0.0])
    for r in fetch(CONSO, dep, 'annee,code_commune,code_categorie_consommation,conso_totale_mwh,code_region', f'enedis_conso_{dep}.json'):
        if str(r.get('annee')) != '2025' or r.get('conso_totale_mwh') in (None, ''):
            continue
        region = r['code_region']
        annual[r['code_commune']][1 if r['code_categorie_consommation'] == 'ENT' else 0] += float(r['conso_totale_mwh'])
    if region is None:
        print(f'{dep}: no Enedis consumption (local distributor), skipped')
        return None
    q = urllib.parse.urlencode({'where': f'date="{day}"', 'select': ','.join(['code_insee_region', 'date_heure'] + list(FL.ECO.values()))})
    eco = FL.hourly(M.cached(f'eco2mix_full_{day}.json', M.ODRE + 'eco2mix-regional-cons-def/exports/json?' + q), day)
    q = urllib.parse.urlencode({'where': "annee=date'2025'", 'select': 'code_epci,code_regions,e_consototale,centroid'})
    reg_annual = sum(x['e_consototale'] for x in M.cached('conso_epci_2025.json', M.ODRE + 'conso-epci-annuelle/exports/json?' + q)
                     if x.get('code_regions') == region and x.get('e_consototale'))
    shape = [eco[region]['cons'][h] / reg_annual for h in range(24)]          # MW per MWh of annual consumption

    # local wind and solar (registry), on the load factor of the nearest weather cell of the region
    units = [i for i, u in enumerate(F['u']) if u[2] == region]

    def lf(c, tech):
        lon, lat = com[c][:2]
        j = 3 if tech == 'w' else 4
        ok = [i for i in units if F['u'][i][j] > 0] or units
        i = min(ok, key=lambda i: (F['u'][i][0] - lon) ** 2 * 0.47 + (F['u'][i][1] - lat) ** 2)
        scale = D['mw'][i][0 if tech == 'w' else 1] / F['u'][i][j] if F['u'][i][j] else 0
        return [scale * v for v in (D['lfw'] if tech == 'w' else D['lfs'])[i]]

    mw = defaultdict(float)
    with open(os.path.join(M.CACHE, 'registre.csv'), encoding='utf-8-sig') as f:
        for r in csv.DictReader(f, delimiter=';'):
            c = r['codeinseecommune']
            if not c.startswith(dep) or r['codefiliere'] not in ('SOLAI', 'EOLIE') or r['tensionraccordement'] not in ('BT', 'HTA'):
                continue
            mw[(c, r['tensionraccordement'].lower(), 'w' if r['codefiliere'] == 'EOLIE' else 's')] += float(r['puismaxinstallee'] or 0) / 1000

    # carbon: each commune draws what local wind and solar do not cover from its nearest supplied substation, at the
    # intensity the flow tracing gives there (data/enr_map/day/<day>_flow.json, field cn)
    G = json.load(open(os.path.join(M.ROOT, 'data', 'enr_map', 'grid.json')))
    FLw = json.load(open(os.path.join(M.ROOT, 'data', 'enr_map', 'day', f'{day}_flow.json')))
    fed = [i for i, v in enumerate(FLw['ld']) if v > 0]

    def substation(c):
        lon, lat = com[c][:2]
        return min(fed, key=lambda i: (G['n'][i][3] - lon) ** 2 * 0.47 + (G['n'][i][4] - lat) ** 2)

    vals, pvals, svals, dens, cis = [], [], [], {'hta': [], 'bt': []}, []
    densp, densc = {'hta': [], 'bt': []}, {'hta': [], 'bt': []}
    for c in ccode:
        row, prow, srow = [], [], []
        prod_c, cons_c = [0.0] * 24, [0.0] * 24
        for k, kind in enumerate(('bt', 'hta')):
            prod, sol = [0.0] * 24, [0.0] * 24
            for tech in ('s', 'w'):
                m = mw.get((c, kind, tech), 0)
                if m and c in com:
                    out_t = [m * v for v in lf(c, tech)]
                    prod = [p + v for p, v in zip(prod, out_t)]
                    if tech == 's':
                        sol = out_t
            cons = annual[c][k]
            net = [prod[h] - cons * shape[h] for h in range(24)]
            prod_c = [a + b for a, b in zip(prod_c, prod)]
            cons_c = [a + cons * shape[h] for h, a in enumerate(cons_c)]
            row.append([round(v * 10) for v in net])
            prow.append([round(v * 10) for v in prod])
            srow.append([round(100 * sol[h] / prod[h]) if prod[h] > 1e-6 else -1 for h in range(24)])
            if length[(c, kind)] > 0.5:
                dens[kind] += [abs(v) / length[(c, kind)] for v in net]
                densp[kind] += [v / length[(c, kind)] for v in prod if v > 0]
                densc[kind] += [cons * shape[h] / length[(c, kind)] for h in range(24)]
        vals.append(row)
        pvals.append(prow)
        svals.append(srow)
        n = substation(c) if c in com else None
        cis.append([round(FLw['cn'][h][n] * max(0.0, cons_c[h] - prod_c[h]) / cons_c[h]) if n is not None and cons_c[h] > 0 else -1
                    for h in range(24)])
    def p95(d):
        return {k: round(sorted(v)[int(0.95 * len(v))], 4) if v else 1 for k, v in d.items()}
    ref, refp, refc = p95(dens), p95(densp), p95(densc)

    out = {'date': day, 'dep': dep,
           'label': 'Activité locale illustrative (production et consommation par commune), pas un calcul de flux',
           'sources': ['Enedis, lignes HTA et BT, consommation 2025 par commune (Licence Ouverte 2.0)',
                       'ODRÉ, registre national des installations (Etalab 2.0)', 'RTE, éCO2mix régional'],
           'fields': {'s': '[kind 0 HTA / 1 LV, commune index, x0, y0, dx, dy, …] in 1e-4 degrees',
                      'v': 'per commune: [LV net 24 h, HTA net 24 h], 0.1 MW, + injection',
                      'p': 'per commune: [LV production 24 h, HTA production 24 h] (wind and solar connected to Enedis), 0.1 MW; consumption = p − v',
                      'sp': 'per commune: [LV, HTA] solar share of that production, 24 h, %, -1 when none',
                      'refp': 'production MW per km at full brightness', 'refc': 'consumption MW per km at full brightness',
                      'len': 'km of line per commune: [LV, HTA]', 'ref': 'MW per km at full brightness (95th percentile)',
                      'ci': 'per commune: carbon intensity of its consumption, 24 h, g/kWh (local wind and solar first, the rest from its nearest substation), -1 when Enedis publishes no consumption'},
           'c': ccode, 'len': [[round(length[(c, 'bt')], 1), round(length[(c, 'hta')], 1)] for c in ccode],
           'v': vals, 'p': pvals, 'sp': svals, 'ci': cis, 'ref': ref, 'refp': refp, 'refc': refc, 's': segs}
    xs = [sg[2] for sg in segs] or [0]
    ys = [sg[3] for sg in segs] or [0]
    out['bbox'] = [min(xs) / 1e4, min(ys) / 1e4, max(xs) / 1e4, max(ys) / 1e4]     # first points: close enough
    out['levels'] = list(levels)
    with open(out_path, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    tot = [sum(mw[(c, k, t)] for (c, k, t) in mw if k == kind) for kind in ('bt', 'hta')]
    print(f'{dep}: {len(segs)} segments, {len(ccode)} communes, LV/HTA wind+solar {tot[0]:.0f}/{tot[1]:.0f} MW, '
          f'ref {out["ref"]}, {os.path.getsize(out_path) // 1024} KB')
    return out['bbox']


DEPS = [f'{i:02d}' for i in range(1, 96) if i != 20] + ['2A', '2B']
FULL = {'11'}          # départements with low voltage too (the rest: HTA only, low voltage is too heavy for a page)


def all_deps(day, out_dir):
    """every metropolitan département → out_dir/<dep>.json, and out_dir/index.json (département → bbox)"""
    os.makedirs(out_dir, exist_ok=True)
    index = {}
    if os.path.exists(os.path.join(out_dir, 'index.json')):
        index = json.load(open(os.path.join(out_dir, 'index.json')))
    for dep in DEPS:
        if dep in index:
            continue        # done in an earlier run
        bb = main(day, dep, os.path.join(out_dir, f'{dep}.json'), ('hta', 'bt') if dep in FULL else ('hta',))
        if bb:
            index[dep] = bb
        with open(os.path.join(out_dir, 'index.json'), 'w') as f:
            json.dump(index, f, separators=(',', ':'))


if __name__ == '__main__':
    if sys.argv[2] == 'all':
        all_deps(sys.argv[1], sys.argv[3])
    else:
        main(sys.argv[1], sys.argv[2], sys.argv[3])
