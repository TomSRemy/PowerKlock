#!/usr/bin/env python3
"""What a battery is paid for holding reserve in France, and the cost of money, day by day.

  * FCR: the common European auction (regelleistung.net results export, one file per delivery day): the French
    settlement capacity price of each 4-hour block, EUR per MW per block; a day's value = the sum of its 6 blocks.
    Days the export does not hold (it starts on 20 Jan. 2026) come from RTE's own publication of the same auction.
  * aFRR capacity: the results of RTE's daily national auction, published on RTE's Services Portal (« Capacités
    d'équilibrage › Réserves contractualisées », public page, no key): one reserve price per hour and direction
    (upward, downward), with the MW offered and contracted. The portal gives the price per MW for each 15-minute
    step; × 4 = EUR per MW per hour. The auction's results start on 1 Jan. 2026.
    ENTSO-E (A15 / A51, procured balancing capacity) never gave a French price: it lists every bid, more than its
    100 instances per call even for one quarter-hour, and since Dec. 2026 its gateway times out (HTTP 599). It is
    asked only when RTE gives nothing, for the last days and for a few minutes at most.
  * aFRR energy: the price France pays for activated aFRR, i.e. the PICASSO cross-border marginal price of the RTE area
    (columns RTE_POS / RTE_NEG of the CBMP files TransnetBW publishes for the platform, every 4 seconds, no key).
  * Capacity mechanism: the clearing price of RTE's capacity auctions per delivery period (RTE Services Portal) and
    the over-the-counter price of capacity guarantees per delivery year (RTE's registry on ODRÉ, open licence).
  * Euro area 10-year AAA spot rate (ECB data API), the base of a battery's debt rate.

The file is written after each source and the whole run stops asking after BUDGET_S seconds: one source that hangs no
longer loses the others (8 to 11 Dec. 2026: ENTSO-E's time-outs ran past the job's 30 minutes and nothing was written).
Error messages never carry the token (scrub): diag is committed to a public repository.

Writes data/history/reserves_fr.json:
  {"updated", "source", "diag", "fcr": {"YYYY-MM-DD": EUR/MW/day}, "afrr": {"YYYY-MM-DD": {"up", "down"}},
   "afrr_blocks": {"YYYY-MM-DD": {"up": [6], "down": [6]}}, "afrr_mw": {"YYYY-MM-DD": {"up", "down"}},
   "afrr_energy": {"YYYY-MM-DD": {"up", "down", "up_max", "down_min", "up_qh_max", "up_share", "down_share"}},
   "capacity": {"auctions": {...}, "otc": {...}}, "rate10y": {"YYYY-MM-DD": percent}}
  and the aFRR energy quarter-hours in data/history/fr_afrr_energy/YYYY-MM.json: {"days": {D: {"up": [96], "down": [96]}}}

    python scripts/fetch_reserves.py                 # the last 21 days (the whole history if no file yet)
    python scripts/fetch_reserves.py --since 2022-01-01
    python scripts/fetch_reserves.py --rte-since 2025-01-01   # RTE's auction results again from that day (backfill)
    python scripts/fetch_reserves.py --energy-days 400        # up to 400 older missing days of aFRR energy (backfill)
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
AFRR_FROM = date(2026, 1, 1)    # aFRR energy is filled back to the first day of RTE's daily aFRR capacity auction (the stack's first day)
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
    if state['calls'] >= CALL_BUDGET or (state.get('until') and time.monotonic() > state['until']):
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


def afrr_days(days, fetch, scrub=str, tz=None, pause=0.15, seconds=None):
    """{day: {'up', 'down'}} EUR/MW/h, asking each day in windows below the platform's cap; the window size learnt on
    one day is used from the start on the next, so a run spends about 24 calls a day (CALL_BUDGET per run, and
    `seconds` of wall clock when given)."""
    tz = tz or ZoneInfo('Europe/Paris')
    out, fails, state = {}, 0, {'calls': 0, 'hours': 24.0, 'until': time.monotonic() + seconds if seconds else None}
    for d in days:
        t0 = datetime(d.year, d.month, d.day, tzinfo=tz).astimezone(timezone.utc)
        t1 = (datetime(d.year, d.month, d.day, tzinfo=tz) + timedelta(days=1)).astimezone(timezone.utc)
        n = max(1, round((t1 - t0) / timedelta(hours=state['hours'])))
        try:
            pts = [p for a, b in split_window(t0, t1, n) for p in a15_window(fetch, a, b, state)]
        except BudgetSpent:
            DIAG.append(f'aFRR A15: {state["calls"]} calls spent at {d}' + (' (time allowed over)' if state['calls'] < CALL_BUDGET else '') + ', the older days next run')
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


def afrr(days, seconds=180):
    """French aFRR procured capacity prices (ENTSO-E, procured balancing capacity GL EB 12.3.F: A15, processType A51),
    EUR/MW/h per delivery day and direction, weighted by the procured MW. The fallback when RTE's portal gives
    nothing: one try per call (no retry on a time-out) and `seconds` of wall clock at most."""
    if not os.environ.get('ENTSOE_TOKEN'):
        DIAG.append('aFRR: no ENTSOE_TOKEN here')
        return {}
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from fetch_fr_imbalance_cost import fetch, scrub, PARIS
    return afrr_days(days, lambda p: fetch(p, tries=1), scrub, PARIS, seconds=seconds)


# ── RTE Services Portal: results of the reserve auctions (public page « Capacités d'équilibrage », no key) ──
RTE_URL = 'https://www.services-rte.com/api/public/racoon/procuredReserves'
RTE_UA = {'User-Agent': 'PowerKlock (powerklock.com) reserve prices', 'Accept': 'application/json'}
RTE_AFRR_FROM = date(2026, 1, 1)    # first delivery day of RTE's daily aFRR capacity auction on the portal
RTE_FCR_FROM = date(2025, 1, 1)     # FCR days before the regelleistung.net export (20 Jan. 2026) are taken from RTE
RTE_SPAN = 7                        # days per call (about 0.8 MB)


def rte_days(doc, tz=None):
    """Delivery days (Paris) of one answer of RTE's « réserves contractualisées »:
    {day: {'afrr': {'up', 'down'}, 'afrr_blocks': {'up': [6], 'down': [6]}, 'afrr_hours': {'up': [24], 'down': [24]},
           'afrr_mw': {'up', 'down'},
           'fcr': EUR/MW/day, 'fcr_blocks': [6]}}.
    The portal gives one row per time step (15 minutes), reserve, product, direction: `price` in EUR per MW for the
    step, `quantity` the MW contracted. aFRR (product STD, daily auction): EUR/MW/h = price × 60 ÷ step; a day = the
    plain mean of its steps (what 1 MW held all day earned per hour), a block = the mean of its 4 hours, Paris time.
    FCR: the day = the sum of its steps, a block = the sum of its 4 hours (the same figures as regelleistung.net).
    A direction or a reserve whose day lacks a step is left out: no partial day."""
    tz = tz or ZoneInfo('Europe/Paris')
    step = int((doc or {}).get('timeStep') or 15)
    acc = {}
    for x in (doc or {}).get('values') or []:
        rt, dr = x.get('reserveType'), x.get('direction')
        if x.get('productType') != 'STD' or x.get('temporality') != 'DAILY' or x.get('price') is None:
            continue
        key = {('AFRR', 'UP'): 'up', ('AFRR', 'DOWN'): 'down', ('FCR', 'UP_DOWN'): 'fcr'}.get((rt, dr))
        if not key:
            continue
        try:
            t = datetime.fromisoformat(x['startDate']).astimezone(tz)
            p = float(x['price'])
        except (KeyError, TypeError, ValueError):
            continue
        q = x.get('quantity')
        acc.setdefault(t.date(), {}).setdefault(key, {})[t.astimezone(timezone.utc)] = (t.hour // 4, p, q)
    out = {}
    for d, sides in acc.items():
        t0 = datetime(d.year, d.month, d.day, tzinfo=tz)
        want = round(((t0 + timedelta(days=1)).astimezone(timezone.utc) - t0.astimezone(timezone.utc)) / timedelta(minutes=step))
        o = {}
        for key, pts in sides.items():
            if len(pts) != want:
                continue
            v = list(pts.values())
            by = [[p for b, p, _ in v if b == i] for i in range(6)]
            if not all(by):
                continue
            if key == 'fcr':
                o['fcr'] = round(sum(p for _, p, _ in v), 2)
                o['fcr_blocks'] = [round(sum(b), 2) for b in by]
            else:
                k = 60 / step
                o.setdefault('afrr', {})[key] = round(k * sum(p for _, p, _ in v) / len(v), 2)
                o.setdefault('afrr_blocks', {})[key] = [round(k * sum(b) / len(b), 2) for b in by]
                # the product of the auction is the hour: one price per hour of the day, in time order (23, 24 or 25)
                hrs = {}
                for t in sorted(pts):
                    hrs.setdefault(t.replace(minute=0, second=0, microsecond=0), []).append(pts[t][1])
                o.setdefault('afrr_hours', {})[key] = [round(k * sum(x) / len(x), 2) for x in hrs.values()]
                mw = [q for _, _, q in v if q is not None]
                if mw:
                    o.setdefault('afrr_mw', {})[key] = round(sum(mw) / len(mw))
        if o:
            out[d.isoformat()] = o
    return out


HOURS_OUT = os.path.join(ROOT, 'data', 'history', 'fr_afrr_hours.json')


def load_afrr_hours():
    try:
        return json.load(open(HOURS_OUT)).get('days') or {}
    except (OSError, ValueError):
        return {}


def save_afrr_hours(days):
    """data/history/fr_afrr_hours.json: the hourly prices of RTE's daily aFRR capacity auction (the product is the
    hour), read by scripts/bess_optim.py for the battery's revenue stack; kept out of reserves_fr.json, which pages load."""
    doc = {'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
           'source': 'RTE Services Portal, « Capacités d’équilibrage » (results of the daily aFRR capacity auction)',
           'unit': 'EUR per MW per hour, one price per hour of the Paris delivery day in time order (23, 24 or 25 hours), per direction',
           'days': dict(sorted(days.items()))}
    tmp = HOURS_OUT + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(doc, f, separators=(',', ':'))
    os.replace(tmp, HOURS_OUT)


