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
    python scripts/enr_map_enedis.py overview /path/to/enedis/ /path/to/out/  (the whole HTA grid as pictures, France view)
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
# the other distributors (Gérédis, SRD, Strasbourg Électricité Réseaux, réséda, GreenAlp, local régies…): Agence ORE's national
# HTA files (Licence Ouverte 2.0), every operator but Enedis, so the areas Enedis does not serve are not left blank
ORE = 'https://opendata.agenceore.fr/data-fair/api/v1/datasets/'
ORE_HTA = ['bem79t9kd9skf9y-mn0zxtal', '1gux9bt1cv370ruxr-jqa4fd']               # HTA overhead, underground
CONSO = 'j75xc8cglfk5cp800y9uwqx9'                                            # consumption per commune and sector


def fetch(dataset, dep, fields, cache, base=None, extra=''):
    p = os.path.join(M.CACHE, cache)
    if os.path.exists(p):
        return json.load(open(p))
    url, out = (base or ENEDIS) + dataset + '/lines?' + urllib.parse.urlencode({'size': 5000, 'qs': f'code_departement:{dep}{extra}', 'select': fields}), []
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
        rows = [r for ds in sets for r in fetch(ds, dep, 'code_commune,geometry', f'enedis_{ds}_{dep}.json')]
        if kind == 'hta':
            rows += [{'code_commune': r.get('code_insee'), 'geometry': r['geometry']} for ds in ORE_HTA
                     for r in fetch(ds, dep, 'code_insee,geometry', f'ore_{ds}_{dep}.json', ORE, ' AND NOT nom_grd:Enedis')]
        if True:
            for r in rows:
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
                    for x, y, *_ in pts:      # some operators publish a height too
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


FR = (-5.3, 41.25, 9.8, 51.2)     # the relief grid's box (docs/mockups/reseau-enr: RG)


