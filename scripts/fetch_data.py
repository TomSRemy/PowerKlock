"""
PowerDesk — ENTSO-E Data Fetcher
Runs daily via GitHub Actions. Writes JSON files to /data/
"""

import os, re, json, requests
from datetime import datetime, timedelta
from xml.etree import ElementTree as ET

TOKEN = os.environ['ENTSOE_TOKEN']
# Yahoo Finance (query1.finance.yahoo.com): its terms of service forbid automated access and reuse of its quotes
# (robots.txt `Disallow: /`, checked 12 Dec. 2026). Read again on the owner's decision (12 Dec. 2026: block no source;
# the risk is written in the sources report); set to False to stop it
YAHOO_ALLOWED = True
BASE  = 'https://web-api.tp.entsoe.eu/api'

ZONES = {
    'FR':     '10YFR-RTE------C',
    'DE_LU':  '10Y1001A1001A82H',
    'BE':     '10YBE----------2',
    'NL':     '10YNL----------L',
    'ES':     '10YES-REE------0',
    'PT':     '10YPT-REN------W',
    'IT_NORD':'10Y1001A1001A73I',
    'IT_SICI':'10Y1001A1001A788',
    'GB':     '10YGB----------A',
    'AT':     '10YAT-APG------L',
    'CH':     '10YCH-SWISSGRIDZ',
    'CZ':     '10YCZ-CEPS-----N',
    'SK':     '10YSK-SEPS-----K',
    'HU':     '10YHU-MAVIR----U',
    'RO':     '10YRO-TEL------P',
    'HR':     '10YHR-HEP------M',
    'SI':     '10YSI-ELES-----O',
    'RS':     '10YCS-SERBIATSOV',
    'GR':     '10YGR-HTSO-----Y',
    'BG':     '10YCA-BULGARIA-R',
    'DK_W':   '10YDK-1--------W',
    'DK_E':   '10YDK-2--------M',
    'SE':     '10Y1001A1001A44P',
    'NO_1':   '10YNO-1--------2',
    'FI':     '10YFI-1--------U',
    'LT':     '10YLT-1001A0008Q',
    'LV':     '10YLV-1001A00074',
    'EE':     '10Y1001A1001A39I',
    'PL':     '10YPL-AREA-----S',
    'ME':     '10YCS-CG-TSO---S',
    'MK':     '10YMK-MEPSO----8',
    'MT':     '10Y1001A1001A93C',
}

ZONE_NAMES = {
    'FR':'France','DE_LU':'Germany','BE':'Belgium','NL':'Netherlands',
    'ES':'Spain','PT':'Portugal','IT_NORD':'Italy North','IT_SICI':'Italy South',
    'GB':'Great Britain','AT':'Austria','CH':'Switzerland','CZ':'Czechia',
    'SK':'Slovakia','HU':'Hungary','RO':'Romania','HR':'Croatia',
    'SI':'Slovenia','RS':'Serbia','GR':'Greece','BG':'Bulgaria',
    'DK_W':'Denmark West','DK_E':'Denmark East','SE':'Sweden',
    'NO_1':'Norway North','FI':'Finland','LT':'Lithuania',
    'LV':'Latvia','EE':'Estonia','PL':'Poland','ME':'Montenegro',
    'MK':'N. Macedonia','MT':'Malta',
}

# the zones each section asks for (prefetch() plans the run's requests from the same lists)
GENMIX_ZONES   = ['FR', 'DE_LU', 'ES', 'BE', 'NL', 'GB', 'PT']
RENEW_ZONES    = ['FR', 'DE_LU', 'ES', 'GB', 'BE']
LOAD_ZONES     = ['FR', 'DE_LU', 'ES', 'BE', 'NL', 'IT_NORD', 'PT', 'AT', 'PL']
FINALIZE_ZONES = ['FR', 'DE_LU', 'ES', 'GB', 'BE']
XB_PAIRS = {
    'FR':    ['DE_LU', 'BE', 'ES', 'IT_NORD', 'CH', 'GB'],
    'DE_LU': ['FR', 'NL', 'BE', 'AT', 'CH', 'CZ', 'PL', 'DK_W'],
    'BE':    ['FR', 'DE_LU', 'NL', 'GB'],
    'ES':    ['FR', 'PT'],
    'GB':    ['FR', 'BE', 'NL'],
}

def date_str(offset=0):
    d = datetime.utcnow() + timedelta(days=offset)
    return d.strftime('%Y%m%d') + '0000'

def paris_window(offset=0):
    """ENTSO-E period covering the Europe/Paris calendar day today+offset,
    as UTC 'YYYYMMDDHHMM' strings. Generation (A75), forecasts (A69) and load
    (A65) are requested on this window so slot 0 = 00:00 Paris and the series
    line up with day-ahead prices (which are indexed on the delivery day).
    Files written from these series carry slotTz='Europe/Paris'."""
    from zoneinfo import ZoneInfo
    from datetime import timezone
    paris = ZoneInfo('Europe/Paris')
    day = (datetime.now(paris) + timedelta(days=offset)).date()
    start = datetime(day.year, day.month, day.day, tzinfo=paris).astimezone(timezone.utc)
    nxt = day + timedelta(days=1)
    end = datetime(nxt.year, nxt.month, nxt.day, tzinfo=paris).astimezone(timezone.utc)
    return start.strftime('%Y%m%d%H%M'), end.strftime('%Y%m%d%H%M')

# ─────────────────────────────────────────────
# ENTSO-E REQUESTS: a few at a time, each one sent once per run, one retry
# ─────────────────────────────────────────────
# Measured on 7-10 Dec. 2026 (28 runs): about 210 requests a run, one after the other, each taking ~15 s
# (ENTSO-E's own answer time), so 30 to 70 minutes; about 45 of them asked twice for the same thing (tomorrow's
# "previous day" = today, generation asked by two sections, each border asked from both sides). Now: the whole
# run's requests start together on ENTSOE_WORKERS threads (under ENTSO-E's 400 requests/minute per token),
# each identical request is sent once, and a request that times out or gets a 5xx/429 is tried once more
# unless ENTSO-E answers nothing but errors. The sections below still read the answers in the same order, so
# the files and the log lines are the same as before. ENTSOE_WORKERS=1 sends them one by one again.
import threading, time
from collections import deque
from concurrent.futures import ThreadPoolExecutor, Future

WORKERS = max(1, int(os.environ.get('ENTSOE_WORKERS', '8')))
MAX_PER_MIN = 300                 # ENTSO-E allows 400 a minute per token: keep a margin
TIMEOUT = (10, 30)                # connect, read (the read limit was already 30 s)
RETRY_PAUSE = 2.0                 # seconds before the one retry
RETRY_STATUS = {429, 500, 502, 503, 504, 520, 522, 524, 527, 599}

_cache = {}                       # request key -> Future holding the answer text (or the error)
_read = set()                     # keys whose answer a section has already read (a second read = reused)
_cache_lock = threading.Lock()
_pool = None
_rate_lock = threading.Lock()
_next_slot = [0.0]
_recent = deque(maxlen=10)        # outcome of the last requests (True = answered): all False = ENTSO-E down
_tls = threading.local()
_stats = {'sent': 0, 'retried': 0, 'failed': 0, 'reused': 0, 'secs': 0.0}
_stats_lock = threading.Lock()


def _key(params):
    return tuple(sorted(params.items()))


def _wait_turn():
    """space the requests so the run never passes MAX_PER_MIN, whatever the number of threads"""
    gap = 60.0 / MAX_PER_MIN
    with _rate_lock:
        now = time.monotonic()
        start = max(now, _next_slot[0])
        _next_slot[0] = start + gap
    if start > now:
        time.sleep(start - now)


def _once(params):
    """one HTTP request to ENTSO-E (replaced in tests)"""
    s = getattr(_tls, 'session', None)
    if s is None:
        s = _tls.session = requests.Session()
    r = s.get(BASE, params={'securityToken': TOKEN, **params}, timeout=TIMEOUT)
    r.raise_for_status()
    return r.text


def _retryable(e):
    if isinstance(e, (requests.Timeout, requests.ConnectionError)):
        return True
    resp = getattr(e, 'response', None)
    return isinstance(e, requests.HTTPError) and resp is not None and resp.status_code in RETRY_STATUS


