#!/usr/bin/env python3
"""Grid map mockup, step 2: estimated physical flows on the RTE grid, hour by hour (DC power flow).

Every substation of data/enr_map/grid.json gets, for each hour of the day, what is produced and consumed there:
  - wind and solar: the recalibrated model of the day file (data/enr_map/day/<day>.json);
  - nuclear, hydro, thermal, bioenergy, batteries, pumping: RTE's regional éCO2mix for that hour, shared between the
    region's plants of that technology in the national registry (by unit actual generation, ENTSO-E A73, when the
    one-off file data/enr_map/raw/units_<day>.json is there; by installed capacity otherwise);
  - consumption: RTE's regional éCO2mix for that hour, shared between substations by the 2025 consumption of each
    intercommunality (Agence ORE, ODRÉ), placed on its three nearest substations;
  - borders: physical flows per neighbour (Energy-Charts), rescaled to RTE's national exchange balance, at the
    substations of the cross-border lines.
Each region then balances to RTE's published physical exchange of the region. A DC power flow (reactance from the real
length of each line and a typical value per voltage) gives the flow on every line; proportional sharing (flow tracing)
gives the share of wind and of solar in each flow. Validation against the hourly reference flows that RTE declares in
the Core flow-based coupling (JAO publication tool) for its ten published 400 kV lines.

    python scripts/enr_map_flow.py 2026-04-05   → data/enr_map/day/<day>_flow.json
"""
import csv
import heapq
import json
import math
import os
import re
import sys
import urllib.parse
from collections import defaultdict
from datetime import datetime, timedelta

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import splu

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import enr_map_build as M  # noqa: E402  (paths, cache, regions, distances)

OHM_KM = {400: 0.31, 225: 0.40, 150: 0.40, 90: 0.40, 63: 0.40, 45: 0.40}   # overhead line, typical reactance per km
OHM_KM_CABLE = 0.15                                                       # underground (no route in the overhead file)
RATING = {400: 2600, 225: 600, 150: 300, 90: 130, 63: 90, 45: 60}         # typical MW per circuit (loading indicator)
TECH = {'NUCLE': 'nuc', 'HYDLQ': 'hyd', 'THERM': 'the', 'BIOEN': 'bio', 'STOCK': 'bat', 'MARIN': 'the', 'GEOTH': 'the', 'AUTRE': 'the'}
ECO = {'nuc': 'nucleaire', 'hyd': 'hydraulique', 'the': 'thermique', 'bio': 'bioenergies', 'pum': 'pompage',
       'cons': 'consommation', 'ech': 'ech_physiques', 'bst': 'stockage_batterie', 'bds': 'destockage_batterie'}
# substations of the cross-border lines, by neighbour (names as RTE writes them)
BORDER = {'Belgium': ['AVELI', 'MASTA', 'LONNY', 'CHOO2', 'MOULA'], 'Germany': ['MUHLB', 'SSAVO'],
          'Switzerland': ['SIERE', 'B.TOL', 'GEN.P', 'CORNI', 'MAMBE'], 'Italy': ['ALBER', 'VLARO'],
          'Spain': ['BAIXA', 'ARGIA', 'CANTE'], 'United Kingdom': ['MANDA', 'TOURB']}
# JAO Core: RTE's internal 400 kV lines (published names) → substation codes of grid.json
JAO = {'AVELIN-GAVRELLE': ('AVELI', 'GAVRE'), 'AVELIN-MASTAING': ('AVELI', 'MASTA'), 'AVELIN - MASTAING': ('AVELI', 'MASTA'),
       'CREYS - GENISSIAT-POSTE': ('CREYS', 'GEN.P'), 'CREYS-GENISSIAT-POSTE': ('CREYS', 'GEN.P'),
       'CREYS-ST-VULBAS-OUEST': ('CREYS', 'SSV.O'), 'FRASNE - GENISSIAT': ('FRASN', 'GEN.P'),
       'FAUX-FRESNAY-MERY-SUR-SEINE': ('F.FRE', 'M.SEI')}


