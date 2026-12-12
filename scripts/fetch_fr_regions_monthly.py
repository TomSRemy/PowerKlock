#!/usr/bin/env python3
"""Monthly figures of each French region (12 mainland regions), kept month by month.

RTE's regional real-time data only hold the months not yet consolidated: once RTE consolidates
them they leave it.
data/history/fr_regional_capture.json (scripts/fetch_fr_regions_capture.py) only holds the
consolidated data (end of August 2026 when this job was written). This job keeps one compact
file per month, so the months in between are never lost.

Source: RTE éCO2mix regional, the zipped files RTE publishes on eco2mix.rte-france.com (scripts/eco2mix_files.py;
read from ODRÉ until 12 Dec. 2026, whose robots.txt forbids scripts on its API). The names of ODRÉ's datasets stay
as the identifiers of the two natures in the files written:
  eco2mix-regional-cons-def   consolidated and final data, 30-min (half-hour averages stamped at their start)
  eco2mix-regional-tr         real-time data, 15-min (instantaneous values at the stamp)
A month is taken from the consolidated dataset when it is complete there, else from the
real-time one; a month kept from the real-time data is fetched again from the consolidated
data once RTE has consolidated it.
Prices: France day-ahead, data/history/daily/<D>.json (zone FR, 96 quarter-hours on the
Paris clock of delivery day D, published daily average `avg`).

Calculation, for each region r, month m and technology k (wind, solar):
  each row (UTC time t, power V in MW, over its step of 15 or 30 min) is placed on its
  Paris delivery day D and quarter-hour slot q = hour*4 + minute//15; its price P is the slot
  price of D (a 30-min row: the mean of its two quarter-hours);
  energy        E = Σ V × step (MWh), every row, prices or not;
  capture price C = Σ P·V / Σ V over the rows with a price (all steps, negative prices included);
  M0-like price M = Σ P·V / Σ V over the rows with P ≥ 0 (the CRE M0 convention: negative steps
                left out), so the gap to the national M0 compares like with like;
  baseload      B = mean of the published daily averages `avg` of the month's days (never the
                mean of the quarter-hours: a 25-hour day keeps 96 slots);
  capture rate  C / B;  gap to M0  M − M0 (CRE official M0 of data/cre_m0.json, else its
                PowerKlock estimate);  gap to national  C − C(sum of the 12 regions);
  load factor   mean of RTE's TCH (% of installed capacity) over the month's rows;
  negative share  share of E produced at P < 0.
Clock changes: rows are keyed by their UTC time and placed on the Paris clock. The 23-hour day has
no rows in the missing hour (92 quarter-hours: RTE's files fill it with copies, left out). On the 25-hour day RTE
publishes the repeated hour once (checked 25 Oct. 2026 and 26 Oct. 2025: 02:00-02:45 summer time is absent),
so that day counts 96 quarter-hours, as RTE publishes them: nothing is filled in; their slot holds
the mean price of the repeated hour, as the daily files do. Rows are de-duplicated on (region, UTC time).

Writes data/history/regions/<YYYY-MM>.json (format at the end of build_month), and data/history/regions/live.json
(write_live) for the page Système › Régions and the load-factor table, which read ODRÉ in the browser until 12 Dec.
2026: the regions' daily averages of the last LIVE_DAYS days (real-time data) and their monthly load factors (TCH)
since 2020 (final and consolidated data, then real-time for the months not consolidated yet).
    python scripts/fetch_fr_regions_monthly.py                  # missing months, then the current one
    python scripts/fetch_fr_regions_monthly.py --from 2026-09   # from that month on (backfill)
    python scripts/fetch_fr_regions_monthly.py --month 2026-10 --force
    python scripts/fetch_fr_regions_monthly.py --lf-backfill        # monthly load factors of live.json again since 2020
"""
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import eco2mix_files as E2M   # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DAILY = os.path.join(ROOT, 'data', 'history', 'daily')
OUT = os.path.join(ROOT, 'data', 'history', 'regions')
CRE_M0 = os.path.join(ROOT, 'data', 'cre_m0.json')
DEF, TR = 'eco2mix-regional-cons-def', 'eco2mix-regional-tr'
PARIS = ZoneInfo('Europe/Paris')
# RTE / ODRÉ field → short key, energies in MWh
FIELDS = {'consommation': 'cons', 'nucleaire': 'nuc', 'thermique': 'therm', 'eolien': 'wind', 'solaire': 'solar',
          'hydraulique': 'hydro', 'pompage': 'pump', 'bioenergies': 'bio', 'ech_physiques': 'exch',
          'stockage_batterie': 'batIn', 'destockage_batterie': 'batOut'}
