#!/usr/bin/env python3
"""French nuclear unavailability declared for the coming 35 days, day by day, from the operators' REMIT messages.

The PowerKlock index (js/morning.js, _mrnAhead) held nuclear flat at the last day's availability for 4 weeks: an
announced outage or an extension (« three reactors off until the end of January ») only reached it once it had happened.
Owner, 18 Dec. 2026: « une annonce non attendue sur le nucléaire qui fait péter les prix, tu l'as pas ». This file gives
the index the declared unavailability of each coming day, and keeps the profile of the day before so the site can say
what changed since yesterday.

Reads  data/history/fr_outages.json (ENTSO-E A80/A77, latest revision of each message, scripts/fetch_fr_outages.py)
Writes data/nuc_ahead.json:
    {"updated", "asof" (the outages' own time), "days": [["YYYY-MM-DD", MW declared unavailable at 12:00 Paris], ...],
     "prev": {"asof", "days"} (the profile as it stood on an earlier day, for the change since yesterday),
     "units": [{"unit", "type", "mw", "start", "end", "published"}] (the nuclear outages declared in the last 3 days)}
    python scripts/build_nuc_ahead.py
"""
import json
import os
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data', 'history', 'fr_outages.json')
OUT = os.path.join(ROOT, 'data', 'nuc_ahead.json')
PARIS = ZoneInfo('Europe/Paris')
DAYS = 35


def noon_utc(d):
    """12:00 Paris time of delivery day d, as the outages' own UTC strings (YYYY-MM-DDTHH:MMZ)"""
    return datetime(d.year, d.month, d.day, 12, tzinfo=PARIS).astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%MZ')


def profile(events, start, n=DAYS):
    """[[day, MW unavailable at noon], ...] for n days from start: the sum of the declared unavailability of every
    nuclear outage running at that time (one line per message and unit, the file keeps the latest revision)"""
    out = []
    for i in range(n):
        d = start + timedelta(days=i)
        t = noon_utc(d)
        out.append([d.isoformat(), round(sum(e.get('unavail') or 0 for e in events if e['start'] <= t < e['end']))])
    return out


def build(src, old, now):
    ev = [e for e in src.get('events', []) if e.get('fuel') == 'nuclear' and e.get('start') and e.get('end')]
    today = now.astimezone(PARIS).date()
    days = profile(ev, today)
    # the profile of an earlier day is kept once a day: the first run of a new day moves the stored one to « prev »
    prev = old.get('prev') if old else None
    if old and old.get('days') and old['days'][0][0] < today.isoformat():
        prev = {'asof': old.get('asof'), 'days': old['days']}
    cut = (now - timedelta(days=3)).strftime('%Y-%m-%dT%H:%MZ')
    units = sorted(({'unit': e['unit'], 'type': e.get('type'), 'mw': round(e.get('unavail') or 0), 'start': e['start'], 'end': e['end'],
                     'published': e.get('published')} for e in ev if (e.get('published') or '') >= cut and e['end'] > noon_utc(today)),
                   key=lambda u: u['published'] or '', reverse=True)
    return {'updated': now.strftime('%Y-%m-%dT%H:%MZ'), 'asof': src.get('updated'),
            'source': 'ENTSO-E Transparency Platform, unavailability of production units (A80, A77): French nuclear, declared by the operators',
            'days': days, 'prev': prev, 'units': units[:20]}


def main():
    try:
        src = json.load(open(SRC))
    except (OSError, ValueError):
        print('no outages file: nothing written')
        return
    try:
        old = json.load(open(OUT))
    except (OSError, ValueError):
        old = None
    out = build(src, old, datetime.now(timezone.utc))
    with open(OUT, 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    d = out['days']
    print(f"nuclear declared unavailable: {d[0][1]} MW today, {round(sum(v for _, v in d[:28]) / 28)} MW on average over 28 days")


if __name__ == '__main__':
    main()