def hourly(rows, day):
    """éCO2mix regional half-hours (UTC) → {region: {field: [24 Paris-hour means]}}"""
    acc = defaultdict(lambda: defaultdict(lambda: [[0.0, 0] for _ in range(24)]))
    for r in rows:
        t = datetime.fromisoformat(r['date_heure']).astimezone(M.PARIS)
        if t.date().isoformat() != day:
            continue
        for k, f in ECO.items():
            v = r.get(f)
            if v not in (None, '', '-', 'ND'):
                a = acc[r['code_insee_region']][k][t.hour]
                a[0] += float(v)
                a[1] += 1
    return {reg: {k: M.fill_gaps(v) for k, v in d.items()} for reg, d in acc.items()}


def eco_rows(name, kind, q, day):
    """éCO2mix rows for one day: consolidated data where published, else the real-time dataset (recent months)"""
    rows = M.cached(f'{name}_{day}.json', M.ODRE + f'eco2mix-{kind}-cons-def/exports/json?' + q)
    if not any(r.get('date_heure', '')[:10] in (day, (datetime.fromisoformat(day) - timedelta(days=1)).date().isoformat()) and
               r.get('consommation') not in (None, '') for r in rows):
        rows = M.cached(f'{name}_tr_{day}.json', M.ODRE + f'eco2mix-{kind}-tr/exports/json?' + q)
    return rows


def norm(s):
    return re.sub(r'[^A-Z0-9]+', ' ', s.upper()).strip()