TECH = {'wind': 'tch_eolien', 'solar': 'tch_solaire'}
RECHECK_DAYS = 10      # a month kept from real-time data is fetched again this long after it ends
LIVE = os.path.join(OUT, 'live.json')
LIVE_DAYS = 45
LF_FROM = 2020         # RTE publishes regional load factors (TCH) from 2020 (none in the files of 2013-2019)
# daily averages of live.json: short key ← RTE / ODRÉ field
LIVE_FIELDS = {'cons': 'consommation', 'wind': 'eolien', 'solar': 'solaire', 'lf_wind': 'tch_eolien', 'lf_solar': 'tch_solaire',
               'nuc': 'nucleaire', 'hydro': 'hydraulique', 'thermal': 'thermique', 'bio': 'bioenergies', 'exch': 'ech_physiques'}


_rows = {}


def month_rows(ds, ym):
    """RTE éCO2mix regional rows of the Paris month (ODRÉ's field names), nature ds"""
    if (ds, ym) not in _rows:
        y, m = map(int, ym.split('-'))
        last = date(y + (m == 12), m % 12 + 1, 1) - timedelta(days=1)
        _rows[(ds, ym)] = E2M.rows('regional', 'def' if ds == DEF else 'tr', date(y, m, 1), last)
    return _rows[(ds, ym)]


def bounds(ym):
    """[start, end) of the month in Paris time, as UTC datetimes"""
    y, m = map(int, ym.split('-'))
    a = datetime(y, m, 1, tzinfo=PARIS)
    b = datetime(y + (m == 12), m % 12 + 1, 1, tzinfo=PARIS)
    return a.astimezone(timezone.utc), b.astimezone(timezone.utc)


def quarter_count(ym):
    """quarter-hours RTE publishes in the month: the Paris clock's, the repeated October hour once (92 on the
    23-hour day, 96 on the 25-hour day)"""
    a, b = bounds(ym)
    n, d = 0, a.astimezone(PARIS).date()
    while d < b.astimezone(PARIS).date():
        e = d + timedelta(days=1)
        real = (datetime(e.year, e.month, e.day, tzinfo=PARIS) - datetime(d.year, d.month, d.day, tzinfo=PARIS)).total_seconds() // 900
        n += min(96, int(real))
        d = e
    return n


def coverage(ds, ym):
    """non-empty consumption rows of the month in a nature, and their latest time"""
    t = [r['date_heure'] for r in month_rows(ds, ym) if r.get('consommation') is not None]
    return len(t), max(t) if t else None


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


_prices = {}


def day_prices(d):
    """(96 FR slots on the Paris clock, published daily average) of delivery day d, or (None, None)"""
    if d not in _prices:
        out = (None, None)
        try:
            with open(os.path.join(DAILY, d + '.json')) as f:
                z = (json.load(f).get('zones') or {}).get('FR') or {}
            h = z.get('hourly')
            if isinstance(h, list) and len(h) == 96 and any(v is not None for v in h):
                out = (h, z.get('avg'))
        except (OSError, ValueError):
            pass
        _prices[d] = out
    return _prices[d]


def m0_ref(ym):
    """national M0 of the month: CRE official, else the PowerKlock estimate (data/cre_m0.json)"""
    try:
        c = json.load(open(CRE_M0))
    except (OSError, ValueError):
        return None
    off, est = c.get('official') or {}, (c.get('estimate') or {}).get(ym) or {}
    ref = {}
    for k in TECH:
        if (off.get(k) or {}).get(ym) is not None:
            ref[k], ref[k + 'Src'] = off[k][ym], 'cre'
        elif est.get(k) is not None:
            ref[k], ref[k + 'Src'] = round(est[k], 2), 'estimate'
    return ref or None


def r2(x, n=2):
    return None if x is None else round(x, n)


