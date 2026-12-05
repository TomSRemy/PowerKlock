"""data/enedis_profiles/<PROFILE>.json: the national consumption profiles Enedis publishes for settlement (« Coefficients des
profils », open data, Licence Ouverte 2.0), one full calendar year at the quarter-hour, for Outils › Empreinte carbone:
a visitor without a load curve picks a profile and types a yearly consumption, and the tool spreads it like the
average customer of that category.

Profiles kept (dictionary DictionnaireProfils attached to the dataset):
  RES1  résidentiel, option base ≤ 6 kVA                  dynamic coefficients (measured panel)
  PRO1  professionnel, option base (≤ 36 kVA)             dynamic coefficients
Not kept: the business profiles (ENT1…ENT7) exist only as static coefficients split in time-of-use cadrans, each on its
own scale (summed, the night « heures creuses » outweigh the working day, 5 Dec. 2026): no whole-day shape can be read
from them without inventing weights.

Stored: `t0` (first quarter-hour, UTC ISO) and `v`, one value per quarter-hour in UTC order, scaled so the year's mean
is 1000 (shape only: the tool rescales to the consumption typed). The year is the last complete calendar year.
Run once a year is enough (the profiles of a past year do not change); the job checks daily and rewrites only when a
new complete year appears.  python scripts/fetch_enedis_profiles.py [--year 2025]"""
import argparse
import datetime as dt
import json
import os
import sys
import time

import requests

API = 'https://opendata.enedis.fr/data-fair/api/v1/datasets/coefficients-des-profils/lines'
PAGE = 'https://opendata.enedis.fr/datasets/coefficients-des-profils'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'enedis_profiles')
UA = {'User-Agent': 'PowerKlock data fetch'}
PROFILES = {
    'RES1': {'subs': ['RES1_BASE'], 'field': 'coefficient_dynamique', 'label_fr': 'Logement (résidentiel, option base)', 'label_en': 'Home (residential, base option)'},
    'PRO1': {'subs': ['PRO1_BASE'], 'field': 'coefficient_dynamique', 'label_fr': 'Commerce ou bureau ≤ 36 kVA (professionnel, base)', 'label_en': 'Shop or office ≤ 36 kVA (professional, base)'},
}


def fetch_sub(sub, year, field):
    """{utc datetime: coefficient} for one sub-profile over the calendar year (Paris time)."""
    out, url = {}, API
    params = {'size': 10000, 'sous_profil_eq': sub, 'horodate_gte': f'{year}-01-01T00:00:00+01:00', 'horodate_lt': f'{year + 1}-01-01T00:00:00+01:00',
              'select': 'horodate,coefficient_ajuste,coefficient_dynamique', 'sort': 'horodate'}
    while url:
        for k in range(4):
            try:
                r = requests.get(url, params=params, headers=UA, timeout=90); r.raise_for_status(); j = r.json(); break
            except Exception as e:
                if k == 3: raise
                print('  retry', sub, e); time.sleep(5 * (k + 1))
        for x in j.get('results') or []:
            v = x.get(field)
            if v is None: v = x.get('coefficient_ajuste')
            if v is None: continue
            t = dt.datetime.fromisoformat(x['horodate']).astimezone(dt.timezone.utc)
            out[t] = float(v)
        url, params = j.get('next'), None
    return out


def build(year):
    os.makedirs(OUT, exist_ok=True)
    t0 = dt.datetime(year, 1, 1, tzinfo=dt.timezone(dt.timedelta(hours=1))).astimezone(dt.timezone.utc)
    t1 = dt.datetime(year + 1, 1, 1, tzinfo=dt.timezone(dt.timedelta(hours=1))).astimezone(dt.timezone.utc)
    n = int((t1 - t0).total_seconds() // 900)
    index = {'updated': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'year': year, 'source': 'Enedis, Coefficients des profils (open data, Licence Ouverte 2.0)', 'page': PAGE, 'profiles': {}}
    for name, p in PROFILES.items():
        tot = {}
        for sub in p['subs']:
            s = fetch_sub(sub, year, p['field'])
            print(f'{name} {sub}: {len(s)} rows')
            for t, v in s.items(): tot[t] = tot.get(t, 0.0) + v
        # 30-minute rows (older static profiles) fill both quarter-hours
        series = []
        for i in range(n):
            t = t0 + dt.timedelta(minutes=15 * i)
            v = tot.get(t)
            if v is None: v = tot.get(t - dt.timedelta(minutes=15))
            series.append(v)
        have = [v for v in series if v is not None]
        if len(have) < 0.98 * n:
            print(f'{name}: only {len(have)} of {n} quarter-hours, not written'); continue
        mean = sum(have) / len(have)
        prev = have[0]
        vals = []
        for v in series:
            if v is None: v = prev
            prev = v; vals.append(round(v / mean * 1000))
        doc = {'profile': name, 'label_fr': p['label_fr'], 'label_en': p['label_en'], 'subs': p['subs'], 'coefficient': p['field'], 'year': year,
               't0': t0.strftime('%Y-%m-%dT%H:%M:%SZ'), 'step_min': 15, 'unit': 'shape, yearly mean = 1000', 'source': index['source'], 'page': PAGE, 'v': vals}
        with open(os.path.join(OUT, name + '.json'), 'w') as f: json.dump(doc, f, separators=(',', ':'))
        index['profiles'][name] = {'label_fr': p['label_fr'], 'label_en': p['label_en'], 'coefficient': p['field'], 'n': len(vals)}
    if index['profiles']:
        with open(os.path.join(OUT, 'index.json'), 'w') as f: json.dump(index, f, ensure_ascii=False, indent=1)
    return index


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--year', type=int)
    a = ap.parse_args()
    year = a.year or dt.date.today().year - 1
    try:
        cur = json.load(open(os.path.join(OUT, 'index.json')))
        if not a.year and cur.get('year') == year and len(cur.get('profiles') or {}) == len(PROFILES):
            print('profiles of', year, 'already there'); return
    except Exception:
        pass
    idx = build(year)
    if not idx['profiles']: sys.exit('no profile written')


if __name__ == '__main__':
    main()
