#!/usr/bin/env python3
"""The day's price events for the morning brief (config/market_context_task.md › « Price events »).

Reads only the site's files: the day-ahead history (data/history/daily/<D>.json, quarter-hours), the French daily
averages (data/history/summary_fr.json) and RTE's production, load and exchanges (data/history/rte/<YYYY-MM>.json).
Prints, for each day asked (default: yesterday and today, Paris):
  · the rank of the French daily average in its year (a yearly high or low is the brief's lead);
  · the three dearest and the cheapest quarter-hours, with their time;
  · the hours when France takes a neighbour's price (gap under 1 €/MWh) and the widest gaps: France coupled to a
    neighbour imports its price (3 Dec. 2026: 851 €/MWh at 19:00, the German price, while France stayed near
    400 €/MWh the rest of the day, its links saturated by exports);
  · at the dearest quarter-hour, French load, exports and what each source produced;
  · year-long reference points: the rank of the day's dearest quarter-hour in its year and the last day with a dearer
    one (« le quart d'heure le plus cher depuis … »), the last day with as many quarter-hours above 500 €/MWh, and the
    last earlier « peak coupling » of similar size (see peak_coupling).
A reading aid, not a cause: the brief still gives a cause only when the figures or the news give it.

    python3 scripts/brief_events.py [YYYY-MM-DD ...]
    python3 scripts/brief_events.py --year 2026            # one line per day, then the top days and every peak coupling
    python3 scripts/brief_events.py --scan 2026-11-01 2026-12-04
The reference points are computed on the fly from every daily file since 2015 (about 2 s; no summary file).
"""
import json
import os
import sys
from datetime import date, datetime, timedelta
from functools import lru_cache
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data', 'history')
NEIGHBOURS = ['DE_LU', 'BE', 'CH', 'IT_NORD', 'ES']
COUPLE_ZONES = ['DE_LU', 'BE']   # the neighbours whose peak France takes
FIRST_DAY = '2015-01-01'         # the first daily file
COUPLE_GAP = 100                 # €/MWh: Germany dearer than France by at least this, on average, the rest of the day


def load(*p):
    try:
        return json.load(open(os.path.join(DATA, *p)))
    except (OSError, ValueError):
        return None


def hhmm(i, n):
    m = i * 24 * 60 // n
    return f'{m // 60:02d}:{m % 60:02d}'


def year_rank(day):
    rows = ((load('summary_fr.json') or {}).get('zones') or {}).get('FR') or []
    yr = [r for r in rows if r.get('avg') is not None and r['d'][:4] == day[:4] and r['d'] <= day]
    me = next((r for r in yr if r['d'] == day), None)
    if not me:
        return None
    hi = 1 + sum(r['avg'] > me['avg'] for r in yr)
    lo = 1 + sum(r['avg'] < me['avg'] for r in yr)
    return me['avg'], hi, lo, len(yr)


def day_stats(day, snap=None):
    """The day's figures for the year-long reference points, or None without French prices."""
    snap = snap if snap is not None else load('daily', day + '.json')
    z = (snap or {}).get('zones') or {}
    fr = (z.get('FR') or {}).get('hourly') or []
    n = len(fr)
    idx = [i for i in range(n) if fr[i] is not None]
    if n < 24 or not idx:
        return None
    mx = max(idx, key=lambda i: fr[i])
    de = (z.get('DE_LU') or {}).get('hourly') or []
    gap = None
    if len(de) == n:
        g = [(de[i] - fr[i], i) for i in idx if de[i] is not None]
        if g:
            v, gi = max(g, key=lambda x: abs(x[0]))
            gap = {'gap': round(v, 2), 't': hhmm(gi, n)}
    return {'d': day, 'avg': z['FR'].get('avg'), 'max': fr[mx], 'max_t': hhmm(mx, n),
            'n500': sum(1 for i in idx if fr[i] > 500), 'de_gap': gap, 'coupling': peak_coupling(z, n)}