def rte_get(d0, d1, tz=None):
    """RTE's answer for the delivery days d0..d1 (the portal reads both dates in Paris time, the end left out)."""
    tz = tz or ZoneInfo('Europe/Paris')
    iso = lambda d: datetime(d.year, d.month, d.day, tzinfo=tz).astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')  # noqa: E731
    r = requests.get(RTE_URL, params={'startDate': iso(d0), 'endDate': iso(d1 + timedelta(days=1))}, headers=RTE_UA, timeout=90)
    if r.status_code != 200:
        raise RuntimeError(f'HTTP {r.status_code}')
    return r.json()


def rte_reserves(spans, get=None, pause=0.5, left=None):
    """{day: …} (rte_days) over the (first day, last day) spans, newest first; three failures in a row, or no time
    left, stop the run (the next one resumes with the days still missing)."""
    get = get or rte_get
    out, fails, asked = {}, 0, 0
    for d0, d1 in spans:
        if left is not None and left() <= 0:
            DIAG.append(f'RTE reserves: no time left at {d0}, the older days next run')
            break
        asked += 1
        try:
            out.update(rte_days(get(d0, d1)))
            fails = 0
        except Exception as e:
            DIAG.append(f'RTE reserves {d0}..{d1}: {str(e)[:120]}')
            fails += 1
            if fails >= 3:
                break
            continue
        if pause:
            time.sleep(pause)
    n = sum(1 for v in out.values() if 'afrr' in v)
    DIAG.append(f'RTE reserves: {n} days with an aFRR price, {sum(1 for v in out.values() if "fcr" in v)} with FCR, {asked} calls')
    return out