def _get(params):
    """the answer to one request: one retry after a timeout, a lost connection, a 5xx or a 429, unless the
    last answers were all errors (ENTSO-E down: a retry would only double the wait). Raises the last error."""
    t0 = time.monotonic()
    for attempt in (1, 2):
        _wait_turn()
        try:
            text = _once(params)
            with _stats_lock:
                _recent.append(True)
                _stats['sent'] += 1
                _stats['secs'] += time.monotonic() - t0
            return text
        except Exception as e:
            with _stats_lock:
                _recent.append(False)
                down = len(_recent) == _recent.maxlen and not any(_recent)
            if attempt == 1 and _retryable(e) and not down:
                with _stats_lock:
                    _stats['retried'] += 1
                pause = RETRY_PAUSE
                resp = getattr(e, 'response', None)
                if resp is not None and resp.status_code == 429:
                    try:
                        pause = min(60.0, max(pause, float(resp.headers.get('Retry-After') or 0)))
                    except ValueError:
                        pass
                time.sleep(pause)
                continue
            with _stats_lock:
                _stats['sent'] += 1
                _stats['failed'] += 1
                _stats['secs'] += time.monotonic() - t0
            raise


def prefetch(param_list):
    """start these requests now on the thread pool, in this order; fetch() then reads their answers"""
    global _pool
    if WORKERS <= 1:
        return
    if _pool is None:
        _pool = ThreadPoolExecutor(max_workers=WORKERS, thread_name_prefix='entsoe')
    with _cache_lock:
        for p in param_list:
            k = _key(p)
            if k not in _cache:
                _cache[k] = _pool.submit(_get, dict(p))


def fetch(params):
    """the answer text of an ENTSO-E request (raises its error, as requests did). The same request asked
    twice in a run is sent once."""
    k = _key(params)
    with _cache_lock:
        fut = _cache.get(k)
        mine = fut is None
        if mine:
            fut = _cache[k] = Future()
        again = k in _read
        _read.add(k)
    if again:
        with _stats_lock:
            _stats['reused'] += 1
    if not mine:
        return fut.result()
    try:
        fut.set_result(_get(params))
    except Exception as e:
        fut.set_exception(e)
    return fut.result()


def fetch_stats():
    """one log line on the requests of the run (never the token)"""
    s = dict(_stats)
    n = s['sent'] or 1
    return (f"[entsoe] {s['sent']} requests ({WORKERS} at a time), {s['reused']} answers reused, "
            f"{s['retried']} retried, {s['failed']} failed, {s['secs'] / n:.1f} s each on average")


def planned_requests(with_next_day):
    """every request the run will make, most wanted first (today's and tomorrow's prices); the sections
    ask for exactly these parameters, so their answers are ready when they read them. Requests that depend
    on an answer (the A71 forecast fallback, the price gaps of yesterday) are sent when needed."""
    def a44(eic, a, b):
        return {'documentType': 'A44', 'in_Domain': eic, 'out_Domain': eic, 'periodStart': a, 'periodEnd': b}
    out = []
    d0, d1, dm1 = date_str(0), date_str(1), date_str(-1)
    out += [a44(eic, d0, d1) for eic in ZONES.values()]
    if with_next_day:
        out += [a44(eic, d1, date_str(2)) for eic in ZONES.values()]
    out += [a44(eic, dm1, d0) for eic in ZONES.values()]
    t0, t1 = paris_window(0)
    out += [{'documentType': 'A75', 'processType': 'A16', 'in_Domain': ZONES[c], 'periodStart': t0, 'periodEnd': t1}
            for c in GENMIX_ZONES + RENEW_ZONES]
    out += [{'documentType': 'A69', 'processType': 'A01', 'in_Domain': ZONES[c], 'periodStart': t0, 'periodEnd': t1}
            for c in RENEW_ZONES]
    for c in LOAD_ZONES:
        for pt in ('A16', 'A01'):
            out.append({'documentType': 'A65', 'processType': pt, 'outBiddingZone_Domain': ZONES[c],
                        'periodStart': t0, 'periodEnd': t1})
    for a, partners in XB_PAIRS.items():
        for b in partners:
            for i, o in ((b, a), (a, b)):
                out.append({'documentType': 'A11', 'in_Domain': ZONES[i], 'out_Domain': ZONES[o],
                            'periodStart': t0, 'periodEnd': t1})
    y_date = (datetime.utcnow() + timedelta(days=-1)).strftime('%Y-%m-%d')
    if os.path.exists(f'data/history/daily/{y_date}.json'):
        g0, g1 = paris_window(-1)
        out += [{'documentType': 'A75', 'processType': 'A16', 'in_Domain': ZONES[c], 'periodStart': g0, 'periodEnd': g1}
                for c in FINALIZE_ZONES]
    return out

def _seq_of(ts, ns):
    """classificationSequence_AttributeInstanceComponent.position of a TimeSeries (1 when absent)"""
    for c in ts.iter():
        if c.tag.split('}')[-1] == 'classificationSequence_AttributeInstanceComponent.position':
            try:
                return int((c.text or '1').strip())
            except ValueError:
                return 1
    return 1


def _cur_of(ts):
    """currency_Unit.name of a TimeSeries (EUR when absent)"""
    for c in ts.iter():
        if c.tag.split('}')[-1] == 'currency_Unit.name':
            return (c.text or 'EUR').strip().upper()
    return 'EUR'


def _in_eur(cand):
    """the period's points converted to euros (scripts/pk_fx.py); unchanged for EUR"""
    if cand.get('cur', 'EUR') == 'EUR' or not cand.get('start'):
        return cand
    from pk_fx import per_eur
    from datetime import timedelta as _td
    r = per_eur(cand['cur'], (cand['start'] + _td(hours=12)).date())
    if not r:
        print(f"  ⚠ no {cand['cur']}/EUR rate: period left out")
        return None
    return dict(cand, points={k: round(v / r, 4) for k, v in cand['points'].items()}, cur='EUR')


