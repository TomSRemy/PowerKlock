#!/usr/bin/env python3
"""Grid map mockup, year view: every day of a year through the same chain as one day (regional actuals, power flow,
tracing), reduced to one frame per day.

With OUT_DIR/weather/<D>.json (scripts/enr_map_weather_year.py, Open-Meteo) each region's éCO2mix output is spread
over its plants by the weather of their cell, else by installed MW. With data/enr_map/raw/units_<Y>.json.gz (the one-off
ENTSO-E job, scripts/enr_map_fetch_units.py) nuclear, hydro and thermal sit at their own units, else by capacity.

    python scripts/enr_map_year.py 2026 OUT_DIR [workers]

OUT_DIR/year_<Y>.json   per day: date, national figures, per region wind / solar, per neighbour flow (small)
OUT_DIR/year_<Y>_frames.json  base64, per day, uint8 / int8 arrays (see 'layout' in the JSON): flows, shares, carbon, unit load factors
OUT_DIR/hours/<D>.json   each day hour by hour, packed (see pack_hours)
OUT_DIR/keep/<D>.json and <D>_flow.json for the days in KEEP (full hourly files)
"""
import base64
import json
import math
import os
import shutil
import sys
import zlib
from concurrent.futures import ProcessPoolExecutor
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEEP = set()   # days whose hourly files are kept (filled from argv)
HFMAX = 8000   # MW, top of the log scale of hourly flows


def q8(v, lo, hi):
    return max(0, min(255, round((v - lo) / (hi - lo) * 255)))


def pack_hours(D, F):
    """One day hour by hour, packed: each array is written element by element across the 24 hours (compresses well),
    then deflated. Order: f (int8, log scale to HFMAX), w, s (uint8 %), ci, cn (uint8 g/kWh), lfw, lfs (uint8 load factor)."""
    L = math.log1p(HFMAX)
    fq = lambda v: round(math.copysign(math.log1p(min(abs(v), HFMAX)) / L * 127, v)) & 0xFF  # noqa: E731
    def blk(rows, fn):
        return bytes(fn(rows[h][i]) for i in range(len(rows[0])) for h in range(24))
    tr = lambda m: [[m[u][h] for u in range(len(m))] for h in range(24)]  # noqa: E731
    b = (blk(F['f'], fq) + blk(F['w'], lambda v: q8(v, 0, 100)) + blk(F['s'], lambda v: q8(v, 0, 100))
         + blk(F['ci'], lambda v: min(255, round(v))) + blk(F['cn'], lambda v: min(255, round(v)))
         + blk(tr(D['lfw']), lambda v: q8(v, 0, 1)) + blk(tr(D['lfs']), lambda v: q8(v, 0, 1)))
    return {'date': D['date'], 'fmax': HFMAX, 'price': D['price'], 'check': D['check'],
            'regions': {rc: {'w': [round(v) for v in r['w']], 's': [round(v) for v in r['s']]} for rc, r in D['regions'].items()},
            'x': {k: [round(v) for v in x['mw']] for k, x in F['x'].items()},
            'ciRte': F['ciRte'], 'ciNat': F['ciNat'],
            'z': base64.b64encode(zlib.compress(b, 9)).decode()}


_UNITS = {}


def units_file(day, out):
    """the day's per-unit generation, taken out of the year file into OUT/raw/units_<D>.json for the flow step"""
    gz = os.path.join(ROOT, 'data', 'enr_map', 'raw', f'units_{day[:4]}.json.gz')
    if not os.path.exists(gz):
        return
    if not _UNITS:
        import gzip
        _UNITS.update(json.load(gzip.open(gz, 'rt', encoding='utf-8'))['days'])
    if day in _UNITS:
        os.makedirs(os.path.join(out, 'raw'), exist_ok=True)
        with open(os.path.join(out, 'raw', f'units_{day}.json'), 'w') as f:
            json.dump({'day': day, 'source': 'ENTSO-E Transparency Platform, actual generation per generation unit (A73)',
                       'units': _UNITS[day]}, f, separators=(',', ':'))


