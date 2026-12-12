#!/usr/bin/env python3
"""How grid batteries actually behave, from published metered data, zone by zone.

Sources (free, automatic, scripts allowed):
  * France: RTE éCO2mix real-time (stockage_batterie / destockage_batterie), already fetched by
    scripts/fetch_rte_eco2mix.py into data/history/rte/YYYY-MM.json (since 1 Sep. 2026); before that,
    Energy-Charts (which republishes the same RTE figures).
  * Belgium and the other zones: Energy-Charts public_power, series « Battery » (discharge) and
    « Battery Consumption » (charge, negative) where published. For Belgium the original publisher is Elia
    (its own open-data API forbids scripts in its robots.txt, so it is not read).
  * Zones Energy-Charts does not cover: ENTSO-E A75 (actual generation per production type), psrType B25
    « Energy storage » (only with ENTSOE_TOKEN, in GitHub Actions).

Writes
  data/history/bess_fleet/<ZONE>/YYYY-MM.json   every published point, on the zone's own clock:
      {"zone", "tz", "unit": "MW", "days": {"YYYY-MM-DD": {"r": 15|60, "src": "rte"|"ec"|"entsoe",
                                                           "d": [discharge], "c": [charge, >= 0]}}}
      slot = local minutes / r (96 or 24 slots; the skipped hour of March is null, the repeated hour of October
      is averaged, as in data/history/daily)
  data/history/bess_fleet.json                  the figures the page shows, per zone and semester

Usage
  fetch_bess_fleet.py                 last 10 days for every zone, then the summary
  fetch_bess_fleet.py --backfill      from the first month with data (searched back to 2023-01)
  fetch_bess_fleet.py --summary-only  rebuild data/history/bess_fleet.json from the files on disk
"""
import argparse
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'data', 'history', 'bess_fleet')
SUMMARY = os.path.join(ROOT, 'data', 'history', 'bess_fleet.json')
RTE_DIR = os.path.join(ROOT, 'data', 'history', 'rte')
DAILY_DIR = os.path.join(ROOT, 'data', 'history', 'daily')
EC_API = 'https://api.energy-charts.info/public_power'
ENTSOE_API = 'https://web-api.tp.entsoe.eu/api'
EC_PAUSE = 2.5
FIRST_SEARCH = (2023, 1)   # the backfill searches no further back

# zone → (Energy-Charts code or None, ENTSO-E area or None, time zone, day-ahead zone in data/history/daily, names)
ZONES = {
    'FR': ('fr', None, 'Europe/Paris', 'FR', 'France', 'France'),
    'BE': ('be', None, 'Europe/Brussels', 'BE', 'Belgique', 'Belgium'),
    'DE': ('de', '10Y1001A1001A82H', 'Europe/Berlin', 'DE_LU', 'Allemagne', 'Germany'),
    'NL': ('nl', '10YNL----------L', 'Europe/Amsterdam', 'NL', 'Pays-Bas', 'Netherlands'),
    'IT': ('it', None, 'Europe/Rome', None, 'Italie', 'Italy'),
    'ES': ('es', None, 'Europe/Madrid', 'ES', 'Espagne', 'Spain'),
    'PT': ('pt', '10YPT-REN------W', 'Europe/Lisbon', 'PT', 'Portugal', 'Portugal'),
    'GB': ('uk', None, 'Europe/London', None, 'Grande-Bretagne', 'Great Britain'),
    'AT': ('at', '10YAT-APG------L', 'Europe/Vienna', 'AT', 'Autriche', 'Austria'),
    'CH': ('ch', '10YCH-SWISSGRIDZ', 'Europe/Zurich', 'CH', 'Suisse', 'Switzerland'),
    'CZ': ('cz', '10YCZ-CEPS-----N', 'Europe/Prague', 'CZ', 'Tchéquie', 'Czechia'),
    'SK': ('sk', '10YSK-SEPS-----K', 'Europe/Bratislava', 'SK', 'Slovaquie', 'Slovakia'),
    'HU': ('hu', '10YHU-MAVIR----U', 'Europe/Budapest', 'HU', 'Hongrie', 'Hungary'),
    'SI': ('si', '10YSI-ELES-----O', 'Europe/Ljubljana', 'SI', 'Slovénie', 'Slovenia'),
    'HR': ('hr', None, 'Europe/Zagreb', 'HR', 'Croatie', 'Croatia'),
    'PL': ('pl', None, 'Europe/Warsaw', 'PL', 'Pologne', 'Poland'),
    'RO': ('ro', None, 'Europe/Bucharest', 'RO', 'Roumanie', 'Romania'),
    'BG': ('bg', None, 'Europe/Sofia', 'BG', 'Bulgarie', 'Bulgaria'),
    'GR': ('gr', None, 'Europe/Athens', 'GR', 'Grèce', 'Greece'),
    'DK_W': (None, '10YDK-1--------W', 'Europe/Copenhagen', 'DK_W', 'Danemark Ouest', 'Denmark West'),
    'DK_E': (None, '10YDK-2--------M', 'Europe/Copenhagen', 'DK_E', 'Danemark Est', 'Denmark East'),
    'SE': ('se', None, 'Europe/Stockholm', None, 'Suède', 'Sweden'),
    'FI': ('fi', None, 'Europe/Helsinki', 'FI', 'Finlande', 'Finland'),
    'EE': ('ee', None, 'Europe/Tallinn', 'EE', 'Estonie', 'Estonia'),
    'LV': ('lv', None, 'Europe/Riga', 'LV', 'Lettonie', 'Latvia'),
    'LT': ('lt', None, 'Europe/Vilnius', 'LT', 'Lituanie', 'Lithuania'),
}
SRC_NAME = {'rte': 'RTE éCO2mix', 'ec': 'Energy-Charts', 'entsoe': 'ENTSO-E Transparency'}
ORIGINAL = {'BE': 'Elia', 'FR': 'RTE'}   # the operator that publishes the metered figures republished by Energy-Charts