def rte_spans(first, last, have, recent=10, more=20):
    """The calls of one run: the last `recent` days (and tomorrow) again, then up to `more` spans of older days that
    lack an aFRR price (from RTE_AFRR_FROM) or an FCR price (from RTE_FCR_FROM). have: day → set of what is held."""
    spans = [(last - timedelta(days=recent), last)]
    d = last - timedelta(days=recent + 1)
    while d >= first and len(spans) <= more:
        a = max(first, d - timedelta(days=RTE_SPAN - 1))
        days = [a + timedelta(days=i) for i in range((d - a).days + 1)]
        if any(('fcr' not in have(x)) or (x >= RTE_AFRR_FROM and 'afrr' not in have(x)) for x in days):
            spans.append((a, d))
        d = a - timedelta(days=1)
    return spans


# ── Capacity mechanism: RTE's auctions (Services Portal) and over-the-counter guarantees (RTE registry, ODRÉ) ──
MECAPA_URL = 'https://www.services-rte.com/api/public/mecapa/globalAuctionResults'
GC_URL = ('https://odre.opendatasoft.com/api/explore/v2.1/catalog/datasets/registre-garanties-capacite/exports/json'
          '?select=date_saisie,type,annee_livraison,quantite,pugc,prix_unitaire_eur_gc')