def main(day):
    G = json.load(open(os.path.join(M.OUT, 'grid.json')))
    F = json.load(open(os.path.join(M.OUT, 'fleet.json')))
    D = json.load(open(os.path.join(M.OUT, 'day', f'{day}.json')))
    nodes, edges = G['n'], [list(x) for x in G['e']]
    N, E0 = len(nodes), len(edges)
    idx0 = {x[0]: i for i, x in enumerate(nodes)}
    # circuits: an overhead line often carries two (up to five) circuits on the same towers, and cities are fed by
    # several underground cables; RTE's line files list them (code_ligne, identification_2…5), live ones only. Each drawn edge stands for all the circuits between its two substations;
    # circuits between substations with no drawn edge are added, undrawn.
    pair_codes = defaultdict(set)
    feats = (M.cached('lignes_aer.geojson', M.ODRE + 'lignes-aeriennes-rte-nv/exports/geojson')['features']
             + M.cached('lignes_sout.geojson', M.ODRE + 'lignes-souterraines-rte-nv/exports/geojson')['features'])
    for ft in feats:
        pp = ft['properties']
        if pp.get('etat') != 'EN EXPLOITATION' or pp.get('tension') == 'HORS TENSION':
            continue
        for k in ('code_ligne', 'identification_2', 'identification_3', 'identification_4', 'identification_5'):
            c = (pp.get(k) or '').strip()
            a, b = idx0.get(c[:5]), idx0.get(c[-5:])
            if len(c) >= 10 and a is not None and b is not None and a != b:
                pair_codes[frozenset((a, b))].add(c)
    ge = defaultdict(int)
    for a, b, _ in edges:
        ge[frozenset((a, b))] += 1
    CODEKV = {'7': 400, '6': 225, '5': 150, '4': 90, '3': 63, '2': 45}
    for pr, cs in pair_codes.items():
        if pr not in ge:
            a, b = sorted(pr)
            c = sorted(cs)[0]
            edges.append([a, b, CODEKV.get(c[6:7], min(nodes[a][2], nodes[b][2]))])
    circ = np.array([max(1.0, len(pair_codes.get(frozenset((a, b)), ())) / ge[frozenset((a, b))]) if i < E0 else
                     float(len(pair_codes[frozenset((a, b))])) for i, (a, b, _) in enumerate(edges)])
    E = len(edges)
    idx = {x[0]: i for i, x in enumerate(nodes)}
    pos = np.array([[x[3], x[4]] for x in nodes])
    kv = np.array([x[2] for x in nodes])

    def nearest(lon, lat, k=1, maxkv=400, minkv=0, ok=None):
        d = (pos[:, 0] - lon) ** 2 * math.cos(math.radians(46.5)) ** 2 + (pos[:, 1] - lat) ** 2
        d = np.where((kv <= maxkv) & (kv >= minkv) & (True if ok is None else ok), d, np.inf)
        o = np.argsort(d)[:k]
        return o, np.sqrt(d[o]) * 111

    # ── network ──
    def length(e):
        secs = [s for s in G['g'][e] if len(s) >= 4] if e < E0 else []
        if secs:
            tot = 0.0
            for g in secs:
                p = [(g[i] / 1000, g[i + 1] / 1000) for i in range(0, len(g), 2)]
                tot += sum(M.km(p[i], p[i + 1]) for i in range(len(p) - 1))
            return tot, True
        a, b = edges[e][0], edges[e][1]
        return 1.15 * M.km(tuple(pos[a]), tuple(pos[b])), False
    LEN, OVER = zip(*(length(e) for e in range(E)))
    ekv = np.array([k for _, _, k in edges])
    # Two layers, as RTE runs them: the 400/225/150 kV grid is meshed (DC power flow); the 63/90 kV grid is run in
    # radial feeders from its 225 kV substations (open points in the meshes), so each substation below 150 kV
    # reaches the backbone by its shortest path and its lines carry what is fed in downstream.
    bb = kv >= 150
    bbe = np.array([k >= 150 and bb[a] and bb[b] for a, b, k in edges])
    ea = [edges[e][0] for e in range(E) if bbe[e]]
    eb = [edges[e][1] for e in range(E) if bbe[e]]
    eid = [e for e in range(E) if bbe[e]]
    xl = [(OHM_KM.get(ekv[e], 0.4) if OVER[e] else OHM_KM_CABLE) * max(LEN[e], 0.5) / (ekv[e] ** 2 / 100) / circ[e] for e in eid]
    # backbone islands (lines missing from the published files: recent, underground, transformers): joined to the
    # nearest substation of the main backbone by a virtual link (not drawn, not counted)
    ncomp, comp = connected_components(coo_matrix((np.ones(len(ea)), (ea, eb)), shape=(N, N)), directed=False)
    sizes = np.bincount(comp[bb], minlength=ncomp)
    main_c = int(np.argmax(sizes))
    in_main = bb & (comp == main_c)
    virtual = 0
    for c in set(comp[bb].tolist()) - {main_c}:
        mem = np.where(bb & (comp == c))[0]
        top = mem[np.argmax(kv[mem])]
        d = (pos[:, 0] - pos[top, 0]) ** 2 * 0.47 + (pos[:, 1] - pos[top, 1]) ** 2
        d = np.where(in_main & (kv >= kv[top]), d, np.inf)
        j = int(np.argmin(d))
        ea.append(int(top))
        eb.append(j)
        eid.append(-1)
        k = int(min(kv[top], kv[j]))
        xl.append(OHM_KM_CABLE * max(5.0, np.sqrt(d[j]) * 111) / (k * k / 100))
        virtual += 1
    EA, EB, X, EID = np.array(ea), np.array(eb), np.array(xl), np.array(eid)
    bvec = 1 / X
    Bm = coo_matrix((np.concatenate([bvec, bvec, -bvec, -bvec]),
                     (np.concatenate([EA, EB, EA, EB]), np.concatenate([EA, EB, EB, EA]))), shape=(N, N)).tocsc()
    BBN = np.where(bb)[0]
    slack_node = int(BBN[np.argmax(kv[BBN])])
    keep = np.array([i for i in BBN if i != slack_node])
    lu = splu(Bm[keep][:, keep].tocsc())
    # radial feeders: multi-source Dijkstra from the backbone over the lines below 150 kV
    adj = defaultdict(list)
    for e, (a, b, k) in enumerate(edges):
        if not bbe[e]:
            adj[a].append((b, e))
            adj[b].append((a, e))
    dist = np.full(N, np.inf)
    par = np.full(N, -1)
    pare = np.full(N, -1)
    hq = [(0.0, int(i)) for i in BBN]
    for _, i in hq:
        dist[i] = 0
    heapq.heapify(hq)
    while hq:
        dd, v = heapq.heappop(hq)
        if dd > dist[v]:
            continue
        for w, e in adj[v]:
            nd = dd + LEN[e]
            if nd < dist[w] and not bb[w]:
                dist[w], par[w], pare[w] = nd, v, e
                heapq.heappush(hq, (nd, w))
    radial_virtual = 0
    for v in np.where(~bb & ~np.isfinite(dist))[0]:     # feeders with no line to the backbone in the files
        d = (pos[:, 0] - pos[v, 0]) ** 2 * 0.47 + (pos[:, 1] - pos[v, 1]) ** 2
        d = np.where(in_main, d, np.inf)
        par[v], pare[v], dist[v] = int(np.argmin(d)), -1, 1e9
        radial_virtual += 1
    feed_order = [int(v) for v in np.argsort(-dist) if not bb[v]]       # farthest first
    deg = np.bincount(np.array([x[0] for x in edges] + [x[1] for x in edges]), minlength=N)

    # ── data ──
    q = urllib.parse.urlencode({'where': f'date="{day}"', 'select': ','.join(['code_insee_region', 'date_heure'] + list(ECO.values()))})
    eco = hourly(eco_rows('eco2mix_full', 'regional', q, day), day)
    q = urllib.parse.urlencode({'where': "annee=date'2025'", 'select': 'code_epci,code_regions,e_consototale,centroid'})
    epci = [x for x in M.cached('conso_epci_2025.json', M.ODRE + 'conso-epci-annuelle/exports/json?' + q)
            if x.get('centroid') and x.get('e_consototale') and x.get('code_regions') in M.REGIONS]
    q = urllib.parse.urlencode({'delimiter': ';', 'where': 'codefiliere in ("NUCLE","HYDLQ","THERM","BIOEN","STOCK","MARIN","GEOTH","AUTRE")',
                                'select': 'nominstallation,codeinseecommune,coderegion,postesource,codefiliere,technologie,puismaxinstallee'})
    reg = list(csv.DictReader(M.cached('registre_autres.csv', M.ODRE + 'registre-national-installation-production-stockage-electricite-agrege/exports/csv?' + q,
                                       raw=True).decode('utf-8-sig').splitlines(), delimiter=';'))
    d0 = datetime.fromisoformat(day).replace(tzinfo=M.PARIS)
    q = urllib.parse.urlencode({'country': 'fr', 'start': d0.isoformat(), 'end': (d0 + timedelta(days=1, minutes=-1)).isoformat()})
    cb = M.cached(f'cbpf_{day}.json', 'https://api.energy-charts.info/cbpf?' + q)
    com = M.centroids('communes-version-simplifiee.geojson')

    # region of each substation: the nearest intercommunality's
    ep = np.array([[x['centroid']['lon'], x['centroid']['lat']] for x in epci])
    ep_reg = [x['code_regions'] for x in epci]
    node_reg = []
    for i in range(N):
        d = (ep[:, 0] - pos[i, 0]) ** 2 * 0.47 + (ep[:, 1] - pos[i, 1]) ** 2
        node_reg.append(ep_reg[int(np.argmin(d))])

    # consumption keys: each intercommunality on its nearest distribution substations (63 to 225 kV; not customer,
    # power-plant or tap substations), more of them for a large one (one per 150 GWh a year, 3 to 40), inverse distance
    feeder = np.array([not (x[0].startswith('Z') or any(w in x[1] for w in ('CLIENT', 'CENTRALE', 'PIQUAGE'))) for x in nodes])
    load_key = np.zeros(N)
    for x in epci:
        k = int(min(40, max(3, round(x['e_consototale'] / 150_000))))
        o, dk = nearest(x['centroid']['lon'], x['centroid']['lat'], k, 225, 45, feeder)
        w = 1 / np.maximum(dk, 3.0)
        load_key[o] += x['e_consototale'] * w / w.sum()
    reg_nodes = defaultdict(list)
    for i, r in enumerate(node_reg):
        reg_nodes[r].append(i)

    # conventional plants → substations, keys per region and technology
    units = {}
    up = os.path.join(M.OUT, 'raw', f'units_{day}.json')
    if os.path.exists(up):
        units = json.load(open(up))['units']
    key = defaultdict(lambda: np.zeros(N))      # (region, tech) → capacity per node
    plant_rows = defaultdict(list)              # (region, tech) → [(node, MW, name)]
    placed_by_town = defaultdict(float)
    for x in reg:
        t = TECH.get(x['codefiliere'])
        mw = float(x['puismaxinstallee'] or 0) / 1000
        if not t or mw <= 0:
            continue
        if x['codefiliere'] == 'HYDLQ' and x['technologie'] == 'Pompage turbinage':
            t2 = ['hyd', 'pum']
        else:
            t2 = [t]
        n = idx.get((x['postesource'] or '').strip())
        if n is None or (mw >= 300 and kv[n] < 400):
            # substation not in the published files: the nearest one of a voltage that can take the plant
            c = com.get(x['codeinseecommune'])
            if not c:
                continue
            n = int(nearest(c[0], c[1], 1, 400, 400 if mw >= 300 else (225 if mw >= 30 else 0))[0][0])
            placed_by_town[x['codefiliere']] += mw
        r = x['coderegion'] if x['coderegion'] in M.REGIONS else node_reg[n]
        for tt in t2:
            key[(r, tt)][n] += mw
            plant_rows[(r, tt)].append((n, mw, x['nominstallation']))

    # unit actual generation (A73) where available: the key of a plant becomes its actual output of the hour
    unit_key = {}
    PSR = {'B14': 'nuc', 'B04': 'the', 'B05': 'the', 'B06': 'the', 'B10': 'hyd', 'B11': 'hyd', 'B12': 'hyd', 'B01': 'bio'}
    if units:
        cand = []
        for (r, t), rows in plant_rows.items():
            for n, mw, nm in rows:
                cand.append((norm(nm), r, n, t, mw))
        cand.sort(key=lambda c: -c[4])           # the largest plant of that name and technology first
        matched, miss = 0, []
        for uname, (psr, mw24) in units.items():
            t = PSR.get(psr)
            if not t:
                continue
            u = norm(uname)
            m = re.match(r'(.*?)\s*(\d+)$', u)
            site = (m.group(1) if m else u).replace('ST ', 'SAINT ').split()
            words = [w for w in site if len(w) > 2 and w not in ('SAINT', 'LES', 'DES')] or site
            hit = None
            for nm, r, n, tc, _ in cand:
                nm2 = nm.replace(' ST ', ' SAINT ')
                if tc == t and all(w in nm2 for w in words):
                    hit = (r, n)
                    break
            if hit is None:
                miss.append(uname)
                continue
            r, n = hit
            uk = unit_key.setdefault((r, t), [np.zeros(N) for _ in range(24)])
            for h in range(24):
                uk[h][n] += max(0.0, mw24[h] or 0.0)
            matched += 1
        print(f'A73 units matched: {matched} / {len(units)}; not matched: {miss[:12]}')
    print('plants placed by their town (MW):', {k: round(v) for k, v in placed_by_town.items()})

    # wind and solar at each substation, per hour (as the mockup computes them)
    scale = [[(D['mw'][i][0] / u[3]) if u[3] else 0, (D['mw'][i][1] / u[4]) if u[4] else 0] for i, u in enumerate(F['u'])]
    W, S = np.zeros((24, N)), np.zeros((24, N))
    for n, u, w, s in G['l']:
        for h in range(24):
            W[h, n] += w * scale[u][0] * D['lfw'][u][h]
            S[h, n] += s * scale[u][1] * D['lfs'][u][h]

    # borders, per hour: Energy-Charts physical flows (GW, + import), rescaled to RTE's national balance
    bord = {}
    for c in cb['countries']:
        if c['name'] in BORDER:
            v = [x if x is not None else 0.0 for x in c['data']]
            bord[c['name']] = [1000 * sum(v[4 * h:4 * h + 4]) / 4 for h in range(24)]
    # carbon: RTE's éCO2mix factors (g/kWh: gas 429, coal 986, oil 777, waste 494, others 0), the national hourly mix of
    # thermal (gas, coal, oil) and of bioenergy (waste share) applied to each region's thermal and bioenergy output
    q = urllib.parse.urlencode({'where': f'date="{day}"'})
    nat = [r for r in eco_rows('eco2mix_nat', 'national', q, day)
           if r.get('gaz') not in (None, '') and datetime.fromisoformat(r['date_heure']).astimezone(M.PARIS).date().isoformat() == day]
    CO2 = {'the': [0.0] * 24, 'bio': [0.0] * 24}
    rte_co2, nat_n = [0.0] * 24, [0] * 24
    for r in nat:
        h = datetime.fromisoformat(r['date_heure']).astimezone(M.PARIS).hour
        g = lambda k: float(r.get(k) if r.get(k) not in (None, '', '-', 'ND') else 0)  # noqa: E731
        th = g('gaz') + g('charbon') + g('fioul')
        CO2['the'][h] += (g('gaz') * 429 + g('charbon') * 986 + g('fioul') * 777) / th if th else 429
        CO2['bio'][h] += g('bioenergies_dechets') * 494 / g('bioenergies') if g('bioenergies') else 0
        rte_co2[h] += g('taux_co2')
        nat_n[h] += 1
    for h in range(24):
        n = max(1, nat_n[h])
        CO2['the'][h] /= n
        CO2['bio'][h] /= n
        rte_co2[h] = round(rte_co2[h] / n, 1)
    out_ci, ci_nat, out_cn, load_sum = [], [], [], None
    nat_ech = [sum(eco[r]['ech'][h] for r in M.REGIONS if r in eco) for h in range(24)]

    rating = np.array([RATING.get(k, 100) for _, _, k in edges], dtype=float) * circ
    # a plant's own connection (its substation hangs on one line in the published files): rated for the plant
    cap = sum(v for (r, t), v in key.items() if t != 'pum')
    for e, (a, b, k) in enumerate(edges):
        for n in (a, b):
            if deg[n] == 1 and cap[n] > 0:
                rating[e] = max(rating[e], 1.1 * cap[n])
    out_f, out_w, out_s, bal, worst = [], [], [], [], 0.0
    xb = {c: {'n': [idx[x] for x in codes if x in idx], 'mw': []} for c, codes in BORDER.items()}
    for h in range(24):
        gen = W[h] + S[h]
        other = np.zeros(N)
        co2 = np.zeros(N)              # MW × g/kWh injected at each substation
        load = np.zeros(N)
        rep = defaultdict(float)
        for r in M.REGIONS:
            if r not in eco:
                continue
            ev = eco[r]
            nodes_r = reg_nodes[r]
            lk = np.zeros(N)
            lk[nodes_r] = load_key[nodes_r]
            if lk.sum() <= 0:
                lk[nodes_r] = 1
            cons = ev['cons'][h]
            load += cons * lk / lk.sum()
            rep['cons'] += cons
            for t in ('nuc', 'hyd', 'the', 'bio', 'pum', 'bat'):
                if t == 'bat':
                    v = ev.get('bds', [0] * 24)[h] + ev.get('bst', [0] * 24)[h]
                else:
                    v = ev.get(t, [0] * 24)[h]
                if not v:
                    continue
                rep[t] += v
                kk = None
                if (r, t) in unit_key and unit_key[(r, t)][h].sum() > 0:
                    kk = unit_key[(r, t)][h]
                elif key[(r, t)].sum() > 0:
                    kk = key[(r, t)]
                elif t == 'pum' and key[(r, 'hyd')].sum() > 0:
                    kk = key[(r, 'hyd')]
                if kk is None:
                    kk = lk
                vec = v * kk / kk.sum()
                if v > 0:
                    other += vec
                    if t in CO2:
                        co2 += vec * CO2[t][h]
                else:
                    load -= vec
            # wind and solar already in gen; the region must balance to RTE's published exchange
        border = np.zeros(N)
        tot_cb = sum(bord[c][h] for c in bord)
        for c, codes in BORDER.items():
            v = bord.get(c, [0] * 24)[h]
            v += (nat_ech[h] - tot_cb) * (abs(v) / max(1e-9, sum(abs(bord[x][h]) for x in bord)))
            ii = [idx[x] for x in codes if x in idx]
            for i in ii:
                border[i] += v / len(ii)
            xb[c]['mw'].append(round(v))
        rep['border'] = float(border.sum())
        P = gen + other - load + border
        bal.append({'h': h, 'wind': round(float(W[h].sum())), 'solar': round(float(S[h].sum())),
                    **{k: round(v) for k, v in rep.items()}, 'mismatch': round(float(P.sum()))})
        # distributed slack: the mismatch (rounding of the published figures) on consumption
        P -= P.sum() * load / load.sum()
        f = np.zeros(E)
        acc = P.copy()
        dsrc, ddst, dval = [], [], []                 # every directed flow (real and virtual), for the tracing
        for v in feed_order:
            p_, e = int(par[v]), int(pare[v])
            if e >= 0:
                f[e] = acc[v] if edges[e][0] == v else -acc[v]
            if acc[v] >= 0:
                dsrc.append(v); ddst.append(p_); dval.append(acc[v])
            else:
                dsrc.append(p_); ddst.append(v); dval.append(-acc[v])
            acc[p_] += acc[v]
            acc[v] = 0.0
        th = np.zeros(N)
        th[keep] = lu.solve(acc[keep])
        fb = (th[EA] - th[EB]) / X                                    # MW, + from a to b
        for i, e in enumerate(EID):
            if e >= 0:
                f[e] = fb[i]
            if fb[i] >= 0:
                dsrc.append(int(EA[i])); ddst.append(int(EB[i])); dval.append(fb[i])
            else:
                dsrc.append(int(EB[i])); ddst.append(int(EA[i])); dval.append(-fb[i])
        # flow tracing (proportional sharing) in topological order of the flows (they form no loop)
        g_in = np.maximum(gen + other + np.maximum(border, 0), 0)
        sw, ss = np.zeros(N), np.zeros(N)
        fin, inw, ins, inc, ci = np.zeros(N), np.zeros(N), np.zeros(N), np.zeros(N), np.zeros(N)
        outs = defaultdict(list)
        indeg = np.zeros(N, dtype=int)
        for i, (a, b, v) in enumerate(zip(dsrc, ddst, dval)):
            if v > 1e-9:
                outs[a].append(i)
                indeg[b] += 1
        queue = [n for n in range(N) if indeg[n] == 0]
        seen = 0
        while queue:
            n = queue.pop()
            seen += 1
            tot = g_in[n] + fin[n]
            if tot > 1e-6:
                sw[n] = min(1.0, (W[h, n] + inw[n]) / tot)
                ss[n] = min(1.0, (S[h, n] + ins[n]) / tot)
                ci[n] = (co2[n] + inc[n]) / tot             # imports count as zero, as in éCO2mix (production in France)
            for i in outs[n]:
                b, v = ddst[i], dval[i]
                fin[b] += v
                inw[b] += v * sw[n]
                ins[b] += v * ss[n]
                inc[b] += v * ci[n]
                indeg[b] -= 1
                if indeg[b] == 0:
                    queue.append(b)
        assert seen == N, f'flow loop: {N - seen} substations not reached'
        src = np.array([a if f[e] >= 0 else b for e, (a, b, _) in enumerate(edges)])
        af = np.abs(f)
        ew, es = sw[src][:E0], ss[src][:E0]
        worst = max(worst, float(np.max(af / rating)))
        out_f.append(np.round(f[:E0]).astype(int).tolist())
        out_w.append(np.round(100 * ew).astype(int).tolist())
        out_s.append(np.round(100 * es).astype(int).tolist())
        out_ci.append(np.round(ci[src][:E0]).astype(int).tolist())
        out_cn.append(np.round(ci[:len(nodes)]).astype(int).tolist())     # what consumers at each substation get
        load_sum = load.copy() if load_sum is None else load_sum + load
        prod = float(np.maximum(gen + other, 0).sum())
        ci_nat.append(round(float(co2.sum()) / prod, 1) if prod else 0)

    # ── validation: JAO Core reference flows of RTE's published 400 kV lines ──
    val = []
    jp = os.path.join(M.CACHE, f'jao_rte_{day}.json')
    if os.path.exists(jp):
        rows = json.load(open(jp))
        ref = defaultdict(lambda: [None] * 24)
        for x in rows:
            if x['contName'] or x['tso'] != 'RTE' or x['hubFrom'] != 'FR' or x['hubTo'] != 'FR' or x['direction'] != 'DIRECT':
                continue
            name = re.sub(r'^L 400kV N0 \d ', '', x['cneName'].strip())
            if name not in JAO:
                continue
            t = datetime.fromisoformat(x['dateTimeUtc'].replace('Z', '+00:00')).astimezone(M.PARIS)
            if t.date().isoformat() != day:
                continue
            a, b = JAO[name]
            k = (a, b, x['cneName'].strip())
            ref[k][t.hour] = (x['fref'], x['fmax'])
        for (a, b, nm), v in ref.items():
            ia, ib = idx.get(a), idx.get(b)
            es = [e for e, (p, q_, _) in enumerate(edges[:E0]) if {p, q_} == {ia, ib}]
            if not es:
                val.append({'line': nm, 'note': 'no model edge'})
                continue
            nc = sum(circ[e] for e in es)                 # per circuit, as JAO publishes each circuit
            mod = [sum(out_f[h][e] * (1 if edges[e][0] == ia else -1) for e in es) / nc for h in range(24)]
            jr = [x[0] if x else None for x in v]
            val.append({'line': nm, 'a': a, 'b': b, 'model': [round(m) for m in mod], 'jao': jr, 'fmax': next((x[1] for x in v if x), None)})
    # summary
    print(f'virtual links {virtual} backbone, {radial_virtual} feeders; worst loading {worst:.2f}× typical rating')
    print('carbon g/kWh, model vs RTE:', list(zip(ci_nat, rte_co2))[::4])
    for b in bal[10:14]:
        print(b)
    for v in val:
        if 'model' in v:
            pairs = [(m, j) for m, j in zip(v['model'], v['jao']) if j is not None]
            same = sum(1 for m, j in pairs if (m >= 0) == (j >= 0))
            print(f"{v['line'][:42]:42} sign agree {same}/{len(pairs)}  model@13h {v['model'][13]:6}  JAO@13h {v['jao'][13]}")
    doc = {'date': day, 'label': 'flux estimés (calcul de flux simplifié, réseau RTE 2023), recalés sur éCO2mix régional',
           'sources': ['RTE éCO2mix régional (ODRÉ, Etalab 2.0)', 'ODRÉ registre national des installations (Etalab 2.0)',
                       'Agence ORE, consommation annuelle par EPCI 2025 (ODRÉ, Etalab 2.0)', 'Energy-Charts, flux physiques transfrontaliers',
                       'RTE lignes aériennes au 30 juin 2023 (DDTM de l’Eure, data.gouv.fr, Licence Ouverte)',
                       'JAO publication tool, Core flow-based (validation)'] + (['ENTSO-E, production réalisée par groupe (A73)'] if units else []),
           'fields': {'f': 'per hour, per edge: flow MW, + from edge a to edge b', 'w': 'wind share of the flow, %', 's': 'solar share, %',
                      'ci': 'carbon intensity of the flow, g CO2/kWh (traced; imports count as zero, as in éCO2mix)',
                      'cn': 'per hour, per substation: carbon intensity of the power arriving there (consumers), g/kWh',
                      'ld': 'mean consumption at each substation over the day, MW',
                      'ciNat': 'national production intensity from the same factors, g/kWh', 'ciRte': 'RTE éCO2mix taux_co2, g/kWh',
                      'r': 'typical rating of the edge (all its circuits), MW, indicative', 'c': 'circuits', 'x': 'per neighbour: substations of the cross-border lines, 24 hourly MW (+ import into France)'},
           'r': rating[:E0].astype(int).tolist(), 'c': circ[:E0].astype(int).tolist(), 'f': out_f, 'w': out_w, 's': out_s, 'ci': out_ci, 'cn': out_cn, 'ld': np.round(load_sum[:len(nodes)] / 24).astype(int).tolist(), 'ciNat': ci_nat, 'ciRte': rte_co2, 'x': xb, 'bal': bal, 'val': val,
           'virtualLinks': virtual + radial_virtual, 'backbone': int(bb.sum())}
    p = os.path.join(M.OUT, 'day', f'{day}_flow.json')
    with open(p, 'w') as fh:
        json.dump(doc, fh, ensure_ascii=False, separators=(',', ':'))
    print(f'{p}: {os.path.getsize(p) / 1024:.0f} KB')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '2026-04-05')