def cons_overview(in_dir, out_dir, days):
    """consumption for the France view, in the commune order of enedis_fr.json: Enedis 2025 annual consumption per commune and
    its region, plus, for each day asked, the hourly shape of each region (MW per MWh of annual consumption, éCO2mix) and
    the national consumption. A commune Enedis publishes no consumption for (local distributors) gets -1."""
    codes, seen = [], set()
    for dep in DEPS:
        f = os.path.join(in_dir, f'{dep}.json')
        if not os.path.exists(f):
            continue
        d = json.load(open(f))
        for sg in d['s']:
            if sg[0] == 0 and d['c'][sg[1]] not in seen:
                seen.add(d['c'][sg[1]])
                codes.append(d['c'][sg[1]])
    annual, region = defaultdict(float), {}
    for dep in DEPS:
        for r in fetch(CONSO, dep, 'annee,code_commune,code_categorie_consommation,conso_totale_mwh,code_region', f'enedis_conso_{dep}.json'):
            if str(r.get('annee')) == '2025' and r.get('conso_totale_mwh') not in (None, ''):
                annual[r['code_commune']] += float(r['conso_totale_mwh'])
                region[r['code_commune']] = str(r['code_region'])
    regs = sorted(set(region.values()))
    q = urllib.parse.urlencode({'where': "annee=date'2025'", 'select': 'code_epci,code_regions,e_consototale,centroid'})
    epci = M.cached('conso_epci_2025.json', M.ODRE + 'conso-epci-annuelle/exports/json?' + q)
    reg_annual = {g: sum(x['e_consototale'] for x in epci if x.get('code_regions') == g and x.get('e_consototale')) for g in regs}
    out = {'cols': ['annual consumption, MWh (Enedis 2025), -1 when not published', 'region index'], 'regions': regs,
           'c': [[round(annual[c], 1) if c in region else -1, regs.index(region[c]) if c in region else -1] for c in codes], 'days': {}}
    for day in days:
        q = urllib.parse.urlencode({'where': f'date="{day}"', 'select': ','.join(['code_insee_region', 'date_heure'] + list(FL.ECO.values()))})
        eco = FL.hourly(M.cached(f'eco2mix_full_{day}.json', M.ODRE + 'eco2mix-regional-cons-def/exports/json?' + q), day)
        out['days'][day] = {'shape': [[round(eco[g]['cons'][h] / reg_annual[g] * 1e6, 3) for h in range(24)] for g in regs],   # W per MWh
                            'nat': [round(sum(eco[g]['cons'][h] for g in eco)) for h in range(24)]}
    with open(os.path.join(out_dir, 'enedis_fr_cons.json'), 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    ok = sum(1 for r in out['c'] if r[0] >= 0)
    print(f"{len(codes)} communes, {ok} with consumption, {sum(r[0] for r in out['c'] if r[0] > 0) / 1e6:.1f} TWh a year; "
          + '; '.join(f"{d}: national {min(v['nat'])}-{max(v['nat'])} MW" for d, v in out['days'].items()))


def overview(in_dir, out_dir, width=4096):
    """the whole HTA grid as two pictures for the France view (the département files stay for the zoom):
    enedis_fr_cov.png (how much line in each pixel), enedis_fr_id.png (which commune: index + 1 in red and green),
    and enedis_fr.json: per commune [wind unit, solar unit, wind MW, solar MW, km of HTA line], so the page lights each
    commune's lines with its own wind and solar on any hour (units and load factors: data/enr_map/fleet.json)."""
    import numpy as np
    from PIL import Image, ImageDraw
    F = json.load(open(os.path.join(M.ROOT, 'data', 'enr_map', 'fleet.json')))
    com = M.centroids('communes-version-simplifiee.geojson')
    x0, y0, x1, y1 = FR
    height = round(width * (y1 - y0) / ((x1 - x0) * 0.69))
    sx, sy = width / (x1 - x0) / 1e4, height / (y1 - y0) / 1e4
    cov = Image.new('L', (width * 2, height * 2), 0)          # drawn at twice the size, then averaged: soft edges
    ids = Image.new('I', (width, height), 0)
    dc, di = ImageDraw.Draw(cov), ImageDraw.Draw(ids)
    codes, cidx, km = [], {}, defaultdict(float)
    for dep in DEPS:
        f = os.path.join(in_dir, f'{dep}.json')
        if not os.path.exists(f):
            continue
        d = json.load(open(f))
        for sg in d['s']:
            if sg[0] != 0:
                continue
            c = d['c'][sg[1]]
            if c not in cidx:
                cidx[c] = len(codes)
                codes.append(c)
            q = [(sg[2], sg[3])]
            for i in range(4, len(sg), 2):
                q.append((q[-1][0] + sg[i], q[-1][1] + sg[i + 1]))
            km[c] += sum(math.hypot((b[0] - a[0]) * 0.69, b[1] - a[1]) for a, b in zip(q, q[1:])) * 11.1e-3
            pts = [((x - x0 * 1e4) * sx, (y1 * 1e4 - y) * sy) for x, y in q]
            dc.line([(x * 2, y * 2) for x, y in pts], fill=255, width=2)
            di.line(pts, fill=cidx[c] + 1, width=3)
        print(dep, len(codes), flush=True)
    assert len(codes) < 65535
    cov = cov.resize((width, height), Image.BOX)
    cov.save(os.path.join(out_dir, 'enedis_fr_cov.png'), optimize=True)
    a = np.asarray(ids).astype(np.uint32)
    rgb = np.zeros((height, width, 3), np.uint8)
    rgb[..., 0], rgb[..., 1] = a & 255, a >> 8
    Image.fromarray(rgb).save(os.path.join(out_dir, 'enedis_fr_id.png'), optimize=True)

    # each commune's wind and solar on the Enedis grid (registry, LV and HTA), and its weather unit per technology
    mw, region = defaultdict(float), {}
    with open(os.path.join(M.CACHE, 'registre.csv'), encoding='utf-8-sig') as f:
        for r in csv.DictReader(f, delimiter=';'):
            c = r['codeinseecommune']
            region.setdefault(c[:2], r['coderegion'])
            if r['codefiliere'] in ('SOLAI', 'EOLIE') and r['tensionraccordement'] in ('BT', 'HTA'):
                mw[(c, 'w' if r['codefiliere'] == 'EOLIE' else 's')] += float(r['puismaxinstallee'] or 0) / 1000

    def unit(c, j):
        if c not in com:
            return -1
        own = [i for i, u in enumerate(F['u']) if u[2] == region.get(c[:2])]
        ok = [i for i in own if F['u'][i][j] > 0] or own
        lon, lat = com[c][:2]
        return min(ok, key=lambda i: (F['u'][i][0] - lon) ** 2 * 0.47 + (F['u'][i][1] - lat) ** 2) if ok else -1

    rows = [[unit(c, 3), unit(c, 4), round(mw.get((c, 'w'), 0), 2), round(mw.get((c, 's'), 0), 2), round(km[c], 1)] for c in codes]
    out = {'label': 'Réseau HTA Enedis, éclairé par l’éolien et le solaire raccordés dans chaque commune (illustration, pas un calcul de flux)',
           'sources': ['Enedis, lignes HTA aériennes et souterraines (Licence Ouverte 2.0)', 'ODRÉ, registre national des installations (Etalab 2.0)'],
           'box': FR, 'size': [width, height],
           'cols': ['wind unit', 'solar unit', 'wind MW', 'solar MW', 'km of HTA line'], 'c': rows}
    with open(os.path.join(out_dir, 'enedis_fr.json'), 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    print(f'{len(codes)} communes, {sum(r[2] for r in rows):.0f} MW wind, {sum(r[3] for r in rows):.0f} MW solar, {sum(km.values()):.0f} km; '
          + ', '.join(f'{n} {os.path.getsize(os.path.join(out_dir, n)) // 1024} KB' for n in ('enedis_fr.json', 'enedis_fr_cov.png', 'enedis_fr_id.png')))


if __name__ == '__main__':
    if sys.argv[1] == 'cons':
        cons_overview(sys.argv[2], sys.argv[3], sys.argv[4:])
        sys.exit(0)
    if sys.argv[1] == 'overview':
        overview(sys.argv[2], sys.argv[3])
    elif sys.argv[2] == 'all':
        all_deps(sys.argv[1], sys.argv[3])
    else:
        main(sys.argv[1], sys.argv[2], sys.argv[3])