def fnum(x):
    """'28 182.99' or '1 002' (spaces of any kind, comma or dot) → float, or None."""
    try:
        return float(re.sub(r'[\s  ]', '', str(x)).replace(',', '.'))
    except (TypeError, ValueError):
        return None


def capacity_auctions(doc, year):
    """{'PL2627-1': {'date', 'period': '2026-2027', 'price': EUR per MW, 'mw', 'flex_price', 'flex_mw'}} from one answer
    of RTE's « Enchères et marché secondaire » (the delivery period that starts in `year`)."""
    out = {}
    for name, a in ((doc or {}).get('auctions') or {}).items():
        p = fnum(a.get('clearingPrice'))
        if p is None:
            continue
        out[name] = {'date': a.get('auctionDate'), 'period': f'{year}-{year + 1}', 'price': p, 'mw': fnum(a.get('clearingContractedVolume')),
                     'flex_price': fnum(a.get('clearingFlexPrice')), 'flex_mw': fnum(a.get('clearingContractedFlexVolume'))}
    return out


def capacity_otc(rows):
    """{delivery year: {'price': EUR per MW per year, 'mw', 'n', 'last'}}: fixed-price over-the-counter trades of the
    capacity guarantee registry, weighted by MW (one guarantee = pugc MW, 0.1; indexed trades carry no price)."""
    by = {}
    for r in rows or []:
        q, u, p = fnum(r.get('quantite')), fnum(r.get('pugc')) or 0.1, fnum(r.get('prix_unitaire_eur_gc'))
        y = str(r.get('annee_livraison') or '')[:4]
        if not q or not p or p <= 0 or not y.isdigit() or not str(r.get('type') or '').startswith('Transaction'):
            continue
        o = by.setdefault(y, {'pq': 0.0, 'mw': 0.0, 'n': 0, 'last': ''})
        o['pq'] += q * u * (p / u)
        o['mw'] += q * u
        o['n'] += 1
        o['last'] = max(o['last'], str(r.get('date_saisie') or '')[:10])
    return {y: {'price': round(o['pq'] / o['mw'], 1), 'mw': round(o['mw'], 1), 'n': o['n'], 'last': o['last']} for y, o in sorted(by.items())}


def capacity(old, year):
    """The capacity mechanism block of the file; a source that fails keeps what the file held."""
    out = {'auctions': dict((old or {}).get('auctions') or {}), 'otc': dict((old or {}).get('otc') or {})}
    for y in range(year - 1, year + 4):
        try:
            r = requests.get(MECAPA_URL, params={'deliveryPeriod': str(y), 'language': 'en'}, headers=RTE_UA, timeout=60)
            if r.status_code != 200:
                raise RuntimeError(f'HTTP {r.status_code}')
            out['auctions'].update(capacity_auctions(r.json(), y))
        except Exception as e:
            DIAG.append(f'capacity auctions {y}: {str(e)[:100]}')
    try:
        r = requests.get(GC_URL, timeout=90)
        r.raise_for_status()
        otc = capacity_otc(r.json())
        if otc:
            out['otc'] = otc
    except Exception as e:
        DIAG.append(f'capacity guarantees (ODRÉ): {str(e)[:100]}')
    return out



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


# ── Germany: what a provider bidding its aFRR energy at a given price is called to deliver, from the same file ──
# PICASSO activates the bids in merit order and pays every activated bid the cross-border marginal price of the
# 4-second cycle (pay-as-cleared). A bid at price b upward is therefore called in every cycle whose upward price of
# the German area is at least b, and paid that price; downward, a bid to pay b is called in every cycle whose
# downward price is at most b, and pays that price. No volume is needed: the price says which bids were called.
# Bid levels are set against the day-ahead price of the quarter-hour: day-ahead + m upward, day-ahead − m downward.
DE_COLS = ('TNG_POS', 'TNG_NEG')     # TransnetBW's area; the four German areas form one block and carry the same price
DE_BIDS = (0, 50, 100, 200)          # m, EUR/MWh
DE_E_DIR = os.path.join(ROOT, 'data', 'history', 'de_afrr_energy')


