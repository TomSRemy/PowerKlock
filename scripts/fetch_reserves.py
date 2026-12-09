#!/usr/bin/env python3
"""What a battery is paid for holding reserve in France, and the cost of money, day by day.

  * FCR: the common European auction (regelleistung.net results export, one file per delivery day): the French
    settlement capacity price of each 4-hour block, EUR per MW per block; a day's value = the sum of its 6 blocks.
  * aFRR: price of reserved balancing capacity in France on the ENTSO-E Transparency Platform (A15, processType
    A51, procured balancing capacity), when RTE publishes it (needs ENTSOE_TOKEN; the answer is kept in diag either way).
    The platform answers at most 100 instances per call: each day is asked in windows of an hour or so (afrr_days).
    Since Dec. 2026 these heavy calls mostly end in HTTP 599 (the platform's gateway times out reaching its database).
  * aFRR energy: the price France pays for activated aFRR, i.e. the PICASSO cross-border marginal price of the RTE area
    (columns RTE_POS / RTE_NEG of the CBMP files TransnetBW publishes for the platform, every 4 seconds, no key).
  * Euro area 10-year AAA spot rate (ECB data API), the base of a battery's debt rate.

Error messages never carry the token (scrub): diag is committed to a public repository.

Writes data/history/reserves_fr.json:
  {"updated", "source", "diag", "fcr": {"YYYY-MM-DD": EUR/MW/day}, "afrr": {"YYYY-MM-DD": {"up", "down"}},
   "afrr_energy": {"YYYY-MM-DD": {"up", "down", "up_max", "down_min", "up_qh_max", "up_share", "down_share"}},
   "rate10y": {"YYYY-MM-DD": percent}}
  and the aFRR energy quarter-hours in data/history/fr_afrr_energy/YYYY-MM.json: {"days": {D: {"up": [96], "down": [96]}}}

    python scripts/fetch_reserves.py                 # the last 21 days (the whole history if no file yet)
    python scripts/fetch_reserves.py --since 2022-01-01
"""
import io
import json
import os
import re
import sys
import time
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'history', 'reserves_fr.json')
FCR_URL = 'https://www.regelleistung.net/apps/cpp-publisher/api/v1/download/tenders/resultsoverview'
ECB_URL = 'https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y'
DIAG = []


COUNTRIES = {'AUSTRIA': 'AT', 'BELGIUM': 'BE', 'DENMARK': 'DK_W', 'FRANCE': 'FR', 'GERMANY': 'DE_LU', 'NETHERLANDS': 'NL',
             'SLOVENIA': 'SI', 'SWITZERLAND': 'CH', 'CZECH_REPUBLIC': 'CZ'}   # FCR settlement price columns → bidding zone


def xlsx(d, product):
    """Rows of the regelleistung.net results export of one delivery day (header first), or None."""
    import openpyxl
    for k in range(3):
        try:
            r = requests.get(FCR_URL, params={'date': d.isoformat(), 'exportFormat': 'xlsx', 'market': 'CAPACITY', 'productTypes': product}, timeout=40)
        except requests.RequestException as e:
            DIAG.append(f'{product} {d}: {str(e)[:80]}')
            time.sleep(3 * (k + 1))
            continue
        if r.status_code == 200 and r.content[:2] == b'PK':
            return list(openpyxl.load_workbook(io.BytesIO(r.content), read_only=True).active.iter_rows(values_only=True))
        if r.status_code in (429, 500, 502, 503) and k < 2:
            time.sleep(5 * (k + 1))
            continue
        DIAG.append(f'{product} {d}: HTTP {r.status_code}')
        return None
    return None


