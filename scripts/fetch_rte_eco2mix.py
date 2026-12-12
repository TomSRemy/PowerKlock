#!/usr/bin/env python3
"""France generation, load and exchanges from RTE éCO2mix (RTE's downloadable files, scripts/eco2mix_files.py).

Writes data/history/rte/YYYY-MM.json:
  {"updated", "source", "fields": [...],
   "days": {"YYYY-MM-DD": {"ds": "def"|"tr", "res": 15|30, "<field>": [96 values or null]}}}

Slots follow the Paris clock of the delivery day (slot = hour * 4 + minute / 15).
The consolidated and final data (2012 → about three months ago) are half-hour
averages stamped at the start of their half-hour: each one is held over its two
quarter-hours. The real-time data (the days not consolidated yet) are
quarter-hourly instantaneous values; their battery columns are the quarter-hour
ending at the stamp, so they move back one quarter-hour (BATTERY_TR_END).
Days in the real-time window are replaced by consolidated data once RTE
publishes it. Until 12 Dec. 2026 the same data were read from ODRÉ
(odre.opendatasoft.com), whose robots.txt forbids scripts on its API.

Also writes data/history/rte/e2m/YYYY-MM-DD.json for the last E2M_DAYS days
(js/eco2mix.js): every éCO2mix column the browser used to read live from ODRÉ
(day-ahead and intraday load forecasts, commercial exchanges per border…),
96 quarter-hours on the Paris clock, keyed by RTE's column names.

Usage:
  fetch_rte_eco2mix.py                      # current and previous month
  fetch_rte_eco2mix.py --from 2015-01 --to 2026-10
"""
import argparse
import json
import os
import sys
import time
from datetime import date, datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import eco2mix_files as E2M   # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'data', 'history', 'rte')
E2M_DIR = os.path.join(OUT_DIR, 'e2m')
E2M_DAYS = 60
# the columns js/eco2mix.js reads (RTE / ODRÉ names)
E2M_FIELDS = ['consommation', 'prevision_j1', 'prevision_j', 'ech_physiques', 'ech_comm_angleterre', 'ech_comm_espagne',
              'ech_comm_italie', 'ech_comm_suisse', 'ech_comm_allemagne_belgique', 'taux_co2', 'nucleaire', 'eolien',
              'solaire', 'hydraulique', 'gaz', 'charbon', 'fioul', 'bioenergies', 'pompage']

# output field ← RTE column
FIELDS = {
    'nuclear': 'nucleaire',
    'wind': 'eolien',
    'windOnshore': 'eolien_terrestre',      # real-time dataset only
    'windOffshore': 'eolien_offshore',      # real-time dataset only
    'solar': 'solaire',
    'hydro': 'hydraulique',
    'hydroRoR': 'hydraulique_fil_eau_eclusee',
    'hydroLake': 'hydraulique_lacs',
    'hydroPS': 'hydraulique_step_turbinage',
    'pumping': 'pompage',                   # negative = consumption
    'gas': 'gaz',
    'coal': 'charbon',
    'oil': 'fioul',
    'bio': 'bioenergies',
    'batteryCharge': 'stockage_batterie',   # real-time dataset only, negative
    'batteryDischarge': 'destockage_batterie',
    'load': 'consommation',
    'loadForecastD1': 'prevision_j1',
    'exchanges': 'ech_physiques',           # RTE sign: negative = net export
    'co2': 'taux_co2',                      # g/kWh
}
DEF_ONLY_MISSING = {'windOnshore', 'windOffshore', 'batteryCharge', 'batteryDischarge'}




def month_rows(ds, ym):
    """rows of the Paris month and of the first day after it (its 00:00 battery value closes the month)"""
    y, m = map(int, ym.split('-'))
    start = date(y, m, 1)
    end = date(y + (m == 12), m % 12 + 1, 1)
    rows = E2M.rows('national', 'def' if ds == 'def' else 'tr', start, end)
    drop = [c for f, c in FIELDS.items() if ds == 'def' and f in DEF_ONLY_MISSING]
    for r in rows:
        for c in drop:
            r.pop(c, None)
    return rows


def num(v):
    """coerce a cell to a number (text cells, ODRÉ's run-of-river in the past)"""
    if v is None or isinstance(v, (int, float)):
        return v
    try:
        x = float(str(v).replace(',', '.'))
        return int(x) if x.is_integer() else x
    except ValueError:
        return None