# The battery's own aFRR energy bid (bess_optim.py, realistic stack), the bid price rule of the ISEA RWTH / enspired
# Battery Revenue Index (methodology › aFRR Energy): upward at the quarter-hour's reference price + 50 % of its absolute
# value, downward at the reference price − 50 % of its absolute value. ISEA takes the 15:00 intraday auction (IDA1)
# as the reference; it has no free source, so the day-ahead price of the quarter-hour stands in for it.
REL_MARGIN = 0.5


def cbmp_bids(text, d, da, cols=DE_COLS, bids=DE_BIDS, tz=None, rel=REL_MARGIN):
    """German aFRR energy of delivery day d (Paris = Berlin time) from one PICASSO CBMP file, per bid level:
    {'up': [[96 shares], …one list per level], 'pu': [[96 mean prices], …], 'down': […], 'pd': […]} or None.
    da: the day's 96 day-ahead prices (EUR/MWh). share = part of the quarter-hour's 4-second cycles in which a bid
    at day-ahead + m (up) / day-ahead − m (down) is called; price = mean marginal price over those cycles
    (None when never called). With rel, one more bid priced against the absolute day-ahead price: 'rel' = {'k': rel,
    'up', 'pu', 'down', 'pd': [96]} for an upward bid at da + rel x |da| and a downward one at da − rel x |da|.
    None when the file lacks the columns, a tenth of the day's cycles, or da is not 96 long."""
    tz = tz or ZoneInfo('Europe/Paris')
    lines = (text or '').lstrip('\ufeff').splitlines()
    if not lines or not da or len(da) != 96 or any(v is None for v in da):
        return None
    h = [c.strip().strip('"') for c in lines[0].split(';')]
    if cols[0] not in h or cols[1] not in h:
        return None
    ip, ineg = h.index(cols[0]), h.index(cols[1])
    t0 = datetime(d.year, d.month, d.day, tzinfo=tz)
    t1 = (t0 + timedelta(days=1)).astimezone(timezone.utc)
    t0 = t0.astimezone(timezone.utc)
    L = len(bids)
    cnt = [0] * 96
    acc = {s: [[[0.0, 0] for _ in range(96)] for _ in range(L + 1)] for s in ('up', 'down')}
    n = 0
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
        cnt[i] += 1
        for side, j, sign in (('up', ip, 1), ('down', ineg, -1)):
            try:
                v = float(c[j])
            except (ValueError, IndexError):
                continue
            for k, m in enumerate(bids):
                if sign * (v - da[i]) >= m:
                    a = acc[side][k][i]
                    a[0] += v
                    a[1] += 1
            if rel is not None and sign * (v - da[i]) >= rel * abs(da[i]):
                a = acc[side][L][i]
                a[0] += v
                a[1] += 1
    if n < 0.9 * (t1 - t0).total_seconds() / CYCLE_S or not all(cnt):
        return None
    out = {}
    for side, pk in (('up', 'pu'), ('down', 'pd')):
        out[side] = [[round(a[1] / cnt[i], 2) for i, a in enumerate(lv)] for lv in acc[side][:L]]
        out[pk] = [[round(a[0] / a[1]) if a[1] else None for a in lv] for lv in acc[side][:L]]
    if rel is not None:
        r = {'k': rel}
        for side, pk in (('up', 'pu'), ('down', 'pd')):
            lv = acc[side][L]
            r[side] = [round(a[1] / cnt[i], 3) for i, a in enumerate(lv)]
            r[pk] = [round(a[0] / a[1], 1) if a[1] else None for a in lv]
        out['rel'] = r
    return out


def de_day_ahead(d, zone='DE_LU'):
    """the 96 day-ahead prices of delivery day d for a zone (Germany unless told) from the repository, or None"""
    try:
        return json.load(open(os.path.join(ROOT, 'data', 'history', 'daily', d.isoformat() + '.json')))['zones'][zone]['hourly']
    except (OSError, ValueError, KeyError, TypeError):
        return None