def build_month(ym, ds):
    rows = month_rows(ds, ym)
    seen = {}
    for r in rows:
        if r.get('date_heure') and r.get('code_insee_region'):
            seen[(r['code_insee_region'], r['date_heure'])] = r        # de-duplicated on (region, UTC time)
    # time step: 15 min when any row off the half-hour carries data, else 30
    step = 30
    for (c, t), r in seen.items():
        if datetime.fromisoformat(t).minute % 30 and num(r.get('consommation')) is not None:
            step = 15
            break
    h = step / 60
    reg, days, last = {}, set(), None
    for (c, t), r in sorted(seen.items()):
        if all(num(r.get(f)) is None for f in FIELDS):
            continue                                    # empty slot published ahead of time
        u = datetime.fromisoformat(t)
        loc = u.astimezone(PARIS)
        d = loc.date().isoformat()
        q = loc.hour * 4 + loc.minute // 15
        slots, _ = day_prices(d)
        ps = [slots[i] for i in range(q, min(q + step // 15, 96)) if slots[i] is not None] if slots else []
        p = sum(ps) / len(ps) if ps else None
        g = reg.setdefault(c, {'name': r.get('libelle_region'), 'n': 0, 'mwh': {}, 'lf': {k: [0.0, 0] for k in TECH},
                               'pv': {k: [0.0, 0.0, 0.0, 0.0, 0.0] for k in TECH}, 'daily': {}})
        g['n'] += 1
        days.add(d)
        last = max(last or t, t)
        dd = g['daily'].setdefault(d, [0.0, 0.0, 0.0])
        for f, k in FIELDS.items():
            v = num(r.get(f))
            if v is None:
                continue
            if k in TECH:
                v = max(0.0, v)
            g['mwh'][k] = g['mwh'].get(k, 0.0) + v * h
        for i, k in enumerate(('wind', 'solar', 'cons')):
            dd[i] += max(0.0, num(r.get({'wind': 'eolien', 'solar': 'solaire', 'cons': 'consommation'}[k])) or 0.0) * h
        for k, f in TECH.items():
            v, lf = max(0.0, num(r.get({'wind': 'eolien', 'solar': 'solaire'}[k])) or 0.0), num(r.get(f))
            if lf is not None:
                g['lf'][k][0] += lf
                g['lf'][k][1] += 1
            if p is None:
                continue
            a = g['pv'][k]               # Σ P·V, Σ V (priced), Σ P·V (P≥0), Σ V (P≥0), Σ V (P<0)
            a[0] += p * v; a[1] += v
            if p >= 0:
                a[2] += p * v; a[3] += v
            else:
                a[4] += v
    # baseload: published daily averages of the days present
    avgs = [day_prices(d)[1] for d in sorted(days)]
    avgs = [a for a in avgs if a is not None]
    base = sum(avgs) / len(avgs) if avgs else None
    ref = m0_ref(ym)
    nat = {k: [0.0, 0.0] for k in TECH}
    for g in reg.values():
        for k in TECH:
            nat[k][0] += g['pv'][k][0]; nat[k][1] += g['pv'][k][1]
    natcap = {k: (nat[k][0] / nat[k][1] if nat[k][1] else None) for k in TECH}
    dlist = sorted(days)
    expected = quarter_count(ym) if step == 15 else quarter_count(ym) // 2
    regions = {}
    for c, g in sorted(reg.items()):
        o = {'name': g['name'], 'rows': g['n'], 'mwh': {k: round(v) for k, v in g['mwh'].items()},
             'lf': {k: r2(s / n) if n else None for k, (s, n) in g['lf'].items()}, 'cap': {}, 'm0': {}, 'rate': {},
             'negShare': {}, 'priced': {}, 'gapNat': {}, 'gapM0': {},
             'daily': {k: [round(g['daily'].get(d, [0, 0, 0])[i]) for d in dlist] for i, k in enumerate(('wind', 'solar', 'cons'))}}
        for k in TECH:
            pv, cp, mp, ng, e = g['pv'][k][0], g['pv'][k][1], g['pv'][k][2], g['pv'][k][4], g['mwh'].get(k, 0.0) / h
            cap = pv / cp if cp > 0 else None
            m0 = mp / g['pv'][k][3] if g['pv'][k][3] > 0 else None
            o['cap'][k] = r2(cap)
            o['m0'][k] = r2(m0)
            o['rate'][k] = r2(cap / base, 4) if cap is not None and base and base > 0 else None
            o['negShare'][k] = r2(ng / cp, 4) if cp > 0 else None
            o['priced'][k] = r2(cp / e, 4) if e > 0 else None
            o['gapNat'][k] = r2(cap - natcap[k]) if cap is not None and natcap[k] is not None else None
            o['gapM0'][k] = r2(m0 - ref[k]) if m0 is not None and ref and ref.get(k) is not None else None
        regions[c] = o
    full = min((g['n'] for g in reg.values()), default=0) >= 0.99 * expected
    return {
        'month': ym,
        'source': {'dataset': ds, 'url': E2M.BASE, 'publisher': 'RTE éCO2mix regional (files of eco2mix.rte-france.com)',
                   'nature': 'consolidated' if ds == DEF else 'real-time'},
        'prices': 'France day-ahead, data/history/daily (published daily avg for the baseload)',
        'stepMin': step, 'expectedRows': expected, 'through': last, 'complete': bool(full and reg),
        'days': dlist, 'priceDays': len(avgs), 'base': r2(base),
        'm0Ref': ref, 'national': {k: {'cap': r2(natcap[k]), 'mwh': round(sum(g['mwh'].get(k, 0) for g in reg.values()))} for k in TECH},
        'unit': {'mwh': 'MWh', 'lf': '% of installed capacity (RTE TCH, mean)', 'cap': 'EUR/MWh', 'm0': 'EUR/MWh (P>=0 steps)',
                 'daily': 'MWh per Paris day, same order as days'},
        'regions': regions,
    }


def months(a, b):
    y, m = map(int, a.split('-'))
    while f'{y:04d}-{m:02d}' <= b:
        yield f'{y:04d}-{m:02d}'
        y, m = y + (m == 12), m % 12 + 1


def refresh_m0(path, d):
    """gap to M0 from the latest data/cre_m0.json (published after the month), no download"""
    ref = m0_ref(d['month'])
    if not ref or ref == d.get('m0Ref'):
        return False
    d['m0Ref'] = ref
    for o in d['regions'].values():
        for k in TECH:
            m0 = (o.get('m0') or {}).get(k)
            o['gapM0'][k] = r2(m0 - ref[k]) if m0 is not None and ref.get(k) is not None else None
    return True


def write(path, d):
    old = None
    try:
        old = json.load(open(path))
    except (OSError, ValueError):
        pass
    if old and {k: v for k, v in old.items() if k != 'updated'} == d:
        return False
    d = dict(d, updated=datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'))
    tmp = path + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(d, f, separators=(',', ':'), ensure_ascii=False)
    os.replace(tmp, path)
    return True


def lf_months(rows, acc):
    """monthly sums of the load factors: acc[label][YYYY-MM] = [Σ wind, n wind, Σ solar, n solar] (Paris months)"""
    for r in rows:
        a = acc.setdefault(r['libelle_region'], {}).setdefault(r['date'][:7], [0.0, 0, 0.0, 0])
        if r.get('tch_eolien') is not None:
            a[0] += r['tch_eolien']; a[1] += 1
        if r.get('tch_solaire') is not None:
            a[2] += r['tch_solaire']; a[3] += 1
    return acc


def write_live(today, backfill=False):
    """data/history/regions/live.json: {updated, source, days: {D: {region: {cons, wind, …, n}}},
    lf: {region: {YYYY-MM: [wind %, solar %, n wind, n solar]}}} (n = quarter- or half-hours behind each mean)"""
    try:
        old = json.load(open(LIVE))
    except (OSError, ValueError):
        old = {}
    lf = {} if backfill or not old.get('lf') else {reg: dict(m) for reg, m in old['lf'].items()}
    y0 = LF_FROM if not lf else today.year - 1       # the years before are final: kept as computed
    # consolidated and final data (the final file of a year wins), then real-time data for the months they lack
    acc = lf_months(E2M.rows('regional', 'def', date(y0, 1, 1), today), {})
    tr = E2M.rows('regional', 'tr', today - timedelta(days=400), today)
    acc_tr = lf_months(tr, {})
    for reg, ms in acc_tr.items():
        for ym, a in ms.items():
            if not (acc.get(reg, {}).get(ym) or [0, 0, 0, 0])[1]:
                acc.setdefault(reg, {})[ym] = a
    for reg, ms in acc.items():
        for ym, (w, nw, s_, ns) in ms.items():
            if nw or ns:
                lf.setdefault(reg, {})[ym] = [r2(w / nw) if nw else None, r2(s_ / ns) if ns else None, nw, ns]
    days = {}
    first = (today - timedelta(days=LIVE_DAYS)).isoformat()
    for r in tr:
        if r['date'] < first:
            continue
        o = days.setdefault(r['date'], {}).setdefault(r['libelle_region'], {k: [0.0, 0] for k in LIVE_FIELDS})
        for k, f in LIVE_FIELDS.items():
            v = r.get(f)
            if v is not None:
                o[k][0] += v; o[k][1] += 1
    out_days = {}
    for d, regs in sorted(days.items()):
        row = {}
        for reg, o in sorted(regs.items()):
            if not o['cons'][1]:
                continue
            row[reg] = {k: (r2(s_ / n, 1) if n else None) for k, (s_, n) in o.items()}
            row[reg]['n'] = o['cons'][1]
        if row:
            out_days[d] = row
    d = {'source': E2M.SOURCE + ' (regional: real-time data for the days; final, consolidated then real-time data for the '
                   'monthly load factors)',
         'unit': {'days': 'MW daily mean (lf_*: % of installed capacity, RTE TCH)', 'lf': '[wind %, solar %, n wind, n solar]'},
         'days': out_days, 'lf': {reg: dict(sorted(m.items())) for reg, m in sorted(lf.items())}}
    w = write(LIVE, d)
    print(f'live.json: {len(out_days)} days, load factors of {len(lf)} regions '
          f'({min((min(m) for m in lf.values()), default="-")} → {max((max(m) for m in lf.values()), default="-")})'
          f'{"" if w else ", unchanged"}', flush=True)


def main(argv):
    os.makedirs(OUT, exist_ok=True)
    force = '--force' in argv
    arg = lambda k: argv[argv.index(k) + 1] if k in argv and argv.index(k) + 1 < len(argv) else None
    today = datetime.now(PARIS).date()
    cur = today.strftime('%Y-%m')
    have = sorted(f[:7] for f in os.listdir(OUT) if f.endswith('.json') and len(f) == 12)
    if arg('--month'):
        todo = [arg('--month')]
    else:
        start = arg('--from')
        if not start:
            if have:
                start = have[0]
            else:      # first run: from the first month of the real-time data (the consolidated data ends just before)
                tr = [r['date'] for r in E2M.rows('regional', 'tr', today - timedelta(days=200), today) if r.get('consommation') is not None]
                start = min(tr)[:7] if tr else cur
        todo = list(months(start, cur))
    changed = 0
    for ym in todo:
        path = os.path.join(OUT, ym + '.json')
        try:
            old = json.load(open(path))
        except (OSError, ValueError):
            old = None
        y, m = map(int, ym.split('-'))
        ended = date(y + (m == 12), m % 12 + 1, 1)
        n_def, _ = coverage(DEF, ym)
        need = quarter_count(ym) // 2 * 12
        ds = DEF if n_def >= 0.99 * need else None
        if old and not force:
            src = (old.get('source') or {}).get('dataset')
            # a price day published since the file was written (a gap repaired): compute the month again
            priced = sum(day_prices(x)[1] is not None for x in old.get('days') or []) <= (old.get('priceDays') or 0)
            if src == DEF and old.get('complete') and priced:
                if refresh_m0(path, old) and write(path, {k: v for k, v in old.items() if k != 'updated'}):
                    changed += 1
                print(ym, 'kept (consolidated)', flush=True)
                continue
            if ds is None and old.get('complete') and priced and (today - ended).days > RECHECK_DAYS:
                if refresh_m0(path, old) and write(path, {k: v for k, v in old.items() if k != 'updated'}):
                    changed += 1
                print(ym, 'kept (real-time, complete)', flush=True)
                continue
        if ds is None:
            n_tr, _ = coverage(TR, ym)
            ds = TR if n_tr else (DEF if n_def else None)
        if ds is None:
            print(ym, f'no regional data in {DEF} or {TR}' + (' (a month lost: the real-time data no longer holds it)' if old is None and ym < cur else ''), flush=True)
            continue
        d = build_month(ym, ds)
        if not d['regions']:
            print(ym, 'no rows', flush=True)
            continue
        if old and (old.get('source') or {}).get('dataset') == DEF and ds == TR:
            print(ym, 'kept: consolidated data already held', flush=True)
            continue
        w = write(path, d)
        changed += w
        print(ym, ds, f"{len(d['regions'])} regions, {d['stepMin']} min, through {d['through']}, complete={d['complete']}, "
              f"{'written' if w else 'unchanged'} ({os.path.getsize(path) // 1024} KB)", flush=True)
    print(f'{changed} file(s) changed', flush=True)
    write_live(today, backfill='--lf-backfill' in argv)


if __name__ == '__main__':
    if os.environ.get('INPUT_CRON'):
        print('slot', os.environ['INPUT_CRON'])
    main(sys.argv[1:])