def build_days(rows, ds_tag, ym=None):
    days = {}
    for r in rows:
        d, hm = r.get('date'), r.get('heure')
        if not d or not hm:
            continue
        i = int(hm[:2]) * 4 + int(hm[3:5]) // 15
        if not 0 <= i < 96:
            continue
        for f, c in FIELDS.items():
            v = num(r.get(c))
            if v is None:
                continue
            dd, j = d, i
            if ds_tag == 'tr' and c in E2M.BATTERY_TR_END:
                # the real-time battery value stamped T is the quarter-hour ending at T: slot of T - 15 min
                j -= 1
                if j < 0:
                    dd, j = (date.fromisoformat(d) - timedelta(days=1)).isoformat(), 95
                    if dd not in days:
                        continue          # the day before the rows read: built by its own month
            day = days.setdefault(dd, {'ds': ds_tag, 'res': 15})
            arr = day.setdefault(f, [None] * 96)
            # the last Sunday of October has the hour 02:00-03:00 twice (same "heure"): the two are averaged
            cnt = day.setdefault('_n' + f, [0] * 96)
            arr[j] = v if arr[j] is None or not cnt[j] else (arr[j] * cnt[j] + v) / (cnt[j] + 1)
            cnt[j] += 1
    for day in days.values():
        for k in [k for k in day if k.startswith('_n')]:
            del day[k]
        arrs = [a for k, a in day.items() if isinstance(a, list)]
        if not arrs:
            continue
        # Half-hourly series (every odd quarter empty): hold each value over its half-hour.
        for a in arrs:
            if any(v is not None for v in a[0::2]) and all(v is None for v in a[1::2]):
                for i in range(1, 96, 2):
                    a[i] = a[i - 1]
                if a is day.get('nuclear'):
                    day['res'] = 30
    # Drop days without any production value (forecast-only rows of tomorrow) and days outside the month.
    return {d: v for d, v in days.items() if v.get('nuclear') and any(x is not None for x in v['nuclear'])
            and (ym is None or d.startswith(ym))}


def write_month(ym, days):
    path = os.path.join(OUT_DIR, ym + '.json')
    old = {}
    if os.path.exists(path):
        with open(path) as f:
            old = json.load(f).get('days', {})
    # Consolidated data wins; real-time data never replaces a consolidated day.
    merged = dict(old)
    for d, v in days.items():
        if v['ds'] == 'def' or merged.get(d, {}).get('ds') != 'def':
            merged[d] = v
    payload = {
        'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'source': E2M.SOURCE + ' (consolidated and final data, else real-time data)',
        'slotTz': 'Europe/Paris',
        'fields': list(FIELDS),
        'days': dict(sorted(merged.items())),
    }
    if merged == old and os.path.exists(path):
        return False
    os.makedirs(OUT_DIR, exist_ok=True)
    with open(path, 'w') as f:
        json.dump(payload, f, separators=(',', ':'))
    return True


def write_e2m(today=None):
    """data/history/rte/e2m/<D>.json for the last E2M_DAYS Paris days: the columns js/eco2mix.js reads, 96 slots
    (real-time data, else consolidated half-hours held over their two quarter-hours); older files removed."""
    today = today or date.today()
    first = today - timedelta(days=E2M_DAYS - 1)
    by = {}
    for nature in ('tr', 'def'):
        for r in E2M.rows('national', nature, first, today):
            d, hm = r['date'], r['heure']
            if (d, nature) not in by and any(by.get((d, n)) for n in ('tr', 'def') if n != nature):
                continue                       # the day is already read from the real-time data
            day = by.setdefault((d, nature), {f: [None] * 96 for f in E2M_FIELDS})
            i = int(hm[:2]) * 4 + int(hm[3:5]) // 15
            for f in E2M_FIELDS:
                v = num(r.get(f))
                if v is not None:
                    day[f][i] = v
    os.makedirs(E2M_DIR, exist_ok=True)
    keep, n = set(), 0
    for (d, nature), day in sorted(by.items()):
        if d in keep or not any(v is not None for v in day['consommation']):
            continue
        if nature == 'def':
            for a in day.values():
                if any(v is not None for v in a[0::2]) and all(v is None for v in a[1::2]):
                    for i in range(1, 96, 2):
                        a[i] = a[i - 1]
        keep.add(d)
        out = {'date': d, 'source': E2M.SOURCE, 'dataset': 'real-time' if nature == 'tr' else 'consolidated',
               'slotTz': 'Europe/Paris', **day}
        path = os.path.join(E2M_DIR, d + '.json')
        try:
            with open(path) as f:
                if json.load(f) == out:
                    continue
        except (OSError, ValueError):
            pass
        with open(path, 'w') as f:
            json.dump(out, f, separators=(',', ':'))
        n += 1
    for fn in os.listdir(E2M_DIR):
        if fn.endswith('.json') and fn[:10] < first.isoformat():
            os.remove(os.path.join(E2M_DIR, fn))
    print('e2m: %d days kept, %d written' % (len(keep), n))