# France: the same bid levels against the French day-ahead price, from the RTE area of the same file (since 11 Dec. 2026)
FR_COLS = ('RTE_POS', 'RTE_NEG')
FR_B_DIR = os.path.join(ROOT, 'data', 'history', 'fr_afrr_bids')
BID_SRC = {DE_E_DIR: 'PICASSO aFRR cross-border marginal prices, German area (TransnetBW, api.transnetbw.de/picasso-cbmp) against '
                     'the German day-ahead price of the quarter-hour (ENTSO-E)',
           FR_B_DIR: 'PICASSO aFRR cross-border marginal prices, RTE area (TransnetBW, api.transnetbw.de/picasso-cbmp) against '
                     'the French day-ahead price of the quarter-hour (ENTSO-E)'}


def de_energy_held(folder=DE_E_DIR):
    """the days already in data/history/de_afrr_energy/ (or fr_afrr_bids/)"""
    out = set()
    for f in os.listdir(folder) if os.path.isdir(folder) else []:
        try:
            out.update(json.load(open(os.path.join(folder, f))).get('days', {}))
        except (OSError, ValueError):
            pass
    return out


def save_de_energy(days, folder=DE_E_DIR):
    """Merge {day: cbmp_bids} into data/history/de_afrr_energy/YYYY-MM.json (or fr_afrr_bids/)."""
    by_month = {}
    for d, v in days.items():
        by_month.setdefault(d[:7], {})[d] = v
    if by_month:
        os.makedirs(folder, exist_ok=True)
    for m, dd in by_month.items():
        path = os.path.join(folder, m + '.json')
        try:
            old = json.load(open(path)).get('days', {})
        except (OSError, ValueError):
            old = {}
        old.update(dd)
        j = {'source': BID_SRC.get(folder, BID_SRC[DE_E_DIR]),
             'unit': 'per delivery day (local time, 96 quarter-hours) and bid level m of `bids` (EUR/MWh): up[m][qh] = share of the '
                     '4-second cycles in which an upward bid at day-ahead + m is called, pu = mean marginal price paid over those '
                     'cycles (EUR/MWh); down / pd = the same for a downward bid at day-ahead - m (the price the provider pays). '
                     'rel: the same four series for one bid priced at day-ahead + k x |day-ahead| upward and day-ahead - k x '
                     '|day-ahead| downward (k = 0.5, the bid price rule of the ISEA RWTH / enspired Battery Revenue Index)',
             'bids': list(DE_BIDS), 'days': dict(sorted(old.items()))}
        tmp = path + '.tmp'
        with open(tmp, 'w') as f:
            json.dump(j, f, separators=(',', ':'))
        os.replace(tmp, path)


def afrr_energy(days, get=None, pause=1.0, left=None, de=None, fr=None):
    """{day: summary} and {day: quarter-hours} of French aFRR energy prices (PICASSO cross-border marginal prices of
    the RTE area), one file per Paris delivery day; three failures in a row, or no time left (left() seconds), stop
    the run (the next one resumes)."""
    get = get or (lambda d: requests.get(PICASSO_URL, params={'date': d.isoformat()}, timeout=120))
    out, qhs, fails = {}, {}, 0
    for d in days:
        if left is not None and left() <= 0:
            DIAG.append(f'aFRR energy (PICASSO): no time left at {d}, the older days next run')
            break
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
        if de is not None:                          # the German area, from the same file
            try:
                g = cbmp_bids(r.text, d, de_day_ahead(d))
            except Exception as e:
                g = None
                DIAG.append(f'aFRR energy DE {d}: {str(e)[:120]}')
            if g:
                de[d.isoformat()] = g
        if fr is not None:                          # the French bid levels, from the RTE area of the same file
            try:
                g = cbmp_bids(r.text, d, de_day_ahead(d, 'FR'), cols=FR_COLS)
            except Exception as e:
                g = None
                DIAG.append(f'aFRR energy FR bids {d}: {str(e)[:120]}')
            if g:
                fr[d.isoformat()] = g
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


BUDGET_S = 20 * 60      # the run stops asking after 20 minutes (the job's step is cut at 25)
SOURCE = ('regelleistung.net (FCR common auction, French settlement price) · RTE Services Portal, « Capacités d’équilibrage » '
          '(aFRR capacity: results of RTE’s daily auction; FCR before 20 Jan. 2026; capacity auctions) · PICASSO aFRR cross-border '
          'marginal prices, RTE area (TransnetBW API, aFRR energy) · RTE capacity guarantee registry (ODRÉ) · ECB data API '
          '(euro area AAA 10-year spot rate)')