def num(x):
    """A price cell: a number, or None for an empty or '-' cell."""
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def eu_day(d):
    """FCR block prices of every country of the cooperation (EUR/MW per 4-hour block, 6 blocks in order) and the
    German aFRR capacity prices (average of the accepted bids, EUR/MW/h, 6 blocks per direction)."""
    out = {}
    rows = xlsx(d, 'FCR')
    if rows and len(rows) > 1:
        h = list(rows[0])
        pn = h.index('PRODUCTNAME') if 'PRODUCTNAME' in h else None
        body = sorted(rows[1:], key=lambda r: str(r[pn])) if pn is not None else rows[1:]
        for c, z in COUNTRIES.items():
            col = c + '_SETTLEMENTCAPACITY_PRICE_[EUR/MW]'
            if col in h:
                v = [num(r[h.index(col)]) for r in body]
                if len(v) == 6 and all(x is not None for x in v):
                    out.setdefault('fcr', {})[z] = [round(x, 2) for x in v]
    rows = xlsx(d, 'aFRR')
    if rows and len(rows) > 1:
        h = list(rows[0])
        if 'GERMANY_AVERAGE_CAPACITY_PRICE_[(EUR/MW)/h]' in h and 'PRODUCT' in h:
            j, pi = h.index('GERMANY_AVERAGE_CAPACITY_PRICE_[(EUR/MW)/h]'), h.index('PRODUCT')
            for side, tag in (('up', 'POS'), ('down', 'NEG')):
                b = sorted((str(r[pi]), num(r[j])) for r in rows[1:] if str(r[pi]).startswith(tag))
                if len(b) == 6 and all(v is not None for _, v in b):
                    out.setdefault('afrr_de', {})[side] = [round(v, 2) for _, v in b]
    return out


def fcr_day(d):
    """EUR per MW for the whole delivery day in France (sum of the 4-hour blocks), or None."""
    import openpyxl
    for k in range(3):
        try:
            r = requests.get(FCR_URL, params={'date': d.isoformat(), 'exportFormat': 'xlsx', 'market': 'CAPACITY', 'productTypes': 'FCR'}, timeout=40)
        except requests.RequestException as e:
            DIAG.append(f'FCR {d}: {str(e)[:80]}')
            time.sleep(3 * (k + 1))
            continue
        if r.status_code != 200 or r.content[:2] != b'PK':
            if r.status_code in (429, 500, 502, 503) and k < 2:
                time.sleep(5 * (k + 1))
                continue
            DIAG.append(f'FCR {d}: HTTP {r.status_code}')
            return None
        rows = list(openpyxl.load_workbook(io.BytesIO(r.content), read_only=True).active.iter_rows(values_only=True))
        if len(rows) < 2:
            return None
        h = list(rows[0])
        try:
            j = h.index('FRANCE_SETTLEMENTCAPACITY_PRICE_[EUR/MW]')
        except ValueError:
            DIAG.append(f'FCR {d}: no French price column')
            return None
        pn = h.index('PRODUCTNAME') if 'PRODUCTNAME' in h else None
        body = sorted(rows[1:], key=lambda r: str(r[pn])) if pn is not None else rows[1:]   # NEGPOS_00_04 … NEGPOS_20_24
        v = [num(r[j]) for r in body if num(r[j]) is not None]
        if not v:
            return None
        dm = h.index('FRANCE_DEMAND_[MW]') if 'FRANCE_DEMAND_[MW]' in h else None
        mw = [num(r[dm]) for r in rows[1:] if dm is not None and num(r[dm]) is not None]
        # blocks of 4 hours: 6 a day; a day with fewer blocks published is scaled to 24 h
        return round(sum(v) * 6 / len(v), 2), (round(sum(mw) / len(mw)) if mw else None), ([round(x, 2) for x in v] if len(v) == 6 else None)
    return None


FR_AREA = '10YFR-RTE------C'
AFRR_FROM = date(2026, 1, 20)   # the first day of the FCR history: aFRR is filled back to it
TOO_MANY = re.compile(r'number of instances \((\d+)\) exceeds the allowed maximum \((\d+)\)')
QH = timedelta(minutes=15)
CALL_BUDGET = 480          # ENTSO-E calls per run for aFRR (the platform allows 400 a minute; we pace well below)
MARKET_TYPES = ('A01', 'A13', 'A02', 'A03', 'A04', 'A06')   # Type_MarketAgreement.Type: daily, hourly, weekly, monthly, yearly, long term


class BudgetSpent(Exception):
    pass


def _local(tag):
    return tag.split('}')[-1]


