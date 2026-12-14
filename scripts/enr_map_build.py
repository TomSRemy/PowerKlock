#!/usr/bin/env python3
"""« Le réseau s'allume »: the French wind and solar fleet and the RTE network, lit hour by hour by the
renewable injection (mockup, step 1: one real day, not on the site yet).

Static (once or twice a year)                                      python scripts/enr_map_build.py static
  ODRÉ national registry (Etalab 2.0): every wind and solar installation of mainland France with its MW,
  commune and connection substation (`postesource`: the RTE substation code for 99 % of the MW).
  Commune and département centroids: IGN Admin Express via france-geojson (Licence Ouverte).
  ODRÉ RTE substations and overhead/underground lines (Etalab 2.0): since 2025 RTE publishes them WITHOUT
  coordinates ("pour des raisons de sécurité publique"). The network is therefore a SCHEMATIC: the topology is
  RTE's (line code = substation A + circuit + substation B), each substation sits at the MW-weighted centroid of
  the communes of the installations connected to it, the others at the mean of their neighbours (seeded at their
  département's centroid), and lines are straight between them. No real line route is shown.
  → data/enr_map/fleet.json   units (0.5° weather cell × region) with wind/solar MW, park dots (0.1° bins)
  → data/enr_map/grid.json    substations, lines, the routing tree, unit → substation links

Weather (Open-Meteo, CC BY 4.0, never from the browser)        python scripts/enr_map_build.py weather 2026-04-05
  3 variables at each occupied cell: wind_speed_100m, shortwave_radiation, temperature_2m. A past day is fetched
  once (archive API, ERA5) and never again. Calls are counted (1 location ≤ 10 variables ≤ 14 days = 1 call) in
  data/enr_map/openmeteo_calls.json; the run stops at 3,000 calls a day and resumes the next day where it stopped.
  → data/enr_map/weather/<date>.json

Day (model, recalibration, routing)                               python scripts/enr_map_build.py day 2026-04-05
  Production model: the forecast tool's own physics (scripts/fcst_backtest.py: wind_lf generic power curve at
  100 m, solar_lf irradiance + cell temperature; reused, not rewritten) × the unit's MW.
  Recalibration: for each region and hour, coef = RTE éCO2mix regional actual ÷ Σ model; every unit of the region
  is multiplied by it, so the regional sum equals the actual (checked, gap < 0.5 %).
  Routing (V1 heuristic, not a physical flow): each substation's injection follows the shortest path (length) to
  the nearest 400 kV substation; a line's load = the injections that cross it (computed in the page from the tree).
  → data/enr_map/day/<date>.json  (compact arrays: load factors per unit and hour, regional actuals, prices)
"""
import csv
import heapq
import io
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fcst_backtest as FB  # noqa: E402  (wind_lf, solar_lf: the forecast tool's physics)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'enr_map')
CACHE = os.environ.get('PK_ENR_CACHE', os.path.join(ROOT, '.cache', 'enr_map'))
ODRE = 'https://odre.opendatasoft.com/api/explore/v2.1/catalog/datasets/'
GEO = 'https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/'
OM_ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive'
OM_FORECAST = 'https://api.open-meteo.com/v1/forecast'
OM_VARS = ('wind_speed_100m', 'shortwave_radiation', 'temperature_2m')
OM_DAILY_CAP = 3000
OM_BATCH = 50          # locations per request (each one still counts as a call)
CELL = 0.5             # weather cell, degrees
DOT = 0.1              # park dots, degrees
PARIS = ZoneInfo('Europe/Paris')
REGIONS = {'11': 'Île-de-France', '24': 'Centre-Val de Loire', '27': 'Bourgogne-Franche-Comté', '28': 'Normandie',
           '32': 'Hauts-de-France', '44': 'Grand Est', '52': 'Pays de la Loire', '53': 'Bretagne',
           '75': 'Nouvelle-Aquitaine', '76': 'Occitanie', '84': 'Auvergne-Rhône-Alpes', '93': "Provence-Alpes-Côte d'Azur"}
KV = {'400kV': 400, '225kV': 225, '150kV': 150, '90kV': 90, '63kV': 63, '45kV': 45}


def get(url, tries=4, raw=False):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'PowerKlock'}), timeout=180) as r:
                b = r.read()
            return b if raw else json.loads(b)
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                raise
            print('  retry', i + 1, e)
            time.sleep(5 * (i + 1))