def months_between(a, b):
    y, m = map(int, a.split('-'))
    out = []
    while '%04d-%02d' % (y, m) <= b:
        out.append('%04d-%02d' % (y, m))
        y, m = y + (m == 12), m % 12 + 1
    return out


def daily_stats():
    """data/history/rte/fr_daily.json: one row per day since 2015 — average
    output per technology, load (average, peak, trough), exchanges, CO2
    intensity and, on days with France day-ahead prices, the baseload and
    wind / solar / nuclear capture prices (Σ price × MW ÷ Σ MW over the
    quarter-hours where both exist)."""
    daily_dir = os.path.join(ROOT, 'data', 'history', 'daily')
    rows = []
    for fn in sorted(os.listdir(OUT_DIR)):
        if not fn[:4].isdigit():
            continue
        with open(os.path.join(OUT_DIR, fn)) as f:
            days = json.load(f).get('days', {})
        for d, v in sorted(days.items()):
            nuc = v.get('nuclear') or [None] * 96
            slots = [i for i in range(96) if nuc[i] is not None]
            if len(slots) < 80:
                continue          # day in progress: the site reads it live

            def avg(k, idx=slots):
                a = v.get(k)
                if not a:
                    return None
                x = [a[i] for i in idx if a[i] is not None]
                return round(sum(x) / len(x)) if x else None
            load = [v['load'][i] for i in slots if v.get('load') and v['load'][i] is not None]
            row = {'d': d, 'ds': v.get('ds'),
                   'nuclearAvg': avg('nuclear'), 'windAvg': avg('wind'), 'windOnAvg': avg('windOnshore'), 'windOffAvg': avg('windOffshore'),
                   'solarAvg': avg('solar'), 'hydroAvg': avg('hydro'), 'hydroPSAvg': avg('hydroPS'), 'pumpingAvg': avg('pumping'),
                   'gasAvg': avg('gas'), 'coalAvg': avg('coal'), 'oilAvg': avg('oil'), 'bioAvg': avg('bio'),
                   'loadAvg': round(sum(load) / len(load)) if load else None, 'loadMax': max(load) if load else None, 'loadMin': min(load) if load else None,
                   'exchAvg': avg('exchanges'), 'co2Avg': avg('co2')}
            try:
                with open(os.path.join(daily_dir, d + '.json')) as f:
                    price = ((json.load(f).get('zones') or {}).get('FR') or {}).get('hourly')
            except (OSError, ValueError):
                price = None
            if isinstance(price, list) and len(price) == 96:
                pub = [i for i in slots if price[i] is not None]
                if len(pub) >= 80:
                    def cap(k):
                        a = v.get(k)
                        if not a:
                            return None
                        w = [(a[i], price[i]) for i in pub if a[i] is not None and a[i] > 0]
                        sw = sum(g for g, _ in w)
                        return round(sum(g * p for g, p in w) / sw, 2) if sw > 0 else None
                    row.update({'base': round(sum(price[i] for i in pub) / len(pub), 2),
                                'wCap': cap('wind'), 'sCap': cap('solar'), 'nCap': cap('nuclear')})
            rows.append({k: x for k, x in row.items() if x is not None})
    with open(os.path.join(OUT_DIR, 'fr_daily.json'), 'w') as f:
        json.dump({'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
                   'source': 'RTE éCO2mix (generation, load, exchanges, CO2) × France day-ahead (PowerKlock history)',
                   'unit': 'MW daily averages; g/kWh; €/MWh', 'rows': rows},
                  f, separators=(',', ':'))
    print('fr_daily.json: %d days' % len(rows))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--from', dest='frm')
    ap.add_argument('--to')
    ap.add_argument('--stats-only', action='store_true')
    args = ap.parse_args()
    if args.stats_only:
        daily_stats()
        return
    today = date.today()
    prev = (today.replace(day=1) - timedelta(days=1))
    frm = args.frm or prev.strftime('%Y-%m')
    to = args.to or today.strftime('%Y-%m')
    # Consolidated data lags about two months: always revisit the last three.
    if not args.frm:
        frm = (today.replace(day=1) - timedelta(days=75)).strftime('%Y-%m')
    for ym in months_between(frm, to):
        days = build_days(month_rows('def', ym), 'def', ym)
        tr = {}
        if len(days) < 28:
            tr = build_days(month_rows('tr', ym), 'tr', ym)
        for d, v in tr.items():
            days.setdefault(d, v)
        changed = write_month(ym, days)
        print('%s: %d days (%d consolidated)%s' % (ym, len(days), sum(1 for v in days.values() if v['ds'] == 'def'),
                                                    '' if changed else ', unchanged'))
        time.sleep(1)
    try:
        write_e2m()
    except Exception as e:     # the monthly files are written: the browser's recent days wait for the next run
        print('::warning::e2m day files not written:', e)
    daily_stats()


if __name__ == '__main__':
    main()