UNIT = ('fcr: EUR per MW per delivery day · fcr_mw: French FCR need, MW · fcr_blocks: the 6 block prices of the day in order, '
        'EUR/MW per 4-hour block · fcr_rte: the days whose FCR figures come from RTE (same auction; the regelleistung.net export '
        'starts on 20 Jan. 2026) · eu: per day, fcr {zone: 6 blocks EUR/MW} and afrr_de {up, down: 6 blocks EUR/MW/h} · '
        'afrr: French aFRR capacity price per Paris day and direction, EUR per MW per hour, plain mean of the hourly prices of '
        'RTE’s daily auction · afrr_blocks: the same per 4-hour block, 6 a day · afrr_mw: MW contracted, mean of the day · '
        'afrr_energy: French aFRR energy price per Paris day, EUR/MWh: up / down = mean over the 4-second PICASSO cycles with a '
        'price in that direction, up_max / down_min = extreme cycle, up_qh_max = highest quarter-hour mean, up_share / down_share '
        '= percent of cycles with a price (quarter-hours in data/history/fr_afrr_energy/) · capacity: auctions {name: date, '
        'period, price EUR per MW of certified capacity for the delivery period, mw, flex_price, flex_mw (the volume reserved '
        'for flexibilities)}, otc {delivery year: price EUR per MW per year weighted by MW, mw, n trades, last entry} · rate10y: percent')


def save(doc):
    """Write the file now (after each source): a later source that hangs or fails loses nothing."""
    out = {'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'source': SOURCE, 'unit': UNIT,
           'diag': [re.sub(r'securityToken=[^&\s]+', 'securityToken=***', x) for x in DIAG[-30:]]}
    for k in ('fcr', 'fcr_mw', 'fcr_blocks', 'fcr_rte', 'eu', 'afrr', 'afrr_blocks', 'afrr_mw', 'afrr_energy'):
        v = doc.get(k) or ({} if k != 'fcr_rte' else [])
        out[k] = sorted(v) if k == 'fcr_rte' else dict(sorted(v.items()))
    out['capacity'] = doc.get('capacity') or {}
    out['rate10y'] = dict(sorted((doc.get('rate10y') or {}).items()))
    tmp = OUT + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    os.replace(tmp, OUT)