def cached(name, url, raw=False):
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, name)
    if not os.path.exists(p):
        b = get(url, raw=True)
        with open(p, 'wb') as f:
            f.write(b)
    with open(p, 'rb') as f:
        b = f.read()
    return b if raw else json.loads(b)


def write(path, doc):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(doc, f, ensure_ascii=False, separators=(',', ':'))
    print(f'  wrote {os.path.relpath(path, ROOT)} ({os.path.getsize(path) / 1024:.0f} KB)')


def km(a, b):
    """equirectangular distance, km, between (lon, lat) points"""
    x = (a[0] - b[0]) * math.cos(math.radians((a[1] + b[1]) / 2)) * 111.32
    y = (a[1] - b[1]) * 110.57
    return math.hypot(x, y)


def centroids(name):
    """code → (lon, lat): mean of the outer ring's vertices (good enough for a commune or a département)"""
    out = {}
    for f in cached(name, GEO + name)['features']:
        g = f['geometry']
        if not g:
            continue
        ring = max((p[0] for p in (g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']])), key=len)
        out[f['properties']['code']] = (sum(c[0] for c in ring) / len(ring), sum(c[1] for c in ring) / len(ring), f['properties']['nom'])
    return out


def snap(v, step):
    return round(round(v / step) * step, 4)


# ───────────────────────────────────────── static ─────────────────────────────────────────
def static():
    com = centroids('communes-version-simplifiee.geojson')
    dep = centroids('departements-version-simplifiee.geojson')
    dep_by_name = {v[2].lower(): (v[0], v[1]) for v in dep.values()}
    sel = ('nominstallation,codeinseecommune,codeinseecommuneimplantation,coderegion,postesource,tensionraccordement,'
           'codefiliere,codetechnologie,puismaxinstallee,nbinstallations,datemiseenservice_date')
    q = urllib.parse.urlencode({'delimiter': ';', 'where': 'codefiliere in ("EOLIE","SOLAI")', 'select': sel})
    reg = list(csv.DictReader(io.StringIO(cached('registre.csv', ODRE + 'registre-national-installation-production-stockage-electricite-agrege/exports/csv?' + q, raw=True).decode('utf-8-sig')), delimiter=';'))
    postes = [f['properties'] for f in cached('postes.geojson', ODRE + 'postes-electriques-rte/exports/geojson')['features']]
    lines = [f['properties'] for f in cached('lignes_aer.geojson', ODRE + 'lignes-aeriennes-rte-nv/exports/geojson')['features']]
    lines += [f['properties'] for f in cached('lignes_sout.geojson', ODRE + 'lignes-souterraines-rte-nv/exports/geojson')['features']]
    print(f'registry rows {len(reg)}, substations {len(postes)}, line sections {len(lines)}')

    # installations → units (cell × region), park dots, substation links
    units, dots, links, pos_w = {}, defaultdict(lambda: [0.0, 0.0]), defaultdict(lambda: [0.0, 0.0]), defaultdict(list)
    skipped = defaultdict(float)
    code = {p['code_poste']: p for p in postes}
    pending = []
    for r in reg:
        mw = float(r['puismaxinstallee'] or 0) / 1000
        tech = 'w' if r['codefiliere'] == 'EOLIE' else 's'
        rc = r['coderegion']
        c = com.get(r['codeinseecommuneimplantation'] or r['codeinseecommune'])
        if rc not in REGIONS or not c or mw <= 0:
            skipped['outside mainland regions' if rc not in REGIONS else 'no commune'] += mw
            continue
        cell = (snap(c[0], CELL), snap(c[1], CELL), rc)
        u = units.setdefault(cell, {'w': 0.0, 's': 0.0, 'w_dated': {}, 's_dated': {}})
        u[tech] += mw
        m = (r['datemiseenservice_date'] or '')[:7]
        if m >= '2024-01':
            u[tech + '_dated'][m] = u[tech + '_dated'].get(m, 0.0) + mw
        dots[(snap(c[0], DOT), snap(c[1], DOT), tech)][0] += mw
        ps = r['postesource']
        if ps in code:
            links[(ps, cell)][0 if tech == 'w' else 1] += mw
            pos_w[ps].append((c[0], c[1], math.sqrt(mw)))
        else:   # small aggregated rows without a substation: the nearest one, below
            pending.append((c, tech, mw, cell))

    # substation positions: weighted centroid of its installations' communes, far outliers (> 40 km) dropped
    pos = {}
    for ps, pts in pos_w.items():
        if ps not in code:
            continue
        for _ in range(2):
            w = sum(p[2] for p in pts)
            c = (sum(p[0] * p[2] for p in pts) / w, sum(p[1] * p[2] for p in pts) / w)
            near = [p for p in pts if km(p, c) < 40]
            if not near or len(near) == len(pts):
                break
            pts = near
        pos[ps] = c
    anchored = set(pos)
    # installations without a substation: the nearest placed one (V1 rule of the brief)
    buck = defaultdict(list)
    for n, p in pos.items():
        buck[(int(p[0] * 2), int(p[1] * 2))].append(n)
    for c, tech, mw, cell in pending:
        bx, by = int(c[0] * 2), int(c[1] * 2)
        cand = [n for dx in (-1, 0, 1) for dy in (-1, 0, 1) for n in buck.get((bx + dx, by + dy), ())]
        if not cand:
            skipped[f'{tech}: no substation within ~50 km (in the model, not routed)'] += mw
            continue
        n = min(cand, key=lambda n: km(pos[n], c))
        links[(n, cell)][0 if tech == 'w' else 1] += mw
        skipped[f'{tech}: no substation in the registry, nearest one used'] += mw

    # the graph: line code = A(5) + circuit + B(5)
    edges = {}
    for ln in lines:
        kv = KV.get(ln['tension'])
        cl = ln['code_ligne'] or ''
        a, b = cl[:5], cl[-5:]
        if not kv or a == b or a not in code or b not in code or (ln.get('etat') or '').upper().startswith('HORS'):
            continue
        k = tuple(sorted((a, b)))
        edges[k] = max(edges.get(k, 0), kv)
    nb = defaultdict(set)
    for a, b in edges:
        nb[a].add(b)
        nb[b].add(a)
    nodes = set(nb)
    # the others: seeded at their département, then the mean of their neighbours (anchored ones never move)
    for n in nodes - anchored:
        d = dep_by_name.get((code[n].get('departement') or '').lower())
        if d:
            pos[n] = d
    for _ in range(60):
        for n in nodes - anchored:
            ps = [pos[m] for m in nb[n] if m in pos]
            if ps:
                pos[n] = (sum(p[0] for p in ps) / len(ps), sum(p[1] for p in ps) / len(ps))
    nodes = {n for n in nodes if n in pos}
    nodes |= {p for p in anchored}
    kv_of = {n: KV.get(code[n]['tension'], 63) for n in nodes}

    # routing tree: multi-source Dijkstra from every 400 kV substation, edge length = schematic km
    dist, parent = {}, {}
    hq = [(0.0, n, '') for n in nodes if kv_of[n] == 400]
    while hq:
        d, n, p = heapq.heappop(hq)
        if n in dist:
            continue
        dist[n], parent[n] = d, p or None
        for m in nb.get(n, ()):
            if m in nodes and m not in dist:
                heapq.heappush(hq, (d + km(pos[n], pos[m]), m, n))

    # outputs (indices instead of codes)
    nlist = sorted(nodes, key=lambda n: -dist.get(n, -1))   # farthest first: children before parents
    idx = {n: i for i, n in enumerate(nlist)}
    elist = sorted((k for k in edges if k[0] in idx and k[1] in idx), key=lambda k: edges[k])
    eidx = {k: i for i, k in enumerate(elist)}
    up = []
    for n in nlist:
        p = parent.get(n)
        up.append([idx[p], eidx[tuple(sorted((n, p)))]] if p else [-1, -1])
    ulist = sorted(units)
    uidx = {u: i for i, u in enumerate(ulist)}
    link_out = [[idx[ps], uidx[cell], round(v[0], 2), round(v[1], 2)] for (ps, cell), v in links.items() if ps in idx]
    routed = sum(v[0] + v[1] for (ps, _), v in links.items() if ps in idx and ps in dist)
    total = sum(u['w'] + u['s'] for u in units.values())

    write(os.path.join(OUT, 'grid.json'), {
        'note': 'SCHEMATIC network: RTE topology (ODRÉ line codes), substations placed from the registry, straight lines. '
                'RTE no longer publishes coordinates (public security). Not real routes, not physical flows.',
        'source': 'ODRÉ: RTE substations and lines, national registry of installations (Etalab 2.0); IGN Admin Express via france-geojson',
        'nodes': ['code', 'name', 'kV', 'lon', 'lat', 'anchored'],
        'n': [[n, code[n]['nom_poste'], kv_of[n], round(pos[n][0], 4), round(pos[n][1], 4), int(n in anchored)] for n in nlist],
        'edges': ['a', 'b', 'kV'],
        'e': [[idx[a], idx[b], edges[(a, b)]] for a, b in elist],
        'tree': 'per node [parent node, edge to parent], -1 at a 400 kV root or an islanded node; nodes listed children first',
        'up': up,
        'links': ['node', 'unit', 'windMW', 'solarMW'],
        'l': link_out,
    })
    write(os.path.join(OUT, 'fleet.json'), {
        'source': 'ODRÉ national registry of installations (Etalab 2.0), aggregated',
        'cell': CELL, 'dot': DOT,
        'units': ['lon', 'lat', 'region', 'windMW', 'solarMW'],
        'u': [[c[0], c[1], c[2], round(units[c]['w'], 2), round(units[c]['s'], 2)] for c in ulist],
        'dated': 'per unit, MW commissioned by month since 2024 [wind, solar]: the day build takes out the months after the day',
        'udated': [[{m: round(v, 2) for m, v in sorted(units[c]['w_dated'].items())}, {m: round(v, 2) for m, v in sorted(units[c]['s_dated'].items())}] for c in ulist],
        'dots': ['lon', 'lat', 'tech', 'MW'],
        'd': [[k[0], k[1], k[2], round(v[0], 2)] for k, v in sorted(dots.items()) if v[0] >= 0.05],
    })
    # region outlines for the background (mainland, coordinates at 0.01°, repeated points dropped)
    regs = []
    for f in cached('regions-version-simplifiee.geojson', GEO + 'regions-version-simplifiee.geojson')['features']:
        if f['properties']['code'] not in REGIONS:
            continue
        g = f['geometry']
        rings = []
        for poly in (g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]):
            ring = []
            for x, y in poly[0]:
                pt = [round(x, 2), round(y, 2)]
                if not ring or ring[-1] != pt:
                    ring.append(pt)
            if len(ring) > 8:
                rings.append(ring)
        regs.append([f['properties']['code'], rings])
    write(os.path.join(OUT, 'regions.json'), {'source': 'IGN Admin Express via france-geojson (Licence Ouverte)', 'r': regs})
    cells = {(c[0], c[1]) for c in ulist}
    print(f'units (cell × region) {len(ulist)}, occupied weather cells {len(cells)}, park dots {len(dots)}')
    print(f'substations: {len(anchored)} placed from the registry, {len(nodes) - len(anchored)} from their neighbours; '
          f'edges {len(elist)}; reached from a 400 kV substation {len(dist)} / {len(nodes)}')
    print(f'MW mainland {total:.0f}, routed to a 400 kV substation {routed:.0f} ({routed / total:.1%})')
    for k, v in skipped.items():
        print(f'  not mapped: {k}: {v:.0f} MW')


# ───────────────────────────────────────── weather ─────────────────────────────────────────
def quota_load():
    p = os.path.join(OUT, 'openmeteo_calls.json')
    q = json.load(open(p)) if os.path.exists(p) else {}
    return p, q


def weather(day):
    fleet = json.load(open(os.path.join(OUT, 'fleet.json')))
    cells = sorted({(u[0], u[1]) for u in fleet['u']})
    path = os.path.join(OUT, 'weather', f'{day}.json')
    doc = json.load(open(path)) if os.path.exists(path) else {'date': day, 'vars': list(OM_VARS), 'cells': {}}
    todo = [c for c in cells if f'{c[0]},{c[1]}' not in doc['cells']]
    qp, q = quota_load()
    today = datetime.now(timezone.utc).date().isoformat()
    used = q.get(today, 0)
    d0 = date.fromisoformat(day)
    past = d0 < datetime.now(PARIS).date() - timedelta(days=5)
    days = 2   # the day and the next midnight (radiation is the mean of the preceding hour)
    weight = max(1.0, len(OM_VARS) / 10) * max(1.0, days / 14)
    print(f'Open-Meteo: {len(cells)} cells, {len(todo)} to fetch, {weight:g} call each; used today {used:g} / {OM_DAILY_CAP}')
    for i in range(0, len(todo), OM_BATCH):
        batch = todo[i:i + OM_BATCH]
        if used + len(batch) * weight > OM_DAILY_CAP:
            print(f'  daily cap reached ({used:g}): stopping, {len(todo) - i} cells left for tomorrow')
            break
        params = {'latitude': ','.join(str(c[1]) for c in batch), 'longitude': ','.join(str(c[0]) for c in batch),
                  'hourly': ','.join(OM_VARS), 'wind_speed_unit': 'ms', 'timezone': 'Europe/Paris',
                  'start_date': day, 'end_date': (d0 + timedelta(days=1)).isoformat()}
        res = get((OM_ARCHIVE if past else OM_FORECAST) + '?' + urllib.parse.urlencode(params))
        res = res if isinstance(res, list) else [res]
        used += len(batch) * weight
        q[today] = used
        for c, r in zip(batch, res):
            h = r['hourly']
            doc['cells'][f'{c[0]},{c[1]}'] = [h[v][:25] for v in OM_VARS]
        write(path, doc)
        with open(qp, 'w') as f:
            json.dump(q, f)
    print(f'Open-Meteo calls today: {used:g} (cap {OM_DAILY_CAP}); cells done {len(doc["cells"])} / {len(cells)}')


# ───────────────────────────────────────── day ─────────────────────────────────────────
def actuals(day):
    url = (ODRE + 'eco2mix-regional-cons-def/exports/json?' +
           urllib.parse.urlencode({'where': f'date="{day}"', 'select': 'code_insee_region,date_heure,eolien,solaire'}))
    rows = cached(f'eco2mix_regional_{day}.json', url)
    if not rows:
        url = url.replace('eco2mix-regional-cons-def', 'eco2mix-regional-tr')
        rows = cached(f'eco2mix_regional_tr_{day}.json', url)
    acc = {r: {'w': [[0, 0] for _ in range(24)], 's': [[0, 0] for _ in range(24)]} for r in REGIONS}
    for r in rows:
        t = datetime.fromisoformat(r['date_heure']).astimezone(PARIS)
        if t.date().isoformat() != day or r['code_insee_region'] not in acc:
            continue
        for k, f in (('w', 'eolien'), ('s', 'solaire')):
            v = r.get(f)
            if v not in (None, ''):
                a = acc[r['code_insee_region']][k][t.hour]
                a[0] += max(0.0, float(v))
                a[1] += 1
    return {r: {k: [a[0] / a[1] if a[1] else 0.0 for a in v[k]] for k in v} for r, v in acc.items()}


def build_day(day):
    fleet = json.load(open(os.path.join(OUT, 'fleet.json')))
    wx = json.load(open(os.path.join(OUT, 'weather', f'{day}.json')))['cells']
    act = actuals(day)
    units = fleet['u']
    # the fleet on that day: MW commissioned after it is taken out
    mw = []
    for i, u in enumerate(units):
        w = u[3] - sum(m for d, m in fleet['udated'][i][0].items() if d > day[:7])
        s = u[4] - sum(m for d, m in fleet['udated'][i][1].items() if d > day[:7])
        mw.append((max(0.0, w), max(0.0, s)))
    model = []
    for u in units:
        ws, ghi, t2 = wx[f'{u[0]},{u[1]}']
        # hour h covers h..h+1: wind at h and h+1 averaged, radiation is the preceding-hour mean labelled h+1
        lw = [FB.wind_lf((ws[h] + ws[h + 1]) / 2) or 0.0 for h in range(24)]
        ls = [FB.solar_lf(ghi[h + 1], (t2[h] + t2[h + 1]) / 2) or 0.0 for h in range(24)]
        model.append((lw, ls))
    lf = {'w': [[0.0] * 24 for _ in units], 's': [[0.0] * 24 for _ in units]}
    checks, coefs = [], {}
    for rc in REGIONS:
        ui = [i for i, u in enumerate(units) if u[2] == rc]
        for k, j in (('w', 0), ('s', 1)):
            cap = sum(mw[i][j] for i in ui)
            coefs[(rc, k)] = []
            for h in range(24):
                real = act[rc][k][h]
                tot = sum(mw[i][j] * model[i][j][h] for i in ui)
                if tot > 1e-6:
                    c = real / tot
                    for i in ui:
                        lf[k][i][h] = model[i][j][h] * c
                    # no unit above its MW: the excess goes to the region's other units, in proportion to their
                    # headroom × model output (the regional sum stays exact)
                    for _ in range(200):
                        over = sum(mw[i][j] * (lf[k][i][h] - 1) for i in ui if lf[k][i][h] > 1)
                        if over < 1e-6:
                            break
                        free = [i for i in ui if lf[k][i][h] < 1 and mw[i][j] > 0]
                        wgt = {i: mw[i][j] * (1 - lf[k][i][h]) * (model[i][j][h] + 0.05) for i in free}
                        sw = sum(wgt.values())
                        if sw < 1e-9:
                            break
                        for i in ui:
                            lf[k][i][h] = min(lf[k][i][h], 1.0)
                        for i in free:
                            lf[k][i][h] += over * wgt[i] / sw / mw[i][j]
                elif cap > 0:   # the model says zero, the TSO a little: spread it by MW
                    c = None
                    for i in ui:
                        lf[k][i][h] = real / cap
                else:
                    c = None
                coefs[(rc, k)].append(c)
                back = sum(mw[i][j] * lf[k][i][h] for i in ui)
                checks.append(abs(back - real) / max(real, 1.0))
    for k, j in (('w', 0), ('s', 1)):   # a unit without MW of this technology carries no load factor
        for i in range(len(units)):
            if mw[i][j] <= 0:
                lf[k][i] = [0.0] * 24
    worst = max(checks)
    print(f'recalibration check: worst gap model vs éCO2mix regional {worst:.2e} (< 0.5 % required)')
    assert worst < 0.005
    allc = [c for v in coefs.values() for c in v if c is not None]
    print(f'coef median {sorted(allc)[len(allc) // 2]:.2f}, min {min(allc):.2f}, max {max(allc):.2f}; '
          f'max unit load factor wind {max(max(r) for r in lf["w"]):.2f}, solar {max(max(r) for r in lf["s"]):.2f}')
    daily = json.load(open(os.path.join(ROOT, 'data', 'history', 'daily', f'{day}.json')))['zones']['FR']
    q = daily['hourly']
    doc = {
        'date': day, 'tz': 'Europe/Paris',
        'label': 'injection EnR modélisée, recalée sur éCO2mix régional',
        'sources': ['RTE éCO2mix régional (ODRÉ, Etalab 2.0)', 'Weather data by Open-Meteo.com (CC BY 4.0)',
                    'ODRÉ registre national des installations (Etalab 2.0)', 'Prix day-ahead France: PowerKlock (EPEX SPOT via Energy-Charts)'],
        'mw': [[round(a, 2), round(b, 2)] for a, b in mw],
        'lfw': [[round(v, 5) for v in r] for r in lf['w']],
        'lfs': [[round(v, 5) for v in r] for r in lf['s']],
        'regions': {rc: {'name': REGIONS[rc], 'w': [round(v) for v in act[rc]['w']], 's': [round(v) for v in act[rc]['s']]} for rc in REGIONS},
        'price': {'avg': daily['avg'], 'min': daily['min'], 'max': daily['max'], 'negH': daily['negH'], 'qh': q},
    }
    # the same check on what the page reads (5-decimal load factors): gap in % of the actual, over 10 MW actuals
    gaps = []
    for rc in REGIONS:
        ui = [i for i, u in enumerate(units) if u[2] == rc]
        for k, j, key in (('w', 0, 'lfw'), ('s', 1, 'lfs')):
            for h in range(24):
                real = act[rc][k][h]
                if real >= 10:
                    gaps.append(abs(sum(doc['mw'][i][j] * doc[key][i][h] for i in ui) - real) / real)
    print(f'check on the published file: worst gap {max(gaps):.3%} over {len(gaps)} region-hours (< 0.5 % required)')
    assert max(gaps) < 0.005
    doc['check'] = {'worstGapPct': round(max(gaps) * 100, 3), 'regionHours': len(gaps)}
    write(os.path.join(OUT, 'day', f'{day}.json'), doc)
    nat = [sum(act[r]['w'][h] + act[r]['s'][h] for r in REGIONS) for h in range(24)]
    print(f'national wind + solar actual: peak {max(nat):.0f} MW at {nat.index(max(nat))}h')


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'static':
        static()
    elif cmd == 'weather':
        weather(sys.argv[2])
    elif cmd == 'day':
        build_day(sys.argv[2])
    else:
        print(__doc__)
