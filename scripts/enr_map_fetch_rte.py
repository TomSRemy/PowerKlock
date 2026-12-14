#!/usr/bin/env python3
"""The French transmission grid WITH its routes, for the « Le réseau s'allume » mockup (scripts/enr_map_build.py).
ODRÉ's RTE lines and substations lost their coordinates in 2025 ("sécurité publique"). Two national sources:

  rte   the national RTE overhead-lines file still served by data.gouv.fr (resource 9ab44d2c…, Licence Ouverte),
        downloaded as published (data/enr_map/raw_rte/rte_lignes_aeriennes.<ext>)
  osm   OpenStreetMap (© OpenStreetMap contributors, ODbL), Overpass API: power lines and substations of 63 to 400 kV
        in mainland France, compacted to data/enr_map/raw_rte/osm_grid.json
          {"lines": [[kV, [[lon, lat], …]], …], "subs": [[kV, lon, lat, name], …]}  (coordinates at 0.001°)
Runs in GitHub Actions (.github/workflows/enr_map_fetch_rte.yml): these hosts are outside the session's network.
    python scripts/enr_map_fetch_rte.py
"""
import hashlib
import json
import os
import re
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'enr_map', 'raw_rte')
RTE_RESOURCE = 'https://www.data.gouv.fr/api/1/datasets/r/9ab44d2c-3066-4074-ba1c-271002d1401d'
OVERPASS = ('https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter')
KV = (63, 90, 150, 225, 400)


def fetch(url, data=None, timeout=900):
    for i in range(3):
        try:
            req = urllib.request.Request(url, data=data, headers={'User-Agent': 'PowerKlock (open-data dashboard)'})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read(), r.geturl(), r.headers.get('Content-Type', '')
        except Exception as e:  # noqa: BLE001
            print('  retry', i + 1, url[:90], e)
            time.sleep(20 * (i + 1))
    return None, None, None


def rte(index):
    b, final, ctype = fetch(RTE_RESOURCE, timeout=300)
    if not b:
        print('RTE file: not downloaded')
        return
    ext = os.path.splitext(urllib.parse.urlparse(final).path)[1].lstrip('.').lower() or ('zip' if b[:2] == b'PK' else 'bin')
    name = f'rte_lignes_aeriennes.{ext}'
    with open(os.path.join(OUT, name), 'wb') as f:
        f.write(b)
    index.append({'file': name, 'source': 'RTE via data.gouv.fr (Licence Ouverte)', 'url': final, 'contentType': ctype,
                  'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()})
    print(f'RTE file: {final} {ctype} {len(b) / 1e6:.1f} MB')


def kv_of(tags):
    vs = []
    for v in re.split(r'[;,]', tags.get('voltage', '')):
        try:
            vs.append(int(float(v)) // 1000)
        except ValueError:
            pass
    vs = [min(KV, key=lambda k: abs(k - v)) for v in vs if 55 <= v <= 450]
    return max(vs) if vs else None


TILES = [(41.2, -5.5, 44.6, 0.5), (41.2, 0.5, 44.6, 4.5), (41.2, 4.5, 44.6, 9.8), (44.6, -5.5, 47.9, 0.5),
         (44.6, 0.5, 47.9, 4.5), (44.6, 4.5, 47.9, 9.8), (47.9, -5.5, 51.2, 0.5), (47.9, 0.5, 51.2, 4.5),
         (47.9, 4.5, 51.2, 9.8)]


def overpass(q):
    for url in OVERPASS:
        raw, _, _ = fetch(url, data=urllib.parse.urlencode({'data': q}).encode(), timeout=400)
        try:
            return json.loads(raw)['elements']
        except Exception:  # noqa: BLE001  (an HTML error page instead of data)
            print('  no data from', url, (raw or b'')[:120])
    return None


def osm(index):
    """by tile (a France-wide query times out); lines kept once, by OSM id; only ways inside France are asked for"""
    lines, subs, seen, failed = {}, {}, set(), []
    for t in TILES:
        bb = ','.join(str(v) for v in t)
        q = f"""[out:json][timeout:360];
area["ISO3166-1"="FR"][admin_level=2]->.fr;
(way["power"~"^(line|cable)$"]["voltage"~"(63|90|150|225|400)[0-9]{{3}}"]({bb})(area.fr);)->.l;
(way["power"="substation"]["voltage"]({bb})(area.fr);node["power"="substation"]["voltage"]({bb})(area.fr););
out tags geom;"""
        els = overpass(q)
        if els is None:
            failed.append(bb)
            continue
        n0 = len(lines)
        for e in els:
            key = (e['type'], e['id'])
            if key in seen:
                continue
            seen.add(key)
            tags = e.get('tags', {})
            kv = kv_of(tags)
            if not kv:
                continue
            if tags.get('power') in ('line', 'cable') and e.get('geometry'):
                pts = []
                for p in e['geometry']:
                    pt = [round(p['lon'], 3), round(p['lat'], 3)]
                    if not pts or pts[-1] != pt:
                        pts.append(pt)
                if len(pts) > 1:
                    lines[key] = [kv, pts]
            elif tags.get('power') == 'substation':
                if 'lon' in e:
                    c = (e['lon'], e['lat'])
                elif e.get('geometry'):
                    g = e['geometry']
                    c = (sum(p['lon'] for p in g) / len(g), sum(p['lat'] for p in g) / len(g))
                else:
                    continue
                subs[key] = [kv, round(c[0], 4), round(c[1], 4), tags.get('name', '')]
        print(f'  tile {bb}: {len(els)} elements, {len(lines) - n0} new lines')
        time.sleep(10)
    if not lines:
        print('OSM: nothing downloaded')
        return
    doc = {'source': '© OpenStreetMap contributors, ODbL (Overpass API)', 'fetched': time.strftime('%Y-%m-%d'),
           'failedTiles': failed, 'lines': list(lines.values()), 'subs': list(subs.values())}
    p = os.path.join(OUT, 'osm_grid.json')
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(doc, f, ensure_ascii=False, separators=(',', ':'))
    index.append({'file': 'osm_grid.json', 'source': doc['source'], 'bytes': os.path.getsize(p),
                  'lines': len(lines), 'substations': len(subs), 'failedTiles': failed})
    print(f'OSM: {len(lines)} lines, {len(subs)} substations, {os.path.getsize(p) / 1e6:.1f} MB, failed tiles {failed}')
    print('  lines by kV:', {k: sum(1 for x in lines.values() if x[0] == k) for k in KV})


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):   # the first run's files (department copies, unrelated sets) are not kept
        os.remove(os.path.join(OUT, f))
    index = []
    for step in (rte, osm):   # one failing source does not lose the other
        try:
            step(index)
        except Exception as e:  # noqa: BLE001
            print(f'{step.__name__}: failed: {e}')
    with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump(index, f, ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