def a15_points(xml_text):
    """Points of an A15 answer (procured balancing capacity): [(key, side, utc start, utc end, EUR/MW/h, MW or None)].
    key = (TimeSeries mRID, side, period start, position): a point returned by two overlapping windows counts once."""
    out = []
    if not xml_text:
        return out
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return out
    for ts in (e for e in root.iter() if _local(e.tag) == 'TimeSeries'):
        mrid = dr = ''
        for c in ts:
            t = _local(c.tag)
            if t == 'mRID':
                mrid = (c.text or '').strip()
            elif t == 'flowDirection.direction':
                dr = (c.text or '').strip()
        side = 'up' if dr == 'A01' else 'down' if dr == 'A02' else 'sym'
        for per in (e for e in ts.iter() if _local(e.tag) == 'Period'):
            start = res = None
            for e in per.iter():
                t = _local(e.tag)
                if t == 'start' and start is None:
                    try:
                        start = datetime.strptime(e.text.strip(), '%Y-%m-%dT%H:%MZ').replace(tzinfo=timezone.utc)
                    except (AttributeError, ValueError):
                        pass
                elif t == 'resolution':
                    res = (e.text or '').strip()
            if start is None:
                continue
            m = re.match(r'PT(\d+)M$', res or '')
            step = int(m.group(1)) if m else 60 if res == 'PT1H' else 1440 if res == 'P1D' else 15
            for pt in (e for e in per if _local(e.tag) == 'Point'):
                pos = price = qty = None
                for c in pt:
                    t = _local(c.tag)
                    try:
                        if t == 'position':
                            pos = int(c.text)
                        elif t == 'procurement_Price.amount':
                            price = float(c.text)
                        elif t == 'quantity':
                            qty = float(c.text)
                    except (TypeError, ValueError):
                        pass
                if pos is None or price is None:
                    continue
                a = start + timedelta(minutes=step * (pos - 1))
                out.append(((mrid, side, start.isoformat(), pos), side, a, a + timedelta(minutes=step), price, qty))
    return out


def day_average(points, t0, t1):
    """{'up', 'down'(, 'sym')}: EUR/MW/h over the delivery day [t0, t1), weighted by the procured MW when every point
    carries one (a plain mean otherwise); a point counts once even if two windows returned it."""
    seen, by = set(), {}
    for key, side, a, b, price, qty in points:
        if key in seen or not (a < t1 and b > t0):
            continue
        seen.add(key)
        by.setdefault(side, []).append((price, qty))
    out = {}
    for side, v in sorted(by.items()):
        if all(q is not None and q > 0 for _, q in v):
            out[side] = round(sum(p * q for p, q in v) / sum(q for _, q in v), 2)
        else:
            out[side] = round(sum(p for p, _ in v) / len(v), 2)
    return out


def split_window(t0, t1, n):
    """[t0, t1) cut into n parts on quarter-hour boundaries (at least one quarter-hour each)."""
    q = max(1, int((t1 - t0) / QH))
    n = max(1, min(n, q))
    cuts = [t0 + QH * round(q * i / n) for i in range(n + 1)]
    return [(a, b) for a, b in zip(cuts, cuts[1:]) if b > a]