def work(args):
    day, out = args
    os.environ['PK_ENR_OUT'] = out
    units_file(day, out)
    sys.path.insert(0, os.path.join(ROOT, 'scripts'))
    import contextlib
    import io
    import enr_map_build as M
    import enr_map_flow as FL
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf):
            M.build_day(day)
            FL.main(day)
    except Exception as e:   # one bad day must not stop the year
        return day, None, f'{type(e).__name__}: {e} | {buf.getvalue()[-300:]}'
    D = json.load(open(os.path.join(out, 'day', f'{day}.json')))
    F = json.load(open(os.path.join(out, 'day', f'{day}_flow.json')))
    m = lambda rows: [sum(r) / len(r) for r in zip(*rows)]   # noqa: E731  mean over the hours, per column
    f = m(F['f'])
    absf = [sum(abs(F['f'][h][e]) for h in range(24)) for e in range(len(f))]
    wmean = lambda key: [sum(abs(F['f'][h][e]) * F[key][h][e] for h in range(24)) / absf[e] if absf[e] else 0  # noqa: E731
                          for e in range(len(f))]
    rec = {
        'day': day,
        'f': f, 'w': wmean('w'), 's': wmean('s'), 'ci': wmean('ci'), 'cn': m(F['cn']),
        'lfw': [sum(r) / 24 for r in D['lfw']], 'lfs': [sum(r) / 24 for r in D['lfs']],
        'mw': D['mw'],
        'kpi': {'p': D['price']['avg'], 'pmin': D['price']['min'], 'pmax': D['price']['max'], 'neg': D['price']['negH'],
                'w': sum(sum(r['w']) for r in D['regions'].values()) / 24, 's': sum(sum(r['s']) for r in D['regions'].values()) / 24,
                'co2': sum(F['ciRte']) / 24},
        'reg': {rc: [round(sum(r['w']) / 24), round(sum(r['s']) / 24)] for rc, r in D['regions'].items()},
        'x': {k: round(sum(v['mw']) / 24) for k, v in F['x'].items()},
        'ld': F['ld'],
    }
    os.makedirs(os.path.join(out, 'hours'), exist_ok=True)
    with open(os.path.join(out, 'hours', f'{day}.json'), 'w') as fh:
        json.dump(pack_hours(D, F), fh, separators=(',', ':'))
    if day in KEEP:
        os.makedirs(os.path.join(out, 'keep'), exist_ok=True)
        for suf in ('', '_flow'):
            shutil.copy(os.path.join(out, 'day', f'{day}{suf}.json'), os.path.join(out, 'keep', f'{day}{suf}.json'))
    for suf in ('', '_flow'):
        os.remove(os.path.join(out, 'day', f'{day}{suf}.json'))
    return day, rec, None