# ── time ───────────────────────────────────────────────────────────────
def local_day_slots(points, tz, res):
    """points: [(utc datetime, value)] → {local date: [slots]} on the local clock (slot = local minutes / res).
    The repeated hour of October is averaged into its slots; the skipped hour of March stays null."""
    z = ZoneInfo(tz)
    acc = {}
    for t, v in points:
        if v is None:
            continue
        loc = t.astimezone(z)
        k = (loc.hour * 60 + loc.minute) // res
        acc.setdefault(loc.date(), {}).setdefault(k, []).append(v)
    n = 24 * 60 // res
    return {d: [round(sum(s[k]) / len(s[k]), 1) if k in s else None for k in range(n)] for d, s in acc.items()}


def step_minutes(times):
    """the series' step (minutes) from its timestamps"""
    diffs = sorted({int((b - a).total_seconds() // 60) for a, b in zip(times, times[1:]) if b > a})
    return diffs[0] if diffs else 60


# ── Energy-Charts ──────────────────────────────────────────────────────
def ec_get(country, d0, d1):
    url = f'{EC_API}?country={country}&start={d0.isoformat()}&end={d1.isoformat()}'
    for attempt in range(6):
        try:
            with urllib.request.urlopen(url, timeout=180) as r:
                data = json.load(r)
            time.sleep(EC_PAUSE)
            return data
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(30 * (attempt + 1))
                continue
            if e.code in (400, 404):
                return None
            if e.code >= 500:
                time.sleep(10 * (attempt + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            time.sleep(10 * (attempt + 1))
    raise RuntimeError(f'Energy-Charts unreachable: {url}')


def parse_ec(j, tz):
    """Energy-Charts public_power answer → {local date: {'r', 'd', 'c'}} (charge as a positive number).
    Empty when the answer has no battery series or only nulls/zeros."""
    if not j or not j.get('unix_seconds'):
        return {}
    times = [datetime.fromtimestamp(t, timezone.utc) for t in j['unix_seconds']]
    series = {p.get('name'): p.get('data') or [] for p in j.get('production_types', [])}
    dis, chg = series.get('Battery'), series.get('Battery Consumption')
    if not dis or not any(v for v in dis if v):
        return {}
    # the step of the published points: a quarter-hour grid that only holds a value once an hour is hourly
    have = [t for t, v in zip(times, dis) if v is not None]
    res = step_minutes(have) if len(have) > 1 else step_minutes(times)
    res = 15 if res <= 15 else 30 if res <= 30 else 60
    d = local_day_slots(list(zip(times, dis)), tz, res)
    c = local_day_slots([(t, None if v is None else abs(v)) for t, v in zip(times, chg)], tz, res) if chg and any(v for v in chg if v) else {}
    out = {}
    for day, arr in d.items():
        if sum(1 for v in arr if v is not None) < len(arr) // 2:
            continue                                           # less than half a day published: left out
        rec = {'r': res, 'src': 'ec', 'd': arr}
        if day in c:
            rec['c'] = c[day]
        out[day] = rec
    return out


# ── ENTSO-E A75, psrType B25 ───────────────────────────────────────────
NS_RE = '{urn:iec62325.351:tc57wg16:451-6:generationloaddocument:3:0}'


def parse_entsoe_b25(xml_text, tz):
    """ENTSO-E A75 answer (psrType B25) → {local date: {'r', 'd', 'c'}}. A TimeSeries with inBiddingZone is the
    storage's output (discharge), one with outBiddingZone its consumption (charge)."""
    if not xml_text or 'Acknowledgement_MarketDocument' in xml_text:
        return {}
    root = ET.fromstring(xml_text)
    ns = root.tag.split('}')[0] + '}' if root.tag.startswith('{') else ''
    pts = {'d': [], 'c': []}
    res_seen = set()
    for ts in root.iter(ns + 'TimeSeries'):
        psr = ts.find(f'{ns}MktPSRType/{ns}psrType')
        if psr is not None and psr.text != 'B25':
            continue
        side = 'c' if ts.find(ns + 'outBiddingZone_Domain.mRID') is not None else 'd'
        for per in ts.iter(ns + 'Period'):
            start = datetime.strptime(per.find(f'{ns}timeInterval/{ns}start').text, '%Y-%m-%dT%H:%MZ').replace(tzinfo=timezone.utc)
            rtxt = per.find(ns + 'resolution').text   # PT15M, PT30M, PT60M
            step = int(rtxt[2:-1]) * (60 if rtxt.endswith('H') else 1)
            res_seen.add(step)
            for p in per.iter(ns + 'Point'):
                pos = int(p.find(ns + 'position').text)
                q = float(p.find(ns + 'quantity').text)
                pts[side].append((start + timedelta(minutes=step * (pos - 1)), q))
    if not pts['d']:
        return {}
    res = min(res_seen) if res_seen else 60
    res = 15 if res <= 15 else 30 if res <= 30 else 60
    d = local_day_slots(pts['d'], tz, res)
    c = local_day_slots(pts['c'], tz, res) if pts['c'] else {}
    out = {}
    for day, arr in d.items():
        if sum(1 for v in arr if v is not None) < len(arr) // 2:
            continue
        rec = {'r': res, 'src': 'entsoe', 'd': arr}
        if day in c:
            rec['c'] = c[day]
        out[day] = rec
    return out


def entsoe_get(area, d0, d1, tz):
    token = os.environ.get('ENTSOE_TOKEN')
    if not token:
        return None
    import requests   # already used by the ENTSO-E jobs
    z = ZoneInfo(tz)
    s = datetime(d0.year, d0.month, d0.day, tzinfo=z).astimezone(timezone.utc)
    e = datetime(d1.year, d1.month, d1.day, tzinfo=z).astimezone(timezone.utc) + timedelta(days=1)
    params = {'securityToken': token, 'documentType': 'A75', 'processType': 'A16', 'in_Domain': area,
              'psrType': 'B25', 'periodStart': s.strftime('%Y%m%d%H%M'), 'periodEnd': e.strftime('%Y%m%d%H%M')}
    for attempt in range(3):
        try:
            r = requests.get(ENTSOE_API, params=params, timeout=120)
            if r.status_code in (429, 500, 502, 503, 504):
                time.sleep(10 * (attempt + 1))
                continue
            if r.status_code == 400:      # "no matching data": an acknowledgement document
                return ''
            r.raise_for_status()
            return r.text
        except requests.RequestException as ex:   # the token never appears in what is printed
            print(f'    ENTSO-E {area}: {type(ex).__name__}')
            time.sleep(10)
    return None


# ── RTE éCO2mix (files written by scripts/fetch_rte_eco2mix.py) ─────────
def _rte_file(ym):
    p = os.path.join(RTE_DIR, ym + '.json')
    if not os.path.exists(p):
        return {}
    with open(p) as f:
        return json.load(f).get('days') or {}


def rte_days(ym):
    """France days of data/history/rte/<ym>.json that carry the battery fields: {date: rec}.
    RTE stamps a quarter-hour at its END (the value at 18:45 is 18:30-18:45): Energy-Charts, which republishes the same
    series, places it one quarter-hour earlier, and the battery output follows the day-ahead price best that way
    (Oct. 2026: correlation 0.95 with Energy-Charts shifted, 0.80 as stamped). So each value moves back one slot,
    the last quarter-hour of the day taking the first stamp of the next day."""
    days = _rte_file(ym)
    y, m = int(ym[:4]), int(ym[5:])
    nxt = _rte_file(f'{y + (m == 12)}-{m % 12 + 1:02d}')
    out = {}
    for ds, v in days.items():
        dis, chg = v.get('batteryDischarge'), v.get('batteryCharge')
        if not dis or sum(1 for x in dis if x is not None) < 48:
            continue
        d = date.fromisoformat(ds)
        tomorrow = days.get((d + timedelta(days=1)).isoformat()) or nxt.get((d + timedelta(days=1)).isoformat()) or {}

        def shift(arr, key, sign=1):
            first = (tomorrow.get(key) or [None])[0]
            vals = list(arr[1:96]) + [first]
            return [None if x is None else round(abs(float(x)) if sign < 0 else float(x), 1) for x in vals]
        rec = {'r': 15, 'src': 'rte', 'd': shift(dis, 'batteryDischarge')}
        if chg:
            rec['c'] = shift(chg, 'batteryCharge', -1)
        out[d] = rec
    return out


# ── files ──────────────────────────────────────────────────────────────
def month_path(zone, ym):
    return os.path.join(OUT_DIR, zone, ym + '.json')


def load_month(zone, ym):
    p = month_path(zone, ym)
    if os.path.exists(p):
        with open(p) as f:
            return json.load(f)
    return {'zone': zone, 'tz': ZONES[zone][2], 'unit': 'MW', 'days': {}}


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(obj, f, separators=(',', ':'), ensure_ascii=False)
    os.replace(tmp, path)


PRIORITY = {'rte': 3, 'entsoe': 2, 'ec': 1}   # France: RTE, the official publisher, wins over its republication


def store(zone, days):
    """merge {date: rec} into the month files; a day is replaced only by a source of the same or higher priority"""
    by_month = {}
    for d, rec in days.items():
        by_month.setdefault(d.strftime('%Y-%m'), {})[d.isoformat()] = rec
    for ym, recs in by_month.items():
        m = load_month(zone, ym)
        for k, rec in recs.items():
            old = m['days'].get(k)
            if old and PRIORITY.get(old.get('src'), 0) > PRIORITY.get(rec['src'], 0):
                continue
            m['days'][k] = rec
        m['days'] = dict(sorted(m['days'].items()))
        m['updated'] = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
        write_json(month_path(zone, ym), m)
    return len(days)


def months_between(a, b):
    y, m = a
    while (y, m) <= b:
        yield y, m
        m += 1
        if m == 13:
            y, m = y + 1, 1


def month_bounds(y, m):
    d0 = date(y, m, 1)
    d1 = (date(y + (m == 12), m % 12 + 1, 1) - timedelta(days=1))
    return d0, d1


def fetch_zone(zone, d0, d1):
    ec, area, tz = ZONES[zone][0], ZONES[zone][1], ZONES[zone][2]
    days = {}
    if ec:
        days = {d: r for d, r in parse_ec(ec_get(ec, d0, d1), tz).items() if d0 <= d <= d1}
    if not days and area:
        txt = entsoe_get(area, d0, d1, tz)
        if txt:
            days = {d: r for d, r in parse_entsoe_b25(txt, tz).items() if d0 <= d <= d1}
    if zone == 'FR':
        for ym in {d0.strftime('%Y-%m'), d1.strftime('%Y-%m')}:
            days.update({d: r for d, r in rte_days(ym).items() if d0 <= d <= d1})
    return days


def backfill(zones, today):
    for zone in zones:
        empty, n = 0, 0
        y, m = today.year, today.month
        while (y, m) >= FIRST_SEARCH:
            d0, d1 = month_bounds(y, m)
            d1 = min(d1, today)
            try:
                days = fetch_zone(zone, d0, d1)
            except Exception as e:
                print(f'  {zone} {y}-{m:02d}: {e}')
                days = {}
            if days:
                n += store(zone, days)
                empty = 0
            else:
                empty += 1
                if (n and empty >= 2) or (not n and empty >= 3):
                    break                                        # two empty months: the start of the data
            m -= 1
            if m == 0:
                y, m = y - 1, 12
        print(f'  {zone}: {n} days', flush=True)


def recent(zones, today, n_days=10):
    d0 = today - timedelta(days=n_days)
    for zone in zones:
        try:
            k = store(zone, fetch_zone(zone, d0, today))
            print(f'  {zone}: {k} days')
        except Exception as e:
            print(f'  {zone}: {e}')


# ── the figures of the page ───────────────────────────────────────────
def semester(d):
    return f'{d.year}-H{1 if d.month <= 6 else 2}'


def pct(sorted_vals, p):
    if not sorted_vals:
        return None
    k = (len(sorted_vals) - 1) * p / 100
    f, c = math.floor(k), math.ceil(k)
    v = sorted_vals[f] if f == c else sorted_vals[f] + (sorted_vals[c] - sorted_vals[f]) * (k - f)
    return round(v, 1)


def pearson(x, y):
    n = len(x)
    if n < 4:
        return None
    mx, my = sum(x) / n, sum(y) / n
    sxy = sum((a - mx) * (b - my) for a, b in zip(x, y))
    sx = math.sqrt(sum((a - mx) ** 2 for a in x))
    sy = math.sqrt(sum((b - my) ** 2 for b in y))
    if sx < 1e-9 or sy < 1e-9:
        return None
    return sxy / (sx * sy)


_price_cache = {}


def day_prices(zone, d):
    """the day-ahead price of zone on delivery day d: 96 quarter-hours on the zone's clock (None if missing)"""
    key = d.isoformat()
    if key not in _price_cache:
        p = os.path.join(DAILY_DIR, key + '.json')
        z = {}
        if os.path.exists(p):
            with open(p) as f:
                z = (json.load(f).get('zones') or {})
        _price_cache[key] = {k: v.get('hourly') for k, v in z.items() if isinstance(v, dict)}
    s = _price_cache[key].get(zone)
    if not s or len(s) != 96:
        return None
    return [None if v is None else float(v) for v in s]


def hours_of(arr, r):
    """slots at step r → 24 hourly means (None when the hour has no value)"""
    per = 60 // r
    out = []
    for h in range(24):
        v = [x for x in arr[h * per:(h + 1) * per] if x is not None]
        out.append(sum(v) / len(v) if v else None)
    return out


PCTS = (1, 5, 10, 25, 50, 75, 90, 95, 99)


def summarise_zone(zone, days):
    """days: {date: rec} → per semester figures"""
    pz = ZONES[zone][3]
    by_sem = {}
    for d in sorted(days):
        by_sem.setdefault(semester(d), []).append(d)
    out = {}
    for sem, ds in by_sem.items():
        hour_vals = [[] for _ in range(24)]                     # every published value, by local hour
        e_dis = e_chg = hrs = 0.0
        p_dis = p_hrs = 0.0                                     # the days that publish the charge too
        chg_days = 0
        peak = (None, None, None)
        top_e = top_tot = 0.0
        corrs = []
        res_set = set()
        for d in ds:
            rec = days[d]
            r, dis, chg = rec['r'], rec['d'], rec.get('c')
            res_set.add(r)
            per = 60 // r
            for i, v in enumerate(dis):
                if v is None:
                    continue
                hour_vals[i // per].append(v)
                e_dis += v * r / 60
                hrs += r / 60
                if peak[0] is None or v > peak[0]:
                    peak = (v, f'{d.isoformat()} {i * r // 60:02d}:{i * r % 60:02d}', r)
            if chg and any(v for v in chg if v):
                chg_days += 1
                e_chg += sum(v for v in chg if v is not None) * r / 60
                p_dis += sum(v for v in dis if v is not None) * r / 60
                p_hrs += sum(1 for v in chg if v is not None) * r / 60
            pr = day_prices(pz, d) if pz else None
            if pr:
                ph = hours_of(pr, 15)
                bh = hours_of(dis, r)
                ok = [h for h in range(24) if ph[h] is not None and bh[h] is not None]
                if len(ok) >= 20:
                    top4 = sorted(ok, key=lambda h: ph[h], reverse=True)[:4]
                    top_e += sum(bh[h] for h in top4)
                    top_tot += sum(bh[h] for h in ok)
                    # within the day, at the finest step both carry (a quarter-hour when the battery series has one)
                    if r == 15:
                        pairs = [(dis[i], pr[i]) for i in range(96) if dis[i] is not None and pr[i] is not None]
                    else:
                        pairs = [(bh[h], ph[h]) for h in ok]
                    c = pearson([a for a, _ in pairs], [b for _, b in pairs])
                    if c is not None:
                        corrs.append(c)
        mean = e_dis / hrs if hrs else None
        hmean = [round(sum(v) / len(v), 1) if v else None for v in hour_vals]
        hm = [v for v in hmean if v is not None]
        s = {'days': len(ds), 'first': ds[0].isoformat(), 'last': ds[-1].isoformat(), 'res': sorted(res_set),
             'mean': round(mean, 1) if mean is not None else None,
             'max': {'v': peak[0], 't': peak[1], 'r': peak[2]},
             'ratio': round(max(hm) / mean, 2) if hm and mean else None,
             'hourMean': hmean,
             'fan': {f'p{p}': [pct(sorted(v), p) for v in hour_vals] for p in PCTS},
             'energyGWh': round(e_dis / 1000, 1)}
        if top_tot > 0:
            s['top4'] = round(top_e / top_tot * 100, 1)
        if corrs:
            s['corr'] = round(sum(corrs) / len(corrs), 2)
            s['corrDays'] = len(corrs)
        if chg_days:
            # charge and returned ÷ drawn on the days that publish both; a ratio above 100 % (or charge on less than
            # 80 % of the days) means the charge series is incomplete at the source: said so, not shown as a yield
            s['chgDays'] = chg_days
            s['chgMean'] = round(e_chg / p_hrs, 1) if p_hrs else None
            s['chgGWh'] = round(e_chg / 1000, 1)
            if e_chg > 0:
                s['roundTrip'] = round(p_dis / e_chg * 100, 1)
            s['chgPartial'] = chg_days < 0.8 * len(ds) or (s.get('roundTrip') or 0) > 100
        out[sem] = s
    return out


def read_zone(zone):
    zdir = os.path.join(OUT_DIR, zone)
    days = {}
    if not os.path.isdir(zdir):
        return days
    for fn in sorted(os.listdir(zdir)):
        if fn.endswith('.json'):
            with open(os.path.join(zdir, fn)) as f:
                for k, v in json.load(f)['days'].items():
                    days[date.fromisoformat(k)] = v
    return days


def build_summary():
    zones = {}
    for zone, (ec, area, tz, pz, fr, en) in ZONES.items():
        days = read_zone(zone)
        if not days:
            continue
        srcs = {}
        for d, r in days.items():
            s = srcs.setdefault(r['src'], [d, d, 0])
            s[0], s[1], s[2] = min(s[0], d), max(s[1], d), s[2] + 1
        zones[zone] = {
            'fr': fr, 'en': en, 'tz': tz, 'priceZone': pz, 'original': ORIGINAL.get(zone),
            'first': min(days).isoformat(), 'last': max(days).isoformat(), 'days': len(days),
            'charge': any('c' in r and any(v for v in r['c'] if v) for r in days.values()),
            'sources': {k: {'name': SRC_NAME[k], 'first': v[0].isoformat(), 'last': v[1].isoformat(), 'days': v[2]} for k, v in srcs.items()},
            'res': sorted({r['r'] for r in days.values()}),
            'resFrom': {str(res): min(d for d, r in days.items() if r['r'] == res).isoformat() for res in {r['r'] for r in days.values()}},
            'semesters': summarise_zone(zone, days),
        }
    order = ['FR'] + sorted((z for z in zones if z != 'FR'), key=lambda z: -max((s.get('mean') or 0) for s in zones[z]['semesters'].values()))
    write_json(SUMMARY, {
        'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'unit': 'MW', 'order': [z for z in order if z in zones],
        'note': 'discharge (injection) and charge of grid batteries as published by the operators; hours on each zone\'s own clock',
        'zones': zones,
    })
    print(f'  summary: {len(zones)} zones → {os.path.relpath(SUMMARY, ROOT)}')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--backfill', action='store_true')
    ap.add_argument('--summary-only', action='store_true')
    ap.add_argument('--zones', help='comma-separated zone codes (default: all)')
    ap.add_argument('--days', type=int, default=10)
    a = ap.parse_args()
    zones = a.zones.split(',') if a.zones else list(ZONES)
    bad = [z for z in zones if z not in ZONES]
    if bad:
        sys.exit(f'unknown zones: {bad}')
    if not a.summary_only:
        today = datetime.now(ZoneInfo('Europe/Paris')).date()
        if a.backfill:
            backfill(zones, today)
        else:
            recent(zones, today, a.days)
    build_summary()


if __name__ == '__main__':
    main()