def a15_window(fetch, t0, t1, state, extra=None):
    """Every point of [t0, t1). ENTSO-E answers at most 100 instances per call (« The number of instances (1339) exceeds
    the allowed maximum (100) », every day since 8 Oct. 2026): such a window is cut into smaller ones sized from the
    count it gave; a single quarter-hour still too big is asked once per market agreement type.
    state: {'calls': calls made this run, 'hours': the window size that worked}."""
    if state['calls'] >= CALL_BUDGET:
        raise BudgetSpent()
    params = {'documentType': 'A15', 'processType': 'A51', 'area_Domain': FR_AREA,
              'periodStart': t0.strftime('%Y%m%d%H%M'), 'periodEnd': t1.strftime('%Y%m%d%H%M')}
    if extra:
        params.update(extra)
    state['calls'] += 1
    try:
        return a15_points(fetch(params))
    except RuntimeError as e:
        m = TOO_MANY.search(str(e))
        if not m:
            raise
        n, cap = int(m.group(1)), max(1, int(m.group(2)))
    if t1 - t0 > QH:
        parts = split_window(t0, t1, -(-n * 5 // (cap * 4)))    # aim at 80 % of the cap: the count varies within a day
        state['hours'] = min(state['hours'], max(0.25, (parts[0][1] - parts[0][0]) / timedelta(hours=1)))
        return [p for a, b in parts for p in a15_window(fetch, a, b, state, extra)]
    if extra:
        raise RuntimeError(f'{n} instances in one quarter-hour for one market agreement type')
    return [p for mt in MARKET_TYPES for p in a15_window(fetch, t0, t1, state, {'type_MarketAgreement.Type': mt})]


def afrr_days(days, fetch, scrub=str, tz=None, pause=0.15):
    """{day: {'up', 'down'}} EUR/MW/h, asking each day in windows below the platform's cap; the window size learnt on
    one day is used from the start on the next, so a run spends about 24 calls a day (CALL_BUDGET per run)."""
    tz = tz or ZoneInfo('Europe/Paris')
    out, fails, state = {}, 0, {'calls': 0, 'hours': 24.0}
    for d in days:
        t0 = datetime(d.year, d.month, d.day, tzinfo=tz).astimezone(timezone.utc)
        t1 = (datetime(d.year, d.month, d.day, tzinfo=tz) + timedelta(days=1)).astimezone(timezone.utc)
        n = max(1, round((t1 - t0) / timedelta(hours=state['hours'])))
        try:
            pts = [p for a, b in split_window(t0, t1, n) for p in a15_window(fetch, a, b, state)]
        except BudgetSpent:
            DIAG.append(f'aFRR A15: {CALL_BUDGET} calls spent at {d}, the older days next run')
            break
        except Exception as e:
            DIAG.append(f'aFRR A15 {d}: {scrub(e)[:200]}')
            fails += 1
            if fails >= 3:
                break
            continue
        v = day_average(pts, t0, t1)
        if v:
            out[d.isoformat()] = v
        if pause:
            time.sleep(pause)
    DIAG.append(f'aFRR A15: {len(out)} days with prices out of {len(days)} asked, {state["calls"]} calls, windows of {state["hours"]:g} h')
    return out


def afrr(days):
    """French aFRR procured capacity prices (ENTSO-E, procured balancing capacity GL EB 12.3.F: A15, processType A51),
    EUR/MW/h per delivery day and direction, weighted by the procured MW."""
    if not os.environ.get('ENTSOE_TOKEN'):
        DIAG.append('aFRR: no ENTSOE_TOKEN here')
        return {}
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from fetch_fr_imbalance_cost import fetch, scrub, PARIS
    return afrr_days(days, fetch, scrub, PARIS)


PICASSO_URL = 'https://api.transnetbw.de/picasso-cbmp/csv'   # public, no key; robots.txt allows every path
AFRR_E_DIR = os.path.join(ROOT, 'data', 'history', 'fr_afrr_energy')
CYCLE_S = 4          # PICASSO clears aFRR energy every 4 seconds: 21 600 cycles in a 24-hour day


def cbmp_day(text, d, tz=None):
    """French aFRR energy prices of delivery day d from one PICASSO CBMP file (TransnetBW, ';' separated, one row per
    4-second optimisation cycle, columns RTE_POS / RTE_NEG in EUR/MWh, 'N/A' when that direction has no price).
    → ({'up', 'down', 'up_max', 'down_min', 'up_qh_max', 'up_share', 'down_share'}, {'up': [96], 'down': [96]}) or None.
    Daily figures are plain means over the cycles that carry a price in that direction (PICASSO publishes no volume);
    the quarter-hours are the mean of their cycles, Paris time, 25- and 23-hour days folded on 96 like
    fr_imbalance_price. None when the file lacks the RTE columns or a tenth of the day's cycles."""
    tz = tz or ZoneInfo('Europe/Paris')
    lines = (text or '').lstrip('﻿').splitlines()
    if not lines:
        return None
    h = [c.strip().strip('"') for c in lines[0].split(';')]
    if 'RTE_POS' not in h or 'RTE_NEG' not in h:
        return None
    ip, ineg = h.index('RTE_POS'), h.index('RTE_NEG')
    t0 = datetime(d.year, d.month, d.day, tzinfo=tz)
    t1 = (t0 + timedelta(days=1)).astimezone(timezone.utc)
    t0 = t0.astimezone(timezone.utc)
    acc = {'up': [[0.0, 0] for _ in range(96)], 'down': [[0.0, 0] for _ in range(96)]}
    vals, n = {'up': [], 'down': []}, 0
    for ln in lines[1:]:
        c = ln.split(';')
        try:
            t = datetime.fromisoformat(c[0].strip().replace('Z', '+00:00'))
        except (ValueError, IndexError):
            continue
        if not (t0 <= t < t1):
            continue
        n += 1
        loc = t.astimezone(tz)
        i = loc.hour * 4 + loc.minute // 15
        for side, j in (('up', ip), ('down', ineg)):
            try:
                v = float(c[j])
            except (ValueError, IndexError):
                continue
            vals[side].append(v)
            acc[side][i][0] += v
            acc[side][i][1] += 1
    if n < 0.9 * (t1 - t0).total_seconds() / CYCLE_S:
        return None
    qh = {s: [round(a / k, 2) if k else None for a, k in acc[s]] for s in acc}
    up, dn = vals['up'], vals['down']
    day = {'up': round(sum(up) / len(up), 2) if up else None, 'down': round(sum(dn) / len(dn), 2) if dn else None,
           'up_max': max(up) if up else None, 'down_min': min(dn) if dn else None,
           'up_qh_max': max((x for x in qh['up'] if x is not None), default=None),
           'up_share': round(100 * len(up) / n, 1), 'down_share': round(100 * len(dn) / n, 1)}
    return day, qh


def afrr_energy(days, get=None, pause=1.0):
    """{day: summary} and {day: quarter-hours} of French aFRR energy prices (PICASSO cross-border marginal prices of
    the RTE area), one file per Paris delivery day; three failures in a row stop the run (the next one resumes)."""
    get = get or (lambda d: requests.get(PICASSO_URL, params={'date': d.isoformat()}, timeout=120))
    out, qhs, fails = {}, {}, 0
    for d in days:
        try:
            r = get(d)
            if r.status_code != 200:
                raise RuntimeError(f'HTTP {r.status_code}')
            r.encoding = 'utf-8-sig'
            v = cbmp_day(r.text, d)
        except Exception as e:
            DIAG.append(f'aFRR energy (PICASSO) {d}: {str(e)[:120]}')
            fails += 1
            if fails >= 3:
                break
            continue
        fails = 0
        if v:
            out[d.isoformat()], qhs[d.isoformat()] = v
        else:
            DIAG.append(f'aFRR energy (PICASSO) {d}: incomplete day or no RTE column')
        if pause:
            time.sleep(pause)
    DIAG.append(f'aFRR energy (PICASSO): {len(out)} days out of {len(days)} asked')
    return out, qhs


def save_afrr_energy_qh(qhs):
    """Merge quarter-hour aFRR energy prices into data/history/fr_afrr_energy/YYYY-MM.json."""
    by_month = {}
    for d, v in qhs.items():
        by_month.setdefault(d[:7], {})[d] = v
    if by_month:
        os.makedirs(AFRR_E_DIR, exist_ok=True)
    for m, dd in by_month.items():
        path = os.path.join(AFRR_E_DIR, m + '.json')
        j = json.load(open(path)) if os.path.exists(path) else {}
        days = j.get('days', {})
        days.update(dd)
        j = {'source': 'PICASSO aFRR cross-border marginal prices, RTE area (TransnetBW, api.transnetbw.de/picasso-cbmp)',
             'unit': 'EUR/MWh, Paris time, 96 quarter-hours (DST days folded), mean of the 4-second cycles with a price; '
                     'up = upward aFRR (RTE_POS), down = downward aFRR (RTE_NEG); null when no cycle had a price',
             'days': dict(sorted(days.items()))}
        with open(path, 'w') as f:
            json.dump(j, f, separators=(',', ':'))


def rate10y(start):
    try:
        r = requests.get(ECB_URL, params={'format': 'csvdata', 'startPeriod': start}, timeout=40)
        r.raise_for_status()
    except requests.RequestException as e:
        DIAG.append(f'ECB: {str(e)[:120]}')
        return {}
    lines = r.text.strip().split('\n')
    h = lines[0].split(',')
    i, j = h.index('TIME_PERIOD'), h.index('OBS_VALUE')
    out = {}
    for ln in lines[1:]:
        c = ln.split(',')
        try:
            out[c[i]] = round(float(c[j]), 3)
        except (ValueError, IndexError):
            pass
    return out


def main():
    old = json.load(open(OUT)) if os.path.exists(OUT) else {}
    fcr, af, rt, dem, blk = old.get('fcr', {}), old.get('afrr', {}), old.get('rate10y', {}), old.get('fcr_mw', {}), old.get('fcr_blocks', {})
    eu = old.get('eu', {})
    today = datetime.now(timezone.utc).date()
    if '--since' in sys.argv:
        d0 = date.fromisoformat(sys.argv[sys.argv.index('--since') + 1])
    else:
        d0 = today - timedelta(days=21) if fcr else date(2026, 1, 1)   # the public export starts in January 2026
    d = d0
    while d <= today + timedelta(days=1):        # the next day's auction is held the day before
        v = fcr_day(d)
        if v is not None:
            fcr[d.isoformat()] = v[0]
            if v[1] is not None:
                dem[d.isoformat()] = v[1]
            if v[2]:
                blk[d.isoformat()] = v[2]
        e = eu_day(d)
        if e:
            eu[d.isoformat()] = e
        d += timedelta(days=1)
    # aFRR energy first (PICASSO, the source that answers), then the ENTSO-E capacity attempt
    # aFRR energy (PICASSO, no key): finished Paris days only, the last 3 again, then up to 10 older missing days (9 Dec. 2026: 30 days of 6 MB files and the ENTSO-E retries ran past the job's 30 minutes)
    ae = old.get('afrr_energy', {})
    paris_today = datetime.now(ZoneInfo('Europe/Paris')).date()
    want_e = [paris_today - timedelta(days=i) for i in range(1, (paris_today - AFRR_FROM).days + 1)]
    ask_e = want_e[:3] + [x for x in want_e[3:] if x.isoformat() not in ae][:10]
    got, qhs = afrr_energy(ask_e)
    ae.update(got)
    save_afrr_energy_qh(qhs)
    # aFRR: the last 7 days again, plus up to 60 older missing days per run (the history fills in over a few runs)
    # (6 Dec. 2026) back to AFRR_FROM, newest first: the recent days are never left out when the call budget runs out
    want = [today - timedelta(days=i) for i in range(-1, (today - AFRR_FROM).days + 1)]
    miss = [x for x in want[8:] if x.isoformat() not in af]
    # no backfill while ENTSO-E has never answered (af empty): its 599s ate the job's 30 minutes (9 Dec. 2026)
    ask = want[:8] + (miss[:60] if af else [])
    for k, v in afrr(ask).items():
        af[k] = v
    rt.update(rate10y((d0 - timedelta(days=7)).isoformat()))
    out = {'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
           'source': 'regelleistung.net (FCR common auction, French settlement price) · ENTSO-E Transparency (aFRR procured capacity A15/A51, France) · PICASSO aFRR cross-border marginal prices, RTE area (TransnetBW API, aFRR energy) · ECB data API (euro area AAA 10-year spot rate)',
           'unit': 'fcr: EUR per MW per delivery day · fcr_mw: French FCR need, MW · fcr_blocks: the 6 block prices of the day in order, EUR/MW per 4-hour block · eu: per day, fcr {zone: 6 blocks EUR/MW} and afrr_de {up, down: 6 blocks EUR/MW/h} · afrr: EUR per MW per hour · afrr_energy: French aFRR energy price per Paris day, EUR/MWh: up / down = mean over the 4-second PICASSO cycles with a price in that direction, up_max / down_min = extreme cycle, up_qh_max = highest quarter-hour mean, up_share / down_share = percent of cycles with a price (quarter-hours in data/history/fr_afrr_energy/) · rate10y: percent',
           'diag': DIAG[-30:], 'fcr': dict(sorted(fcr.items())), 'fcr_mw': dict(sorted(dem.items())), 'fcr_blocks': dict(sorted(blk.items())), 'eu': dict(sorted(eu.items())), 'afrr': dict(sorted(af.items())), 'afrr_energy': dict(sorted(ae.items())), 'rate10y': dict(sorted(rt.items()))}
    out['diag'] = [re.sub(r'securityToken=[^&\s]+', 'securityToken=***', x) for x in out['diag']]
    with open(OUT, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    last = sorted(fcr)[-365:]
    print(f'FCR {len(fcr)} days, last 365 days {sum(fcr[k] for k in last) / 1000:.1f} kEUR/MW · aFRR {len(af)} days · rate {len(rt)} days')
    print('\n'.join(DIAG[-8:]))


if __name__ == '__main__':
    main()