def parse_prices(xml_text, req_start_str=None, req_end_str=None):
    """
    Parse DA prices.

    ENTSO-E returns one <TimeSeries><Period> per LOCAL calendar day that
    overlaps the requested [periodStart, periodEnd) UTC window. Since a
    zone's local midnight rarely aligns with UTC midnight, a request for
    "day D" commonly pulls in an extra TimeSeries for an adjacent day that
    only overlaps the window by an hour or two. We pick the Period with the
    GREATEST overlap with the requested window instead of concatenating
    every TimeSeries via a position offset — concatenating spliced in a few
    hours of the wrong day and silently corrupted the back half of the day
    (this is what caused the historical negative-price undercount).
    """
    ns = {'ns': 'urn:iec62325.351:tc57wg16:451-3:publicationdocument:7:3'}
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return []

    def parse_dt(s):
        """Parse ISO datetime string → datetime (UTC)."""
        from datetime import datetime, timezone
        s = s.strip()
        for fmt in ('%Y%m%d%H%M', '%Y-%m-%dT%H:%MZ', '%Y-%m-%dT%H:%M%z'):
            try:
                dt = datetime.strptime(s, fmt)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                return dt
            except ValueError:
                continue
        return None

    req_start = parse_dt(req_start_str) if req_start_str else None
    req_end = parse_dt(req_end_str) if req_end_str else None

    ts_list = root.findall('.//ns:TimeSeries', ns)
    debug = os.environ.get('DEBUG_ZONE', '')
    candidates = []
    for ts_idx, ts in enumerate(ts_list):
        for period in ts.findall('ns:Period', ns):
            res = period.findtext('ns:resolution', 'PT60M', ns)
            # SPOT day-ahead is ALWAYS either hourly (PT60M) or quarter-hourly (PT15M).
            # Anything else (PT30M, etc.) is upstream noise → reject the period and warn.
            if res not in ('PT60M', 'PT15M'):
                print(f"  ⚠ parse_prices: rejecting non-spot resolution {res} (TS[{ts_idx}])  — expected PT60M or PT15M")
                continue
            res_minutes = 15 if res == 'PT15M' else 60

            period_start_str = period.findtext('ns:timeInterval/ns:start', '', ns)
            period_end_str = period.findtext('ns:timeInterval/ns:end', '', ns)
            period_start = parse_dt(period_start_str) if period_start_str else None
            period_end = parse_dt(period_end_str) if period_end_str else None

            points = {}
            for pt in period.findall('ns:Point', ns):
                pos = int(pt.findtext('ns:position', '0', ns))
                price = pt.findtext('ns:price.amount', None, ns)
                if price is None:
                    continue
                # 4dp, not 2: round(x, 2) turns a tiny negative price like
                # -0.003 into -0.0, which then fails every `< 0` negative-hour
                # check downstream. ENTSO-E has never published more than 2
                # decimals in practice (verified live), so this changes
                # nothing for real data — it's headroom, not a behavior change.
                points[pos] = round(float(price), 4)
            if not points:
                continue

            # Only infer the end from the points when the XML has no
            # explicit interval end. NEVER infer it from max(points) as the
            # old code did — ENTSO-E's A44 curves use curveType A03
            # ("variable sized block"), where only the position where the
            # value CHANGES is sent, so the last explicit point is often
            # nowhere near the period's real end.
            if period_end is None and period_start is not None:
                period_end = period_start + timedelta(minutes=res_minutes * max(points.keys()))
            if debug:
                print(f"  TS[{ts_idx}] res={res} start={period_start_str!r} npts={len(points)}")
            candidates.append({
                'seq': _seq_of(ts, ns), 'cur': _cur_of(ts),
                'start': period_start, 'end': period_end,
                'res_minutes': res_minutes, 'is_15min': (res == 'PT15M'), 'points': points,
            })

    if not candidates:
        return []

    def overlap_seconds(c):
        if not (req_start and req_end and c['start'] and c['end']):
            return 0
        lo = max(c['start'], req_start)
        hi = min(c['end'], req_end)
        return max(0, (hi - lo).total_seconds())

    # Germany-Luxembourg and Austria carry two day-ahead series for the same day: classification
    # sequence 1 is the European market coupling (SDAC, the reference price, as SMARD and Energy-Charts
    # publish it), 2 another auction. Among the periods covering the day best, sequence 1 wins.
    best = max(candidates, key=lambda c: (overlap_seconds(c), -c['seq'])) if (req_start and req_end) else min(candidates, key=lambda c: c['seq'])
    if req_start and req_end and overlap_seconds(best) < (req_end - req_start).total_seconds() / 2:
        # Only a neighbouring day touches the request (an hour or two): the day asked for is not published.
        # Keeping that neighbour filed the 22 Nov 2026 prices under 21 Nov for France and six other zones.
        return []
    best = _in_eur(best)   # prices published in another currency (BGN, RON…) → euros
    if best is None:
        return []
    points = best['points']

    # Carry the last explicit value forward through any gap: curveType A03
    # means a missing position is "unchanged since the last point", not
    # "no data". Verified live against ENTSO-E (FR, several dates): every
    # A44 document observed declares curveType A03.
    def carry_forward(n_slots):
        out = []
        last = None
        for i in range(1, n_slots + 1):
            if i in points:
                last = points[i]
            out.append(last)
        return out

    # Always output 96 slots (quarter-hourly grid) on the zone's local clock.
    # If native resolution is hourly (CH, ME, RS, MK… in PT60M),
    # duplicate each hourly value ×4 to fill the four quarter-hour slots.
    from pk_time import local_slots
    out = _Slots({'hour': k, 'price': v} for k, v in enumerate(local_slots(best, carry_forward)))
    out.day_prices = [v for v in carry_forward(_day_len(best)) if v is not None]   # every point of the day (92, 96 or 100 quarter-hours)
    out.res_minutes = best['res_minutes']
    return out


from pk_time import DaySlots as _Slots   # the 96 slots, plus .day_prices: all the day's points, for its average, extremes and negative hours