def peak_coupling(z, n):
    """France takes Germany's or Belgium's price (gap under 1 €/MWh) during its dearest quarter-hours (the top eighth
    of the day, above its median) while Germany stays at least COUPLE_GAP €/MWh dearer, on average, in the other quarter-hours.
    Returns None, or {rest_gap: Germany minus France outside the coupled quarter-hours, rest_fr: France's average
    there, episodes: the runs of consecutive coupled quarter-hours that touch the dearest ones}."""
    fr = z['FR']['hourly']
    series = {nb: (z.get(nb) or {}).get('hourly') or [] for nb in COUPLE_ZONES}
    series = {nb: h for nb, h in series.items() if len(h) == n}
    de = series.get('DE_LU')
    if not de:
        return None
    idx = [i for i in range(n) if fr[i] is not None]
    ranked = sorted(idx, key=lambda i: -fr[i])
    median = fr[ranked[len(ranked) // 2]]
    peak = {i for i in ranked[:max(1, -(-n // 8))] if fr[i] > median}   # a flat day has no peak to take
    same = {i: [nb for nb, h in series.items() if h[i] is not None and abs(h[i] - fr[i]) < 1] for i in idx}
    coupled = {i for i, nbs in same.items() if nbs}
    rest = [i for i in idx if i not in coupled and de[i] is not None]
    if not coupled & peak or not rest:
        return None
    rest_gap = sum(de[i] - fr[i] for i in rest) / len(rest)
    if rest_gap < COUPLE_GAP:
        return None
    episodes, run = [], []
    for i in range(n + 1):
        if i < n and i in coupled:
            run.append(i)
            continue
        if set(run) & peak:
            top = max(run, key=lambda j: fr[j])
            episodes.append({'from': hhmm(run[0], n), 'to': hhmm(run[-1] + 1, n) if run[-1] + 1 < n else '24:00',
                             'with': sorted({nb for j in run for nb in same[j]}), 'max': fr[top], 'max_t': hhmm(top, n)})
        run = []
    return {'rest_gap': round(rest_gap, 1), 'rest_fr': round(sum(fr[i] for i in rest) / len(rest), 1), 'episodes': episodes}


@lru_cache(maxsize=None)
def _stats(day):
    return day_stats(day)


def scan(first, last):
    """day_stats for every day from first to last (ISO dates, included) that has French prices."""
    out, d, end = [], date.fromisoformat(first), date.fromisoformat(last)
    while d <= end:
        s = _stats(d.isoformat())
        if s:
            out.append(s)
        d += timedelta(days=1)
    return out


def fmt_coupling(c):
    return (' · '.join(f'{e["from"]}–{e["to"]} with {"/".join(e["with"])}, up to {e["max"]:.0f} €/MWh at {e["max_t"]}'
                       for e in c['episodes'])
            + f' (the rest of the day France {c["rest_fr"]:.0f} €/MWh, Germany {c["rest_gap"]:+.0f} above)')


def references(me, before):
    """Reference points for the day `me` (day_stats) against `before`: every earlier day, oldest first. Before
    1 Oct. 2025 each hourly price fills its four quarter-hours, so « dearest quarter-hour since » meets hourly prices there."""
    lines = []
    yr = [s for s in before if s['d'][:4] == me['d'][:4]]
    rank = 1 + sum(s['max'] > me['max'] for s in yr)
    higher = next((s for s in reversed(before) if s['max'] > me['max']), None)
    since = (f'dearest since {higher["d"]} ({higher["max"]:.0f} at {higher["max_t"]})' if higher
             else f'dearest since the history starts ({before[0]["d"]})' if before else '')
    lines.append(f'dearest quarter-hour {me["max"]:.0f} €/MWh at {me["max_t"]}: rank {rank} of {len(yr) + 1} in {me["d"][:4]}'
                 + (' · ' + since if since else ''))
    if me['n500']:
        more = next((s for s in reversed(before) if s['n500'] >= me['n500']), None)
        lines.append(f'{me["n500"]} quarter-hours above 500 €/MWh: '
                     + (f'as many or more last on {more["d"]} ({more["n500"]})' if more else 'never as many before'))
    c = me['coupling']
    if c:
        alike = next((s for s in reversed(before) if s['coupling'] and s['coupling']['rest_gap'] >= 0.75 * c['rest_gap']), None)
        anyc = next((s for s in reversed(before) if s['coupling']), None)
        lines.append('peak coupling: ' + fmt_coupling(c))
        lines.append('  last one of similar size (Germany at least 75 % as far above the rest of the day): '
                     + (f'{alike["d"]}: {fmt_coupling(alike["coupling"])}' if alike else 'none since the history starts')
                     + (f' · last of any size {anyc["d"]}' if anyc and anyc is not alike else ''))
    return lines


def report_year(stats):
    """--year / --scan: one line per day, then the ten dearest quarter-hours and every peak coupling."""
    for s in stats:
        g = s['de_gap']
        print(f'{s["d"]}  avg {s["avg"] if s["avg"] is not None else "–":>7}  max {s["max"]:7.2f} at {s["max_t"]}'
              f'  >500: {s["n500"]:2d}' + (f'  widest DE−FR {g["gap"]:+.0f} at {g["t"]}' if g else '')
              + ('  PEAK COUPLING' if s['coupling'] else ''))
    print('\n== ten dearest quarter-hours (one per day)')
    for s in sorted(stats, key=lambda s: -s['max'])[:10]:
        print(f'  {s["d"]}  {s["max"]:.2f} €/MWh at {s["max_t"]}  (day avg {s["avg"]}, {s["n500"]} quarter-hours above 500)')
    print(f'\n== peak coupling (France at the price of {" or ".join(COUPLE_ZONES)} in its dearest quarter-hours, '
          f'Germany ≥ {COUPLE_GAP} €/MWh dearer the rest of the day)')
    eps = [s for s in stats if s['coupling']]
    for s in eps:
        print(f'  {s["d"]}  {fmt_coupling(s["coupling"])}')
    if not eps:
        print('  none')


def main(days):
    for day in days:
        snap = load('daily', day + '.json')
        if not snap:
            print(f'{day}: no prices yet'); continue
        z = snap.get('zones') or {}
        fr = (z.get('FR') or {}).get('hourly') or []
        if len(fr) < 24:
            print(f'{day}: no French quarter-hours'); continue
        n = len(fr)
        print(f'== {day} · France {z["FR"].get("avg")} €/MWh')
        r = year_rank(day)
        if r:
            avg, hi, lo, cnt = r
            tag = ' ← HIGHEST OF THE YEAR' if hi == 1 else ' ← LOWEST OF THE YEAR' if lo == 1 else ''
            print(f'  rank in {day[:4]}: {hi} of {cnt} from the top, {lo} from the bottom{tag}')
        idx = [i for i in range(n) if fr[i] is not None]
        top = sorted(idx, key=lambda i: -fr[i])[:3]
        low = min(idx, key=lambda i: fr[i])
        print('  dearest quarter-hours: ' + ', '.join(f'{hhmm(i, n)} {fr[i]:.0f}' for i in top) + f' · cheapest {hhmm(low, n)} {fr[low]:.0f} €/MWh')
        print(f'  quarter-hours above 500 €/MWh: {sum(1 for i in idx if fr[i] > 500)} · at 0 or below: {sum(1 for i in idx if fr[i] <= 0)}')
        for nb in NEIGHBOURS:
            h = (z.get(nb) or {}).get('hourly') or []
            if len(h) != n:
                continue
            same = [i for i in idx if h[i] is not None and abs(h[i] - fr[i]) < 1]
            gaps = [(h[i] - fr[i], i) for i in idx if h[i] is not None]
            if not gaps:
                continue
            g, gi = max(gaps, key=lambda x: abs(x[0]))
            hours = sorted({hhmm(i, n)[:2] + 'h' for i in same})
            print(f'  {nb}: same price as France in {len(same)} of {n} quarter-hours' + (f' ({", ".join(hours)})' if hours else '')
                  + f' · widest gap {g:+.0f} €/MWh at {hhmm(gi, n)}')
        # what France was doing at its dearest quarter-hour (RTE, same quarter-hour index)
        rte = ((load('rte', day[:7] + '.json') or {}).get('days') or {}).get(day) or {}
        i = top[0]
        parts = []
        for k, lab in (('load', 'load'), ('exchanges', 'exchanges (− = exports)'), ('nuclear', 'nuclear'), ('hydro', 'hydro'),
                       ('gas', 'gas'), ('wind', 'wind'), ('solar', 'solar')):
            a = rte.get(k) or []
            if len(a) == n and a[i] is not None:
                parts.append(f'{lab} {a[i] / 1000:.1f} GW')
        if parts:
            print(f'  at {hhmm(i, n)}: ' + ', '.join(parts))
        me = day_stats(day, snap)
        before = scan(FIRST_DAY, (date.fromisoformat(day) - timedelta(days=1)).isoformat())
        for line in references(me, before):
            print('  ' + line)
        line = imbalance(day)
        if line:
            print('  ' + line)



def imbalance(day):
    """the French imbalance prices of the day (data/history/fr_imbalance_price/<YYYY-MM>.json, ENTSO-E A85, 15 min):
    their peak, the quarter-hours above 1 000 €/MWh and the last day with a higher peak since the series starts (Oct.
    2024). 7 Dec. 2026: 8 186 €/MWh at 15:15 as first published (revised to 4 711 €/MWh by ENTSO-E a few days later), and the
    brief missed it (the owner: « on a eu des prix incroyablement hauts, non ? »)"""
    import glob
    peaks = {}
    for f in sorted(glob.glob(os.path.join(DATA, 'fr_imbalance_price', '*.json'))):
        try:
            for d, v in (json.load(open(f)).get('days') or {}).items():
                a = [x for side in ('short', 'long') for x in (v.get(side) or []) if x is not None]
                if a:
                    peaks[d] = (max(a), min(a), v)
        except (OSError, ValueError):
            pass
    if day not in peaks:
        return None
    hi, lo, v = peaks[day]
    s = [x for x in (v.get('short') or []) if x is not None] or [hi]
    n = len(v.get('short') or []) or 96
    i = max(range(len(v.get('short') or [])), key=lambda k: v['short'][k] if v['short'][k] is not None else -1e9) if v.get('short') else 0
    over = sum(1 for x in s if x > 1000)
    higher = [d for d, p in peaks.items() if d < day and p[0] > hi]
    rank = 1 + sum(1 for d, p in peaks.items() if p[0] > hi)
    since = f'highest since {max(higher)}' if higher else f'HIGHEST OF THE SERIES (since {min(peaks)})'
    tag = ' ← UNUSUAL: look for an article that explains it' if hi > 1000 or lo < -500 else ''
    return (f'imbalance prices: peak {hi:.0f} €/MWh at {hhmm(i, n)}, low {lo:.0f} €/MWh, {over} quarter-hours above 1 000 €/MWh · '
            f'rank {rank} of {len(peaks)} days · {since}{tag}')


def nuclear_changes(day):
    """the French reactors behind a change in nuclear availability, from the operators' declared outages
    (data/history/fr_outages.json, ENTSO-E A80/A77): units whose unavailability moved by 400 MW or more between the
    day before and the delivery day (noon UTC), with the type, the declared reason and the declared end, plus the outages declared or
    updated in the last three days. 17 Dec. 2026: the brief wrote « nuclear down 1.2 GW » without naming Chooz 2,
    Chinon 3 or the strike at Cruas 4 (the owner: « j'aimerais qu'on soit plus spécifique dans le texte »)."""
    try:
        ev = [e for e in json.load(open(os.path.join(DATA, 'fr_outages.json')))['events'] if e.get('fuel') == 'nuclear']
    except (OSError, ValueError, KeyError):
        return []
    def at(t):
        best = {}
        for e in ev:
            if e['start'] <= t < e['end'] and (e['id'] not in best or e['rev'] > best[e['id']]['rev']):
                best[e['id']] = e
        u = {}
        for e in best.values():
            if e['unavail'] >= u.get(e['unit'], (0, None))[0]:
                u[e['unit']] = (e['unavail'], e)
        return u
    d0 = (date.fromisoformat(day) - timedelta(days=1)).isoformat()
    a, b = at(d0 + 'T12:00Z'), at(day + 'T12:00Z')
    out = [f'nuclear unavailable: {sum(x[0] for x in a.values()) / 1000:.1f} GW on {d0}, '
           f'{sum(x[0] for x in b.values()) / 1000:.1f} GW on {day} (declared outages)']
    for unit in sorted(set(a) | set(b)):
        x, y = a.get(unit, (0, None))[0], b.get(unit, (0, None))[0]
        if abs(y - x) < 400:
            continue
        e = (b.get(unit) or a.get(unit))[1]
        why = (e.get('reason') or '').split('\n')[0].strip()
        out.append(f'{unit}: {x:.0f} → {y:.0f} MW unavailable · {e["type"]} · until {e["end"][:16]}Z'
                   + (f' · reason « {why} »' if why else '') + f' · declared {e["published"][:16]}Z')
    since = (date.fromisoformat(day) - timedelta(days=3)).isoformat()
    shown = {l.split(':')[0] for l in out[1:]}
    for unit, (mw, e) in sorted(b.items()):
        if unit in shown or mw < 400 or e['published'][:10] < since:
            continue
        why = (e.get('reason') or '').split('\n')[0].strip()
        what = 'new outage' if e['start'][:10] >= since else 'outage updated (the file keeps only the latest revision: check whether the return moved)'
        out.append(f'{unit}: {mw:.0f} MW unavailable · {e["type"]} · since {e["start"][:10]} until {e["end"][:16]}Z · {what}'
                   + (f' · reason « {why[:60]} »' if why else '') + f' · declared {e["published"][:16]}Z')
    if any('Grève' in l or 'Strike' in l for l in out):
        out.append('← a STRIKE is declared: say it, naming the unit, and look for an article on the movement')
    return out


if __name__ == '__main__':
    args = sys.argv[1:]
    if args[:1] in (['--year'], ['--scan']):
        first, last = (args[1] + '-01-01', args[1] + '-12-31') if args[0] == '--year' else (args[1], args[2])
        report_year(scan(first, last))
        sys.exit(0)
    if not args:
        t = datetime.now(ZoneInfo('Europe/Paris')).date()
        args = [(t - timedelta(days=1)).isoformat(), t.isoformat()]
    main([date.fromisoformat(a).isoformat() for a in args])
    print('== nuclear')
    for line in nuclear_changes(args[-1]):
        print('  ' + line)
