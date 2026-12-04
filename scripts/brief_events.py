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
  · at the dearest quarter-hour, French load, exports and what each source produced.
A reading aid, not a cause: the brief still gives a cause only when the figures or the news give it.

    python3 scripts/brief_events.py [YYYY-MM-DD ...]
"""
import json
import os
import sys
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data', 'history')
NEIGHBOURS = ['DE_LU', 'BE', 'CH', 'IT_NORD', 'ES']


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


if __name__ == '__main__':
    args = sys.argv[1:]
    if not args:
        t = datetime.now(ZoneInfo('Europe/Paris')).date()
        args = [(t - timedelta(days=1)).isoformat(), t.isoformat()]
    main([date.fromisoformat(a).isoformat() for a in args])