def arg(name, default=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


def main():
    t_end = time.monotonic() + BUDGET_S
    left = lambda: t_end - time.monotonic()   # noqa: E731
    say = lambda *a: print(*a, flush=True)    # noqa: E731
    old = json.load(open(OUT)) if os.path.exists(OUT) else {}
    doc = {k: old.get(k) or {} for k in ('fcr', 'fcr_mw', 'fcr_blocks', 'eu', 'afrr', 'afrr_blocks', 'afrr_mw', 'afrr_energy', 'capacity', 'rate10y')}
    fcr, dem, blk, eu, af = doc['fcr'], doc['fcr_mw'], doc['fcr_blocks'], doc['eu'], doc['afrr']
    from_rte = set(old.get('fcr_rte') or [])
    doc['fcr_rte'] = from_rte
    today = datetime.now(timezone.utc).date()
    paris_today = datetime.now(ZoneInfo('Europe/Paris')).date()

    # 1 · FCR and the European blocks (regelleistung.net): the last 21 days, the next day's auction is held the day before
    d0 = date.fromisoformat(arg('--since')) if arg('--since') else today - timedelta(days=21) if fcr else date(2026, 1, 1)
    d = d0
    while d <= today + timedelta(days=1) and left() > BUDGET_S / 2:
        v = fcr_day(d)
        if v is not None:
            fcr[d.isoformat()] = v[0]
            from_rte.discard(d.isoformat())
            if v[1] is not None:
                dem[d.isoformat()] = v[1]
            if v[2]:
                blk[d.isoformat()] = v[2]
        e = eu_day(d)
        if e:
            eu[d.isoformat()] = e
        d += timedelta(days=1)
    save(doc)
    say(f'FCR {len(fcr)} days ({left():.0f} s left)')

    # 2 · aFRR capacity France, and the FCR days regelleistung.net does not hold (RTE Services Portal, no key)
    first = date.fromisoformat(arg('--rte-since')) if arg('--rte-since') else RTE_FCR_FROM
    hours = load_afrr_hours()
    # a day counts as held for aFRR only with its hourly prices too: the older days missing them are asked again
    held = lambda x: ({'fcr'} if x.isoformat() in fcr else set()) | ({'afrr'} if x.isoformat() in af and x.isoformat() in hours and not arg('--rte-since') else set())  # noqa: E731
    got = rte_reserves(rte_spans(first, paris_today + timedelta(days=1), held, more=400 if arg('--rte-since') else 20), left=left)
    gap = 0.0
    for k, v in got.items():
        for key in ('afrr', 'afrr_blocks', 'afrr_mw'):
            if key in v and len(v[key]) == 2:
                doc[key][k] = v[key]
        if len(v.get('afrr_hours') or {}) == 2:
            hours[k] = v['afrr_hours']
        if 'fcr' in v:
            if k in fcr and k not in from_rte:
                gap = max(gap, abs(fcr[k] - v['fcr']))      # both sources hold the day: regelleistung.net stays
            else:
                fcr[k], blk[k] = v['fcr'], v['fcr_blocks']
                from_rte.add(k)
    if got:
        DIAG.append(f'FCR, RTE against regelleistung.net on the days both hold: largest gap {gap:.2f} EUR/MW/day')
        save_afrr_hours(hours)
    save(doc)
    say(f'aFRR capacity {len(af)} days ({left():.0f} s left)')

    # the ENTSO-E fallback: only when RTE gave no aFRR price at all, for the last days, three minutes at most
    if not any('afrr' in v for v in got.values()):
        for k, v in afrr([today - timedelta(days=i) for i in range(-1, 3)]).items():
            af.setdefault(k, v)

    # 3 · capacity mechanism and the debt rate (small calls)
    doc['capacity'] = capacity(old.get('capacity'), paris_today.year)
    doc['rate10y'].update(rate10y((min(d0, today - timedelta(days=21)) - timedelta(days=7)).isoformat()))
    save(doc)
    say(f"capacity {len(doc['capacity'].get('auctions', {}))} auctions · rate {len(doc['rate10y'])} days ({left():.0f} s left)")

    # 4 · aFRR energy (PICASSO, no key, 6 MB a day): finished Paris days only, the last 3 again, then older missing days
    ae = doc['afrr_energy']
    want_e = [paris_today - timedelta(days=i) for i in range(1, (paris_today - AFRR_FROM).days + 1)]
    de_held, de_new = de_energy_held(), {}
    fr_held, fr_new = de_energy_held(FR_B_DIR), {}
    # a day is asked again while it lacks the French prices, or the German or French bids when they can be worked out
    # (a day whose day-ahead prices are not 96 quarter-hours, the 23-hour day, never can)
    de_ok = lambda x, z='DE_LU': len(de_day_ahead(x, z) or []) == 96   # noqa: E731
    ask_e = want_e[:3] + [x for x in want_e[3:] if x.isoformat() not in ae or (x.isoformat() not in de_held and de_ok(x))
                          or (x.isoformat() not in fr_held and de_ok(x, 'FR'))][:int(arg('--energy-days', 10))]
    got, qhs = afrr_energy(ask_e, left=None if arg('--energy-days') else left, de=de_new, fr=fr_new)
    ae.update(got)
    save_afrr_energy_qh(qhs)
    save_de_energy(de_new)
    save_de_energy(fr_new, FR_B_DIR)
    DIAG.append(f'aFRR energy DE (PICASSO, bid levels): {len(de_new)} days out of {len(ask_e)} asked')
    DIAG.append(f'aFRR energy FR (PICASSO, bid levels): {len(fr_new)} days out of {len(ask_e)} asked')
    save(doc)
    last = sorted(fcr)[-365:]
    say(f'FCR {len(fcr)} days, last 365 days {sum(fcr[k] for k in last) / 1000:.1f} kEUR/MW · aFRR capacity {len(af)} days · '
        f'aFRR energy {len(ae)} days · rate {len(doc["rate10y"])} days')
    say('\n'.join(DIAG[-10:]))


if __name__ == '__main__':
    main()