def _day_len(best):
    res = best['res_minutes']; std = 24 * 60 // res
    if best.get('start') and best.get('end'):
        n = int(round((best['end'] - best['start']).total_seconds() / 60 / res))
        if n in (std - 60 // res, std, std + 60 // res):
            return n
    return std


def strip_ns(tag):
    """Remove XML namespace from tag: {ns}localname → localname"""
    return tag.split('}')[-1] if '}' in tag else tag

def parse_generation(xml_text):
    """
    Parse A75 generation data. Uses namespace-agnostic parsing
    because A75 uses GL_MarketDocument namespace, not publicationdocument.
    """
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return {}

    result = {}

    def find_all(node, local_tag):
        return [c for c in node.iter() if strip_ns(c.tag) == local_tag]

    def find_text(node, local_tag, default=''):
        for c in node.iter():
            if strip_ns(c.tag) == local_tag:
                return c.text or default
        return default

    for ts in find_all(root, 'TimeSeries'):
        # Get PSR type
        psr_type = ''
        for c in ts.iter():
            if strip_ns(c.tag) == 'psrType':
                psr_type = c.text or ''
                break
        if not psr_type:
            continue

        # Get resolution
        res = 'PT60M'
        for c in ts.iter():
            if strip_ns(c.tag) == 'resolution':
                res = c.text or 'PT60M'
                break
        res_minutes = 15 if res == 'PT15M' else 60
        slots_per_hour = 60 // res_minutes

        ts_pts = {}
        for period in ts.iter():
            if strip_ns(period.tag) != 'Period':
                continue
            for pt in period:
                if strip_ns(pt.tag) != 'Point':
                    continue
                pos_el = qty_el = None
                for child in pt:
                    tag = strip_ns(child.tag)
                    if tag == 'position': pos_el = child
                    elif tag == 'quantity': qty_el = child
                if pos_el is not None and qty_el is not None:
                    pos = int(pos_el.text)
                    qty = float(qty_el.text)
                    # Aggregate 15min → hourly by position
                    hour = (pos - 1) // slots_per_hour
                    if hour not in ts_pts:
                        ts_pts[hour] = []
                    ts_pts[hour].append(qty)

        if ts_pts:
            if psr_type not in result:
                result[psr_type] = {}
            for hour, vals in ts_pts.items():
                avg = sum(vals) / len(vals)
                result[psr_type][hour] = result[psr_type].get(hour, 0) + avg

    # Convert to sorted list of 96 quarter-hourly values.
    # Generation is aggregated hourly above, so duplicate each value ×4.
    final = {}
    for psr, pos_dict in result.items():
        final[psr] = [round(pos_dict.get(h, 0)) for h in range(24) for _ in range(4)]
    return final

PSR_MAP = {
    'B01':'Biomass','B02':'Fossil Brown coal','B03':'Fossil Coal-derived gas',
    'B04':'Fossil Gas','B05':'Fossil Hard coal','B06':'Fossil Oil',
    'B09':'Geothermal','B10':'Hydro Pumped Storage','B11':'Hydro Run-of-river',
    'B12':'Hydro Water Reservoir','B13':'Marine','B14':'Nuclear',
    'B15':'Other renewable','B16':'Solar','B17':'Waste','B18':'Wind Offshore',
    'B19':'Wind Onshore','B20':'Other',
}

def categorize(psr_map):
    cats = {'nuclear':0,'solar':0,'wind':0,'hydro':0,'fossil':0,'biomass':0,'other':0}
    by_code = {}                                   # granular B-codes (carbon intensity)
    # parse_generation zero-fills slots ENTSO-E hasn't published yet (the rest
    # of today). Average only over slots where some unit reported, otherwise
    # an intraday snapshot is understated by the unpublished share of the day
    # (FR nuclear read 21.6 GW instead of ~38 GW at 14:42 UTC).
    n = max((len(v) for v in psr_map.values()), default=0)
    published = [i for i in range(n) if any(i < len(v) and v[i] for v in psr_map.values())]
    for psr, vals in psr_map.items():
        pts = [vals[i] for i in published if i < len(vals)]
        avg = sum(pts)/len(pts) if pts else 0
        by_code[psr] = round(avg)                  # keep each B-code separately
        name = PSR_MAP.get(psr,'')
        if 'Nuclear' in name:           cats['nuclear'] += avg
        elif 'Solar' in name:           cats['solar']   += avg
        elif 'Wind' in name:            cats['wind']    += avg
        elif 'Hydro' in name:           cats['hydro']   += avg
        elif 'Fossil' in name:          cats['fossil']  += avg
        elif 'Biomass' in name or 'Waste' in name: cats['biomass'] += avg
        else:                           cats['other']   += avg
    out = {k: round(v) for k,v in cats.items()}
    out['byCode'] = by_code                        # granular fossil/etc for carbon.js
    return out

# ─────────────────────────────────────────────
# FETCH PRICES
# ─────────────────────────────────────────────
def fetch_prices(offset=0):
    """Day-ahead prices for delivery day today+offset (offset=1 → tomorrow,
    available once the EPEX/ENTSO-E auction results are out, ~12:45 CET)."""
    print(f"Fetching prices (day offset {offset})...")
    today    = date_str(offset)
    tomorrow = date_str(offset + 1)
    yesterday = date_str(offset - 1)
    results  = []

    for code, eic in ZONES.items():
        try:
            # Today
            xml  = fetch({'documentType':'A44','in_Domain':eic,'out_Domain':eic,
                           'periodStart':today,'periodEnd':tomorrow})
            pts  = parse_prices(xml, today, tomorrow)
            if not pts:   # say what ENTSO-E answered (21 Nov 2026: France and the Netherlands left out for hours, silently)
                why = re.search(r'<text>([^<]*)</text>', xml or '')
                print(f"  {code}: no price yet — {why.group(1).strip()[:160] if why else (xml or '')[:160].strip()}")
                continue
            prices = [p['price'] for p in pts if p['price'] is not None]
            if not prices:
                continue
            # the day's figures on all its points (clock-change days: 92 or 100 quarter-hours), not on the 96 slots:
            # the repeated hour of the 25-hour day is held once, averaged, in the slots
            from pk_time import day_stats
            st     = day_stats(pts)
            avg    = st['avg']
            mn, mx = st['min'], st['max']
            priced = [p for p in pts if p['price'] is not None]
            min_slot = min(priced, key=lambda p: abs(p['price'] - mn))['hour']   # the slot of that price (the nearest one when it sits in the repeated hour)
            max_slot = min(priced, key=lambda p: abs(p['price'] - mx))['hour']
            n_slots = len(pts)
            mins_per_slot = round(24*60/n_slots) if n_slots > 0 else 60
            def slot_to_hhmm(slot):
                total_min = slot * mins_per_slot
                h, m = divmod(total_min, 60)
                return f"{h:02d}:{m:02d}"
            min_hr = slot_to_hhmm(min_slot)
            max_hr = slot_to_hhmm(max_slot)
            # ── Negative hours: every published point below 0 × its length (15 or 60 min). Counted on the day's own
            # points: on the 25-hour day the 96 slots missed the quarter-hours negative only one of the two times
            # (Belgium 25 Oct. 2026: 5.5 h published, 5.0 h on the slots; 26 Oct. 2025: 2.25 h against 2.0 h).
            neg_hrs = st['negH']

            # Yesterday for delta
            vs_yday = None
            try:
                xml_y = fetch({'documentType':'A44','in_Domain':eic,'out_Domain':eic,
                                'periodStart':yesterday,'periodEnd':today})
                pts_y = parse_prices(xml_y, yesterday, today)
                if pts_y:
                    valid_y = [p['price'] for p in pts_y if p['price'] is not None]
                    avg_y = sum(valid_y)/len(valid_y) if valid_y else None
                    vs_yday = round(avg - avg_y, 2)
            except Exception as e:   # the change on the previous day is optional: say why it is missing
                print(f'  previous day not read for the day-on-day change: {e}')

            # Clean spark spread from the latest TTF / EUA closes (commodities
            # feed); left empty when they are unavailable — never a fixed guess.
            spark = None
            try:
                with open('data/commodities.json') as fh:
                    cm = json.load(fh)
                def _last(key):
                    s_ = (cm.get('series') or {}).get(key) or cm.get(key)
                    if isinstance(s_, dict): s_ = s_.get('pts') or s_.get('points')
                    if isinstance(s_, list) and s_:
                        v = s_[-1][1] if isinstance(s_[-1], (list, tuple)) else s_[-1].get('v')
                        return float(v) if v is not None else None
                    return None
                ttf, eua = _last('ttf'), _last('eua')
                if ttf and eua:
                    spark = round(avg - ttf / 0.4913 - eua * 0.202 / 0.4913, 2)
            except (OSError, KeyError, TypeError, ValueError):
                spark = None

            results.append({
                'code': code,
                'name': ZONE_NAMES.get(code, code),
                'today': avg,
                'vsYday': vs_yday,
                'min': round(mn, 2),
                'minHour': min_hr,
                'max': round(mx, 2),
                'maxHour': max_hr,
                'negHours': neg_hrs,
                'spark': spark,
                'hourly': [p['price'] for p in sorted(pts, key=lambda x:x['hour'])],
            })
            print(f"  {code}: {avg} €/MWh")
        except Exception as e:
            print(f"  {code}: ERROR — {e}")

    # Feed sanity: a whole day at exactly 0.00 while every coupled neighbour
    # averages above 20 EUR/MWh is a broken series (seen for EE), not a price.
    coupled = {'EE': ['FI', 'LV'], 'LV': ['EE', 'LT'], 'LT': ['LV', 'PL'], 'FI': ['EE', 'SE'],
               'SE': ['FI', 'NO_1'], 'ES': ['PT'], 'PT': ['ES']}
    by_code = {r['code']: r for r in results}
    kept = []
    for r in results:
        vals = [v for v in r['hourly'] if v is not None]
        nb = [by_code[c]['today'] for c in coupled.get(r['code'], []) if c in by_code]
        if vals and all(v == 0 for v in vals) and nb and all(v > 20 for v in nb):
            print(f"  {r['code']}: DROPPED — flat 0.00 series while coupled zones average {nb}")
            continue
        kept.append(r)
    results = kept
    results.sort(key=lambda x: x['today'], reverse=True)
    return results

# ─────────────────────────────────────────────
# FETCH GENERATION MIX
# ─────────────────────────────────────────────
def fetch_genmix():
    print("Fetching generation mix...")
    today, tomorrow = paris_window(0)
    result = {}
    for code in GENMIX_ZONES:
        eic = ZONES.get(code)
        if not eic:
            continue
        try:
            xml = fetch({'documentType':'A75','processType':'A16',
                          'in_Domain':eic,'periodStart':today,'periodEnd':tomorrow})
            raw = parse_generation(xml)
            cats = categorize(raw)
            cats['total'] = sum(v for k, v in cats.items() if k != 'byCode')
            result[code] = cats
            print(f"  {code}: {cats['total']} MW total")
        except Exception as e:
            print(f"  {code}: ERROR — {e}")
    return result

# ─────────────────────────────────────────────
# FINALIZE D-1: re-fetch the now-complete previous day and overwrite its file
# ─────────────────────────────────────────────
def _genmix_profiles(raw_a):
    """Per-fuel 96-slot arrays from a parsed A75 document (same mapping as fetch_renewables)."""
    def get_profile(key):
        acc = [0] * 96
        for psr, vals in raw_a.items():
            name = PSR_MAP.get(psr, '')
            match = (key == 'wind_onshore' and psr == 'B19') or \
                    (key == 'wind_offshore' and psr == 'B18') or \
                    (key == 'solar' and 'Solar' in name) or \
                    (key == 'hydro' and 'Hydro' in name) or \
                    (key == 'nuclear' and 'Nuclear' in name) or \
                    (key == 'fossil' and 'Fossil' in name) or \
                    (key == 'biomass' and ('Biomass' in name or 'Waste' in name)) or \
                    (key == 'other' and ('Geothermal' in name or 'Marine' in name or name == 'Other' or 'Other renewable' in name))
            if match:
                for i in range(min(96, len(vals))):
                    acc[i] += vals[i]
        return [round(v) for v in acc]
    won = get_profile('wind_onshore')
    woff = get_profile('wind_offshore')
    by_code = {}                                   # granular per-B-code 96-slot arrays
    for psr, vals in raw_a.items():
        acc = [0] * 96
        for i in range(min(96, len(vals))):
            acc[i] += vals[i]
        by_code[psr] = [round(v) for v in acc]
    return {
        'windOnshore': won, 'windOffshore': woff,
        'wind': [a + b for a, b in zip(won, woff)],
        'solar': get_profile('solar'), 'nuclear': get_profile('nuclear'),
        'hydro': get_profile('hydro'), 'fossil': get_profile('fossil'),
        'biomass': get_profile('biomass'), 'other': get_profile('other'),
        'byCode': by_code,
    }

def finalize_yesterday():
    """Re-fetch the now-settled previous day (D-1) and overwrite yesterday's daily
    file arrays, so intraday-partial snapshots finalize automatically the next run."""
    import os, json
    y_start = date_str(-1)   # yesterday 00:00 (ENTSO-E period)
    g_start, g_end = paris_window(-1)   # generation: yesterday's Paris day
    y_end   = date_str(0)    # today 00:00
    y_date  = (datetime.utcnow() + timedelta(days=-1)).strftime('%Y-%m-%d')
    path = f'data/history/daily/{y_date}.json'
    if not os.path.exists(path):
        print(f'[finalize] no daily file for {y_date}, skip')
        return
    try:
        with open(path) as f:
            snap = json.load(f)
    except Exception as e:
        print(f'[finalize] read fail: {e}')
        return
    zones = snap.get('zones', {})
    fuels = ['nuclear', 'hydro', 'biomass', 'wind', 'solar', 'fossil', 'other']
    # Re-fetched profiles are on the Paris day (paris_window). A file written
    # before that switch holds UTC-indexed arrays (no slotTz marker): only
    # upgrade it if EVERY generation zone refetches cleanly, so a file never
    # mixes the two alignments.
    paris_file = snap.get('slotTz') == 'Europe/Paris'
    profs, failed = {}, False
    for code in FINALIZE_ZONES:
        eic = ZONES.get(code)
        if not eic or code not in zones:
            continue
        try:
            xml = fetch({'documentType': 'A75', 'processType': 'A16', 'in_Domain': eic,
                         'periodStart': g_start, 'periodEnd': g_end})
            prof = _genmix_profiles(parse_generation(xml))
            new_nonzero = sum(1 for i in range(96) if sum(prof[f][i] for f in fuels) > 0)
            ze = zones[code]
            old_nonzero = 0
            if isinstance(ze.get('nuclear'), list):
                old_nonzero = sum(1 for i in range(96)
                                  if sum(((ze.get(f) or [])[i] if i < len(ze.get(f) or []) else 0) for f in fuels) > 0)
            if paris_file and new_nonzero < old_nonzero:
                print(f'[finalize] {code}: refetch {new_nonzero} < existing {old_nonzero}, keep')
                continue
            if new_nonzero == 0:
                failed = True
                continue
            profs[code] = (prof, new_nonzero)
        except Exception as e:
            failed = True
            print(f'[finalize] {code}: ERROR {e}')
    if not paris_file and failed:
        print('[finalize] legacy UTC file and an incomplete refetch: generation left untouched')
        profs = {}
    for code, (prof, new_nonzero) in profs.items():
        ze = zones[code]
        for k in ['windOnshore', 'windOffshore', 'wind', 'solar', 'nuclear', 'hydro', 'fossil', 'biomass', 'other', 'byCode']:
            ze[k] = prof[k]
        tot = sum(sum(prof[f]) for f in fuels)
        if tot > 0:
            ren = sum(sum(prof[f]) for f in ['wind', 'solar', 'hydro'])
            ze['renPct'] = round(100 * ren / tot, 1)
        print(f'[finalize] {code}: {y_date} -> {new_nonzero}/96 slots')
    if profs and not paris_file:
        snap['slotTz'] = 'Europe/Paris'

    # ── Finalize PRICES: fill any gaps in yesterday's hourly array ──
    # ENTSO-E's A44 day-ahead curve can have missing quarter-hours when
    # fetched on the delivery day itself (observed live: FR 2026-10-10
    # fetched same-day was missing 16/96 slots, all clustered around the
    # midday solar window where negative prices concentrate — exactly the
    # slots a negative-hour count can least afford to lose). The original
    # fetch never gets revisited, so a gap there is permanent. Re-fetch and
    # patch: only fill slots that are None, never overwrite a slot that
    # already has a value (a later ENTSO-E response isn't necessarily a
    # correction, and we don't want to flip-flop good data).
    for code, eic in ZONES.items():
        if code not in zones:
            continue
        ze = zones[code]
        old_hourly = ze.get('hourly') or []
        if not old_hourly or not any(v is None for v in old_hourly):
            continue
        try:
            xml = fetch({'documentType': 'A44', 'in_Domain': eic, 'out_Domain': eic,
                         'periodStart': y_start, 'periodEnd': y_end})
            new_pts = parse_prices(xml, y_start, y_end)
            if not new_pts:
                continue
            new_hourly = [p['price'] for p in sorted(new_pts, key=lambda x: x['hour'])]
            filled = list(old_hourly)
            n_filled = 0
            for i in range(min(len(filled), len(new_hourly))):
                if filled[i] is None and new_hourly[i] is not None:
                    filled[i] = new_hourly[i]
                    n_filled += 1
            if n_filled:
                # the day now equals the fresh document: its figures on all its points (a 25-hour day has 100
                # quarter-hours, the mean of the 96 slots is not its average); else on the slots as filled
                from pk_time import day_stats
                st = day_stats(new_pts if filled == new_hourly else filled)
                ze['hourly'] = filled
                ze['min'] = st['min']
                ze['max'] = st['max']
                ze['avg'] = st['avg']
                ze['negH'] = st['negH']
                pk, off = peak_offpeak_from_hourly(filled)
                if pk is not None:
                    ze['peakAvg'] = pk
                if off is not None:
                    ze['offAvg'] = off
                print(f'[finalize-prices] {code}: {y_date} filled {n_filled}/{old_hourly.count(None)} gap slots')
        except Exception as e:
            print(f'[finalize-prices] {code}: ERROR {e}')

    write_json(path, snap)
    print(f'[finalize] {y_date} finalised')

# ─────────────────────────────────────────────
# FETCH RENEWABLES + FORECAST
# ─────────────────────────────────────────────
def fetch_renewables():
    print("Fetching renewables + forecast...")
    today, tomorrow = paris_window(0)
    result = {}

    for code in RENEW_ZONES:
        eic = ZONES.get(code)
        if not eic:
            continue
        try:
            # Actual generation — A75 processType A16
            xml_a = fetch({'documentType':'A75','processType':'A16',
                            'in_Domain':eic,'periodStart':today,'periodEnd':tomorrow})
            raw_a = parse_generation(xml_a)

            def get_profile_psr(raw, psr_codes):
                """Sum specific PSR types slot by slot (96 quarter-hours)."""
                acc = [0]*96
                for psr, vals in raw.items():
                    if psr in psr_codes:
                        for i in range(min(96, len(vals))):
                            acc[i] += vals[i]
                return [round(v) for v in acc]

            def get_profile(raw, key):
                """Sum all matching PSR types slot by slot (96 quarter-hours)."""
                acc = [0]*96
                for psr, vals in raw.items():
                    name = PSR_MAP.get(psr,'')
                    match = (key=='wind' and 'Wind' in name) or \
                            (key=='wind_onshore' and psr == 'B19') or \
                            (key=='wind_offshore' and psr == 'B18') or \
                            (key=='solar' and 'Solar' in name) or \
                            (key=='hydro' and 'Hydro' in name) or \
                            (key=='nuclear' and 'Nuclear' in name) or \
                            (key=='fossil' and 'Fossil' in name) or \
                            (key=='biomass' and ('Biomass' in name or 'Waste' in name)) or \
                            (key=='other' and ('Geothermal' in name or 'Marine' in name or name == 'Other' or 'Other renewable' in name))
                    if match:
                        for i in range(min(96, len(vals))):
                            acc[i] += vals[i]
                return [round(v) for v in acc]

            wind_onshore_act  = get_profile(raw_a, 'wind_onshore')
            wind_offshore_act = get_profile(raw_a, 'wind_offshore')
            wind_act          = [a+b for a,b in zip(wind_onshore_act, wind_offshore_act)]
            solar_act         = get_profile(raw_a, 'solar')
            # All fuels — full GenMix hourly profile (B-codes aggregated by category)
            nuclear_act       = get_profile(raw_a, 'nuclear')
            hydro_act         = get_profile(raw_a, 'hydro')
            fossil_act        = get_profile(raw_a, 'fossil')
            biomass_act       = get_profile(raw_a, 'biomass')
            other_act         = get_profile(raw_a, 'other')
            # NEW: granular per-B-code hourly profiles (fossil split for carbon intensity)
            by_code_act       = { psr: get_profile_psr(raw_a, [psr]) for psr in raw_a }

            # Forecast — try A69 then A71
            wind_onshore_fc, wind_offshore_fc, solar_fc = [0]*96, [0]*96, [0]*96
            for doc_type in ['A69', 'A71']:
                try:
                    xml_f = fetch({'documentType': doc_type, 'processType':'A01',
                                    'in_Domain':eic,'periodStart':today,'periodEnd':tomorrow})
                    raw_f = parse_generation(xml_f)
                    won_f = get_profile(raw_f, 'wind_onshore')
                    woff_f = get_profile(raw_f, 'wind_offshore')
                    sf = get_profile(raw_f, 'solar')
                    wf_total = [a+b for a,b in zip(won_f, woff_f)]
                    if sum(wf_total) > 0:
                        wind_onshore_fc = won_f
                        wind_offshore_fc = woff_f
                    if sum(sf) > 0: solar_fc = sf
                    if sum(wf_total) > 0 or sum(sf) > 0:
                        break
                except Exception as fe:
                    print(f"    {code} {doc_type}: {fe}")
                    continue

            wind_fc = [a+b for a,b in zip(wind_onshore_fc, wind_offshore_fc)]

            # Fallback if forecast unavailable
            if sum(wind_onshore_fc) == 0: wind_onshore_fc = wind_onshore_act[:]
            if sum(wind_offshore_fc) == 0: wind_offshore_fc = wind_offshore_act[:]
            if sum(solar_fc) == 0: solar_fc = solar_act[:]
            if sum(wind_fc) == 0: wind_fc = wind_act[:]

            # Actuals are zero-filled beyond what ENTSO-E has published so far
            # (typically ~1h behind real time). A slot counts as published
            # when any technology reported output in it; errors and "now"
            # values use published slots only — the old code compared the
            # forecast against those zeros (FR wind "error" +51%) and read
            # "now" at the current UTC slot, which is never published yet.
            total_act = [sum(x) for x in zip(wind_act, solar_act, nuclear_act, hydro_act, fossil_act, biomass_act, other_act)]
            published = [i for i, v in enumerate(total_act) if v > 0]
            cur_slot = published[-1] if published else 0

            wind_err  = [round(a-f) if i in published else None for i, (a, f) in enumerate(zip(wind_act, wind_fc))]
            solar_err = [round(a-f) if i in published else None for i, (a, f) in enumerate(zip(solar_act, solar_fc))]

            def _err_pct(err, fc):
                pts = [(abs(err[i]), fc[i]) for i in published]
                den = sum(f for _, f in pts)
                return round(sum(e for e, _ in pts) / den * 100, 1) if den > 0 else None

            result[code] = {
                'windActual':         wind_act,
                'windOnshoreActual':  wind_onshore_act,
                'windOffshoreActual': wind_offshore_act,
                'solarActual':        solar_act,
                # Full GenMix hourly profile (NEW — aggregated by fuel category)
                'nuclearActual':      nuclear_act,
                'hydroActual':        hydro_act,
                'fossilActual':       fossil_act,
                'biomassActual':      biomass_act,
                'otherActual':        other_act,
                'byCodeActual':       by_code_act,
                'windForecast':       wind_fc,
                'windOnshoreForecast':  wind_onshore_fc,
                'windOffshoreForecast': wind_offshore_fc,
                'solarForecast':      solar_fc,
                'windError':          wind_err,
                'solarError':         solar_err,
                'windErrorPct':       _err_pct(wind_err, wind_fc),
                'solarErrorPct':      _err_pct(solar_err, solar_fc),
                'publishedSlots':     len(published),
                'windNow':            wind_act[cur_slot],
                'windOnshoreNow':     wind_onshore_act[cur_slot],
                'windOffshoreNow':    wind_offshore_act[cur_slot],
                'solarNow':           solar_act[cur_slot],
            }
            print(f"  {code}: wind_on {round(sum(wind_onshore_act)/96)} MW · wind_off {round(sum(wind_offshore_act)/96)} MW · solar {round(sum(solar_act)/96)} MW")
        except Exception as e:
            print(f"  {code}: ERROR — {e}")
    return result

# ─────────────────────────────────────────────
# FETCH LOAD
# ─────────────────────────────────────────────
def _parse_quantity_series(xml_text):
    """
    Generic A65/A11-style parser. Returns a 96-slot quarter-hourly list,
    duplicating ×4 when source is hourly (PT60M).
    """
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return [None]*96

    # doc start (for absolute slot offset across multiple periods)
    doc_start_str = ''
    for el in root.iter():
        if strip_ns(el.tag) == 'start' and el.text and len(el.text) >= 8:
            doc_start_str = el.text
            break
    doc_start = None
    if doc_start_str:
        for fmt in ('%Y-%m-%dT%H:%MZ','%Y-%m-%dT%H:%M:%SZ'):
            try:
                from datetime import timezone
                doc_start = datetime.strptime(doc_start_str, fmt).replace(tzinfo=timezone.utc)
                break
            except ValueError:
                continue

    buckets = {}      # abs_slot (0..95) -> list of values
    native_15min = False

    for ts in root.iter():
        if strip_ns(ts.tag) != 'TimeSeries':
            continue
        period = None
        for c in ts:
            if strip_ns(c.tag) == 'Period':
                period = c; break
        if period is None:
            continue
        res = 'PT60M'
        period_start_str = ''
        for c in period:
            t = strip_ns(c.tag)
            if t == 'resolution':
                res = c.text or 'PT60M'
            elif t == 'timeInterval':
                for s in c:
                    if strip_ns(s.tag) == 'start':
                        period_start_str = s.text or ''
        is_15min = (res == 'PT15M')
        if is_15min:
            native_15min = True
        res_minutes = 15 if is_15min else 60

        # offset in NATIVE slots from doc_start
        period_start = None
        if period_start_str:
            for fmt in ('%Y-%m-%dT%H:%MZ','%Y-%m-%dT%H:%M:%SZ'):
                try:
                    from datetime import timezone
                    period_start = datetime.strptime(period_start_str, fmt).replace(tzinfo=timezone.utc)
                    break
                except ValueError:
                    continue
        slot_offset = 0
        if period_start and doc_start:
            diff_min = int((period_start - doc_start).total_seconds()/60)
            slot_offset = diff_min // res_minutes

        for child in period:
            if strip_ns(child.tag) != 'Point':
                continue
            pos = qty = None
            for sub in child:
                t = strip_ns(sub.tag)
                if t == 'position':
                    pos = int(sub.text)
                elif t == 'quantity':
                    qty = float(sub.text)
            if pos is None or qty is None:
                continue
            native_slot = slot_offset + (pos - 1)
            # cap at 96 quarter-hours
            if is_15min:
                if 0 <= native_slot < 96:
                    buckets.setdefault(native_slot, []).append(qty)
            else:
                # native hourly: native_slot is 0..23
                if 0 <= native_slot < 24:
                    buckets.setdefault(native_slot, []).append(qty)

    if not buckets:
        return [None]*96

    result = [None]*96
    if native_15min:
        for i in range(96):
            vals = buckets.get(i)
            if vals:
                result[i] = round(sum(vals)/len(vals))
    else:
        for h in range(24):
            vals = buckets.get(h)
            v = round(sum(vals)/len(vals)) if vals else None
            for q in range(4):
                result[h*4 + q] = v
    return result

def fetch_load():
    print("Fetching load...")
    today, tomorrow = paris_window(0)
    result = {}
    for code in LOAD_ZONES:
        eic = ZONES.get(code)
        if not eic:
            continue
        try:
            xml = fetch({'documentType':'A65','processType':'A16',
                          'outBiddingZone_Domain':eic,
                          'periodStart':today,'periodEnd':tomorrow})
            pts = _parse_quantity_series(xml)
            valid = [v for v in pts if v is not None and v > 0]
            # Day-ahead load forecast (A65 / A01) — the page compared actuals
            # with a Math.random() "forecast" because none was fetched.
            fc = None
            try:
                xml_f = fetch({'documentType':'A65','processType':'A01',
                               'outBiddingZone_Domain':eic,
                               'periodStart':today,'periodEnd':tomorrow})
                fc = _parse_quantity_series(xml_f)
                if not any(v for v in fc if v):
                    fc = None
            except Exception as fe:
                print(f"  {code}: load forecast ERROR — {fe}")
            if valid:
                # Last published slot, not the current UTC slot (always empty).
                cur_val = valid[-1]
                result[code] = {
                    'actual':   pts,
                    'forecast': fc,
                    'peak':     max(valid),
                    'current':  cur_val,
                }
                print(f"  {code}: current {result[code]['current']} MW")
        except Exception as e:
            print(f"  {code}: ERROR — {e}")
    return result

# ─────────────────────────────────────────────
# FETCH CROSS-BORDER FLOWS
# ─────────────────────────────────────────────
def _flow_quantities(xml_text):
    """Point quantities of an A11 document, whatever its namespace. The old
    parser hard-coded the publication-document namespace; A11 documents that
    come back under another one yielded no points, so every flow was 0 MW."""
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return []
    out = []
    for pt in root.iter():
        if strip_ns(pt.tag) != 'Point':
            continue
        for child in pt:
            if strip_ns(child.tag) == 'quantity' and child.text:
                out.append(float(child.text))
    return out

def fetch_crossborder():
    print("Fetching cross-border flows...")
    today, tomorrow = paris_window(0)
    result = {}
    for from_c, partners in XB_PAIRS.items():
        flows = []
        from_eic = ZONES.get(from_c)
        if not from_eic:
            continue
        for to_c in partners:
            to_eic = ZONES.get(to_c)
            if not to_eic:
                continue
            try:
                # Exports from_c -> to_c
                xml_e = fetch({'documentType':'A11','in_Domain':to_eic,
                                'out_Domain':from_eic,'periodStart':today,'periodEnd':tomorrow})
                exp_vals = _flow_quantities(xml_e)
                avg_exp = round(sum(exp_vals)/len(exp_vals)) if exp_vals else 0
                # Imports to_c -> from_c
                xml_i = fetch({'documentType':'A11','in_Domain':from_eic,
                                'out_Domain':to_eic,'periodStart':today,'periodEnd':tomorrow})
                imp_vals = _flow_quantities(xml_i)
                avg_imp = round(sum(imp_vals)/len(imp_vals)) if imp_vals else 0
                if not exp_vals and not imp_vals:   # nothing published for this border: no line, never a flow of 0 MW that was not measured
                    print(f"    {from_c}->{to_c}: no flow published")
                    continue
                flows.append({
                    'partner': f"{to_c} · {ZONE_NAMES.get(to_c,to_c)}",
                    'imports': avg_imp,
                    'exports': avg_exp,
                    'net': avg_imp - avg_exp,
                })
            except Exception as e:
                print(f"    {from_c}->{to_c}: {e}")
        result[from_c] = flows
    return result

# ─────────────────────────────────────────────
# MAIN
# ─────────────────────────────────────────────
def write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    # a failed fetch (empty zones / countries) never replaces a file that holds data
    body = data.get('countries', data.get('zones')) if isinstance(data, dict) else data
    if not body and os.path.exists(path):
        try:
            with open(path) as f:
                old = json.load(f)
            if old.get('countries') or old.get('zones'):
                print(f"  Kept {path}: nothing fetched this run")
                return
        except (OSError, ValueError):
            pass
    with open(path,'w') as f:
        json.dump(data, f, separators=(",", ":"))   # compact: summary.json indented passed the 25 MB a file Cloudflare accepts
    print(f"  Wrote {path}")

def keep_missing(path, fresh, hours=6):
    """A country the source skipped this run (ENTSO-E sometimes leaves one out for an hour) keeps its last
    snapshot when that snapshot is under `hours` old, marked with the time it was fetched, rather than vanishing
    from the pages and the TV screen."""
    try:
        with open(path) as f:
            old = json.load(f)
        age = datetime.utcnow() - datetime.fromisoformat(old['updated'].rstrip('Z'))
    except (OSError, ValueError, KeyError):
        return fresh
    if age > timedelta(hours=hours):
        return fresh
    for c, v in (old.get('countries') or {}).items():
        if c not in fresh and v:
            fresh[c] = dict(v, kept_from=v.get('kept_from') or old['updated'])
            print(f"  {path}: {c} missing this run, last snapshot kept")
    return fresh

def keep_missing_flows(path, fresh, hours=6):
    """Cross-border flows: a country whose borders all came back empty this run (ENTSO-E answered nothing for
    France on 10 Dec. 2026 at 17:53 UTC: the file went out with "FR": [] and the France flows vanished from the
    pages) keeps its last snapshot when it is under `hours` old. Returns (countries, {country: time of the
    snapshot kept}); the borders are lists, so the time is written beside them, under 'kept_from'."""
    kept = {}
    try:
        with open(path) as f:
            old = json.load(f)
        was = old.get('kept_from') or {}
        for c, v in (old.get('countries') or {}).items():
            if fresh.get(c) or not v:
                continue
            at = was.get(c) or old['updated']
            if datetime.utcnow() - datetime.fromisoformat(at.rstrip('Z')) <= timedelta(hours=hours):
                fresh[c] = v; kept[c] = at
                print(f"  {path}: {c} empty this run, last snapshot kept ({at})")
    except (OSError, ValueError, KeyError, AttributeError):
        pass
    return fresh, kept

if __name__ == '__main__':
    ts = datetime.utcnow().isoformat() + 'Z'
    print(f"\nPowerDesk fetch — {ts}\n")
    prefetch(planned_requests(datetime.utcnow().hour >= 11))   # same rule as the D+1 block at the end

    prices = fetch_prices()
    write_json('data/prices.json', {'updated': ts, 'zones': prices})

    genmix = fetch_genmix()
    # when ENTSO-E returns no generation at all (a new Paris day not yet published, or an outage), an all-zero
    # snapshot would blank the generation-mix pages until the next run: the last snapshot with data is kept, its
    # 'updated' unchanged so the Data status page shows its real age
    if any((g or {}).get('total') for g in genmix.values()):
        write_json('data/genmix.json', {'updated': ts, 'countries': genmix})
    else:
        print("  genmix: no zone reported any generation, data/genmix.json left as it was")

    renewables = fetch_renewables()
    write_json('data/renewables.json', {'updated': ts, 'slotTz': 'Europe/Paris', 'countries': keep_missing('data/renewables.json', renewables)})

    load = fetch_load()
    write_json('data/load.json', {'updated': ts, 'slotTz': 'Europe/Paris', 'countries': keep_missing('data/load.json', load)})

    crossborder = fetch_crossborder()
    crossborder, xb_kept = keep_missing_flows('data/crossborder.json', crossborder)
    write_json('data/crossborder.json', dict({'updated': ts, 'countries': crossborder}, **({'kept_from': xb_kept} if xb_kept else {})))

    # ── Write daily history snapshot ──
    today_str = datetime.utcnow().strftime('%Y-%m-%d')
    daily_path = f'data/history/daily/{today_str}.json'
    summary_path = 'data/history/summary.json'

    # ── Helper: compute peak/off-peak averages from 96 quarter-hourly slots ──
    # Peak = 08-20h CET (slots 32-79 inclusive). Off-peak = the rest.
    def peak_offpeak_from_hourly(hourly96):
        if not hourly96 or len(hourly96) < 96:
            return None, None
        peak_slots = [v for v in hourly96[32:80] if v is not None]
        off_slots  = [v for i, v in enumerate(hourly96) if (i < 32 or i >= 80) and v is not None]
        peak_avg = round(sum(peak_slots) / len(peak_slots), 2) if peak_slots else None
        off_avg  = round(sum(off_slots)  / len(off_slots),  2) if off_slots  else None
        return peak_avg, off_avg

    # ── Helper: compute %REN and dominant fuel from genmix snapshot ──
    # genmix entry expected: {nuclear, solar, wind, hydro, fossil, biomass, other, total}
    def ren_pct_and_dom_fuel(gm):
        if not gm:
            return None, None
        total = gm.get('total') or 0
        if total <= 0:
            return None, None
        ren_mw = (gm.get('wind') or 0) + (gm.get('solar') or 0) + (gm.get('hydro') or 0)
        ren_pct = round(100 * ren_mw / total, 1)
        # Dominant fuel: max of the 6 known categories
        categories = {
            'Nuclear': gm.get('nuclear') or 0,
            'Gas':     gm.get('fossil') or 0,   # 'fossil' in current genmix is gas-dominated
            'Wind':    gm.get('wind') or 0,
            'Solar':   gm.get('solar') or 0,
            'Hydro':   gm.get('hydro') or 0,
            'Biomass': gm.get('biomass') or 0,
        }
        dom = max(categories, key=categories.get) if max(categories.values()) > 0 else None
        return ren_pct, dom

    # Dutch TTF front-month gas (EUR/MWh), daily close from Yahoo Finance (free, no key).
    # Gas trades ~flat intraday, so one value/day is sufficient for the spark spread.
    # Read again since the owner's decision of 12 Dec. 2026 (block no source); YAHOO_ALLOWED stops it. The pages
    # take the gas price of the day from the commodities file (PKC.refsFor) when the daily file has no 'ttf'.
    ttf_eur = None
    try:
        if not YAHOO_ALLOWED:
            raise RuntimeError('Yahoo Finance not read (its terms forbid automated access)')
        _ttf_r = requests.get(
            'https://query1.finance.yahoo.com/v8/finance/chart/TTF=F',
            params={'interval': '1d', 'range': '5d'},
            headers={'User-Agent': 'Mozilla/5.0'}, timeout=30)
        _ttf_r.raise_for_status()
        _closes = _ttf_r.json()['chart']['result'][0]['indicators']['quote'][0]['close']
        for _v in reversed(_closes):
            if _v is not None:
                ttf_eur = round(float(_v), 3)
                break
        print(f'[ttf] Dutch TTF close: {ttf_eur} EUR/MWh')
    except Exception as _e:
        print(f'[ttf] fetch failed: {_e}')

    # Build daily snapshot (prices + generation if available)
    daily_snap = {'date': today_str, 'zones': {}, 'slotTz': 'Europe/Paris'}
    if ttf_eur is not None:
        daily_snap['ttf'] = ttf_eur
    for z in prices:
        zone_entry = {
            'avg':    z['today'],
            'min':    z['min'],
            'max':    z['max'],
            'negH':   z['negHours'],
            'hourly': z['hourly'],
        }
        # Peak/off-peak averages from hourly slots
        pk, off = peak_offpeak_from_hourly(z['hourly'])
        if pk is not None:
            zone_entry['peakAvg'] = pk
        if off is not None:
            zone_entry['offAvg'] = off
        # Attach generation data if available in renewables
        ren_code = z['code']
        if renewables and ren_code in renewables:
            r = renewables[ren_code]
            zone_entry['windOnshore']  = r.get('windOnshoreActual',  [])
            zone_entry['windOffshore'] = r.get('windOffshoreActual', [])
            zone_entry['wind']         = r.get('windActual',         [])
            zone_entry['solar']        = r.get('solarActual',        [])
            # NEW: full GenMix profile (each fuel as a 96-slot hourly array)
            zone_entry['nuclear']      = r.get('nuclearActual',      [])
            zone_entry['hydro']        = r.get('hydroActual',        [])
            zone_entry['fossil']       = r.get('fossilActual',       [])
            zone_entry['biomass']      = r.get('biomassActual',      [])
            zone_entry['other']        = r.get('otherActual',        [])
            zone_entry['byCodeActual'] = r.get('byCodeActual',        {})
        # Attach genmix snapshot of the day for this zone (if covered)
        if genmix and ren_code in genmix:
            gm = genmix[ren_code]
            zone_entry['genmix'] = gm
            rp, dom = ren_pct_and_dom_fuel(gm)
            if rp is not None:
                zone_entry['renPct'] = rp
            if dom is not None:
                zone_entry['domFuel'] = dom
        # Load (actual + day-ahead forecast) so the Load page can show past days
        if load and ren_code in load:
            zone_entry['load'] = load[ren_code].get('actual')
            if load[ren_code].get('forecast'):
                zone_entry['loadForecast'] = load[ren_code]['forecast']
        daily_snap['zones'][z['code']] = zone_entry
    # keep what other jobs added to today's file (generation arrays from the Energy-Charts backfill …)
    try:
        with open(daily_path) as f:
            _old = json.load(f)
        for _z, _zd in (_old.get('zones') or {}).items():
            if not isinstance(_zd, dict):
                continue
            _new = daily_snap['zones'].get(_z)
            if _new is None:
                daily_snap['zones'][_z] = _zd
            else:
                for _k, _v in _zd.items():
                    _new.setdefault(_k, _v)
    except (OSError, ValueError):
        pass
    write_json(daily_path, daily_snap)

    # Finalize the previous day (now fully settled) so partial intraday snapshots complete
    try:
        finalize_yesterday()
    except Exception as _fe:
        print(f'[finalize] skipped: {_fe}')

    # Update all-time summary
    if os.path.exists(summary_path):
        with open(summary_path) as f:
            summary = json.load(f)
    else:
        summary = {'zones': {}}

    for z in prices:
        code = z['code']
        pk, off = peak_offpeak_from_hourly(z['hourly'])
        gm = genmix.get(code) if genmix else None
        rp, dom = ren_pct_and_dom_fuel(gm) if gm else (None, None)
        entry = {
            'd': today_str,
            'avg': z['today'],
            'min': z['min'],
            'max': z['max'],
            'negH': z['negHours'],
        }
        if pk is not None:  entry['peakAvg'] = pk
        if off is not None: entry['offAvg']  = off
        if rp is not None:  entry['renPct']  = rp
        if dom is not None: entry['domFuel'] = dom
        if code not in summary['zones']:
            summary['zones'][code] = []
        summary['zones'][code] = [d for d in summary['zones'][code] if d['d'] != today_str]
        summary['zones'][code].append(entry)
        summary['zones'][code].sort(key=lambda x: x['d'])
    write_json(summary_path, summary)
    from summary_lite import write_lite   # Today's light copy (France, prices only)
    write_lite(summary)

    # ── Next delivery day (D+1): prices only, written once the auction is out.
    # The 05:00 UTC run of D+1 rewrites this file with generation data too.
    try:
        if datetime.utcnow().hour >= 11:
            nxt = fetch_prices(1)
            d1 = (datetime.utcnow() + timedelta(days=1)).strftime('%Y-%m-%d')
            d1_path = f'data/history/daily/{d1}.json'
            # zones an earlier run of today already saved for D+1 (an auction result does not change): a run that
            # reads few zones (ENTSO-E errors) still adds the late ones (10 Dec. 2026: Italy North came at 14:03
            # with 11 other zones, under the 20 needed, was dropped, and stayed missing until the evening)
            d1_old = {}
            try:
                with open(d1_path) as fh:
                    _o = json.load(fh)
                if _o.get('pricesOnly') and _o.get('date') == d1:
                    d1_old = _o.get('zones') or {}
            except (OSError, ValueError, AttributeError):
                d1_old = {}
            if len(nxt) >= 20 or (nxt and len(d1_old) >= 20):
                snap = {'date': d1, 'zones': {}, 'pricesOnly': True}
                for z in nxt:
                    e = {'avg': z['today'], 'min': z['min'], 'max': z['max'], 'negH': z['negHours'], 'hourly': z['hourly']}
                    pk, off = peak_offpeak_from_hourly(z['hourly'])
                    if pk is not None: e['peakAvg'] = pk
                    if off is not None: e['offAvg'] = off
                    snap['zones'][z['code']] = e
                kept = [c for c in d1_old if c not in snap['zones']]
                for c in kept:
                    snap['zones'][c] = d1_old[c]
                if kept:
                    print(f"[D+1] {len(nxt)} zones read this run, {len(kept)} kept from an earlier run: {', '.join(kept)}")
                write_json(d1_path, snap)
            else:
                print(f"[D+1] only {len(nxt)} zones published yet — skipped")
    except Exception as _e:
        print(f"[D+1] skipped: {_e}")

    # Monthly files: rebuilt from the daily files of the months just written (yesterday finalized, today, D+1), never
    # from this run's own fetch. Before 11 Dec. 2026 the run appended its own row for today and nothing rewrote it,
    # so every later correction of a daily file stayed out of the monthly files (scripts/build_monthly.py).
    try:
        from build_monthly import rebuild as rebuild_monthly
        _now = datetime.utcnow()
        # in the folder this run writes to (data/history here, like every other file of this script), not the
        # repository's own copy: run elsewhere (tests/test_fetch_requests.py, in a scratch folder) it changed the real
        # monthly files, and two runs in a row logged different counts (CI, 11 Dec. 2026, 21:46 UTC)
        m = rebuild_monthly({(_now + timedelta(days=k)).strftime('%Y-%m') for k in (-1, 0, 1)}, hist=os.path.join('data', 'history'))
        print(f"[monthly] {m['changed']} rows changed, {m['added']} added, {m['removed']} removed")
    except Exception as _e:
        print(f"[monthly] skipped: {_e}")

    print(fetch_stats())
    print("\nDone. All data files written.")
