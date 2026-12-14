#!/usr/bin/env python3
"""RTE's lines and substations WITH their geometry, as republished on data.gouv.fr (Licence Ouverte), for the
« Le réseau s'allume » mockup (scripts/enr_map_build.py). ODRÉ's copies lost their coordinates in 2025.

Finds RTE's datasets on the data.gouv.fr API (overhead lines, underground lines, substations), downloads their
geographic resources as published (zip, GeoJSON, JSON, CSV, at most 80 MB each) and lists what it found.
Writes data/enr_map/raw_rte/<file> and data/enr_map/raw_rte/index.json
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
API = 'https://www.data.gouv.fr/api/1/'
QUERIES = ('lignes aériennes RTE', 'lignes souterraines RTE', 'postes électriques RTE', 'réseau RTE lignes postes')
KNOWN = ['9ab44d2c-3066-4074-ba1c-271002d1401d']   # lignes aériennes RTE (resource id seen in a public download script)
FORMATS = {'zip', 'geojson', 'json', 'csv', 'shp', 'gpkg'}
MAX = 80 * 1024 * 1024


def get(url, raw=False):
    for i in range(4):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'PowerKlock'})
            with urllib.request.urlopen(req, timeout=300) as r:
                b = r.read()
            return b if raw else json.loads(b)
        except Exception as e:  # noqa: BLE001
            print('  retry', i + 1, url, e)
            time.sleep(5 * (i + 1))
    return None


def main():
    os.makedirs(OUT, exist_ok=True)
    found = {}
    for q in QUERIES:
        res = get(API + 'datasets/?' + urllib.parse.urlencode({'q': q, 'page_size': 20})) or {}
        for d in res.get('data', []):
            org = (d.get('organization') or {}).get('name') or ''
            if 'RTE' not in org and 'RTE' not in d['title']:
                continue
            found[d['id']] = d
    for rid in KNOWN:   # its dataset, from the resource's metadata (API v2)
        r = get(f'https://www.data.gouv.fr/api/2/datasets/resources/{rid}/')
        if isinstance(r, dict) and r.get('dataset_id') and r['dataset_id'] not in found:
            found[r['dataset_id']] = get(API + f'datasets/{r["dataset_id"]}/')
    index = []
    for d in found.values():
        if not d:
            continue
        org = (d.get('organization') or {}).get('name')
        print(f'## {d["title"]} | {org} | {d.get("license")} | {d.get("last_modified", "")[:10]}')
        for r in d.get('resources', []):
            fmt = (r.get('format') or '').lower()
            size = r.get('filesize') or 0
            print(f'   {r["title"]} {fmt} {size} {r.get("last_modified", "")[:10]} {r["url"]}')
            if fmt not in FORMATS or size > MAX:
                continue
            b = get(r['url'], raw=True)
            if not b or len(b) > MAX:
                continue
            name = re.sub(r'[^A-Za-z0-9._-]+', '_', f'{d["slug"][:50]}__{r["title"][:60]}')
            if not name.lower().endswith('.' + fmt):
                name += '.' + fmt
            with open(os.path.join(OUT, name), 'wb') as f:
                f.write(b)
            index.append({'file': name, 'dataset': d['title'], 'organization': org, 'license': d.get('license'),
                          'page': d.get('page'), 'url': r['url'], 'format': fmt, 'bytes': len(b),
                          'modified': r.get('last_modified'), 'sha256': hashlib.sha256(b).hexdigest()})
            print(f'     saved {name} ({len(b) / 1e6:.1f} MB)')
    with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump(index, f, ensure_ascii=False, indent=1)
    print(f'{len(index)} files from {len(found)} datasets')


if __name__ == '__main__':
    main()