def main(year, out, workers=4):
    os.makedirs(os.path.join(out, 'day'), exist_ok=True)
    for f in ('grid.json', 'fleet.json', 'regions.json', 'constraints.json'):
        dst = os.path.join(out, f)
        if not os.path.exists(dst):
            shutil.copy(os.path.join(ROOT, 'data', 'enr_map', f), dst)
    daily = os.path.join(ROOT, 'data', 'history', 'daily')
    d, days = date(year, 1, 1), []
    while d.year == year and d < date.today():
        if os.path.exists(os.path.join(daily, f'{d.isoformat()}.json')):
            days.append(d.isoformat())
        d += timedelta(days=1)
    recs, errs = {}, {}
    with ProcessPoolExecutor(workers) as ex:
        for i, (day, rec, err) in enumerate(ex.map(work, [(x, out) for x in days])):
            if err:
                errs[day] = err
            else:
                recs[day] = rec
            if i % 20 == 0 or err:
                print(f'{i + 1}/{len(days)} {day} {"ERROR " + err if err else "ok"}', flush=True)
    good = [x for x in days if x in recs]
    E, N, U = len(recs[good[0]]['f']), len(recs[good[0]]['cn']), len(recs[good[0]]['lfw'])
    # binary frames: per day, in this order
    # f    int8  sign × log scale: v = sign × (exp(|q| / 127 × ln(1 + FMAX)) − 1), MW
    # w, s uint8 % share of the flow from wind / solar
    # ci   uint8 g CO2/kWh of the flow, capped 255
    # cn   uint8 g CO2/kWh at each substation, capped 255
    # lfw, lfs uint8 daily load factor × 255 per unit
    fmax = max(max(abs(v) for v in recs[x]['f']) for x in good)
    L = math.log1p(fmax)
    buf = bytearray()
    for x in good:
        r = recs[x]
        buf += bytes((round(math.copysign(math.log1p(abs(v)) / L * 127, v)) & 0xFF) for v in r['f'])
        for k in ('w', 's'):
            buf += bytes(q8(v, 0, 100) for v in r[k])
        buf += bytes(min(255, round(v)) for v in r['ci'])
        buf += bytes(min(255, round(v)) for v in r['cn'])
        buf += bytes(q8(v, 0, 1) for v in r['lfw'])
        buf += bytes(q8(v, 0, 1) for v in r['lfs'])
    with open(os.path.join(out, f'year_{year}_frames.json'), 'w') as fh:   # base64 in JSON: artifact hosting serves .json, not .bin
        json.dump({'b64': base64.b64encode(bytes(buf)).decode()}, fh)
    ld = [sum(recs[x]['ld'][i] for x in good) / len(good) for i in range(N)]
    doc = {
        'year': year, 'days': good, 'missing': errs,
        'label': 'flux estimés, moyenne de chaque jour; production régionale éCO2mix répartie par puissance installée',
        'sources': ['RTE éCO2mix régional et national (ODRÉ, Etalab 2.0)', 'ODRÉ registre national des installations (Etalab 2.0)',
                    'Energy-Charts, flux physiques transfrontaliers (CC BY 4.0)', 'Prix day-ahead France : PowerKlock (EPEX SPOT via Energy-Charts)',
                    'RTE, lignes aériennes et souterraines (juin 2023, Licence Ouverte)']
        + (['Weather data by Open-Meteo.com (CC BY 4.0)'] if os.path.isdir(os.path.join(out, 'weather')) else [])
        + (['ENTSO-E Transparency Platform, production réelle par groupe'] if os.path.exists(os.path.join(ROOT, 'data', 'enr_map', 'raw', f'units_{year}.json.gz')) else []),
        'layout': {'E': E, 'N': N, 'U': U, 'fmax': round(fmax, 1),
                   'order': ['f int8 log', 'w uint8 %', 's uint8 %', 'ci uint8 g/kWh', 'cn uint8 g/kWh', 'lfw uint8', 'lfs uint8'],
                   'bytesPerDay': E * 4 + N + 2 * U},
        'mw': recs[good[-1]]['mw'], 'ld': [round(v, 1) for v in ld],
        'kpi': [{k: (round(v, 1) if isinstance(v, float) else v) for k, v in recs[x]['kpi'].items()} for x in good],
        'reg': [recs[x]['reg'] for x in good],
        'x': [recs[x]['x'] for x in good],
    }
    with open(os.path.join(out, f'year_{year}.json'), 'w') as fh:
        json.dump(doc, fh, ensure_ascii=False, separators=(',', ':'))
    print(f'{len(good)} days, {len(errs)} missing; bin {len(buf) / 1e6:.1f} MB, json {os.path.getsize(os.path.join(out, f"year_{year}.json")) / 1e3:.0f} KB')


if __name__ == '__main__':
    KEEP.update(a for a in sys.argv[4:])
    main(int(sys.argv[1]), sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 4)
