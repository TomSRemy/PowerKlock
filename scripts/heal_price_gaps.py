"""Fill the holes of the day-ahead history: a main zone missing from a past day's file is fetched
again from ENTSO-E and merged into that file (the other zones are left as they are), then the
summary index is rebuilt. Runs after every data fetch; does nothing when there is no hole.

A zone whose prices are the same as the next day's, quarter-hour for quarter-hour, holds the next day's
prices (21 Nov 2026: France and six other zones not yet published for the day, the reader kept the next
day): it is asked again; when ENTSO-E still has no document for the day, those prices are removed, a hole
rather than a wrong day.

    ENTSOE_TOKEN=… python scripts/heal_price_gaps.py [--days 400]
"""
import json, os, sys, time
from datetime import date, timedelta
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import enrich_summary as es

LOG = []
KEY = ['FR', 'DE_LU', 'BE', 'NL', 'ES', 'PT', 'IT_NORD', 'CH', 'AT', 'GB']
PRICE_KEYS = ('avg', 'min', 'max', 'negH', 'hourly', 'peakAvg', 'offAvg')
DAILY = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'history', 'daily')


def series(z):
    """a zone's quarter-hours, when they really vary (more than 4 different prices), else None"""
    h = z.get('hourly') if isinstance(z, dict) else None
    return h if h and len({v for v in h if v is not None}) > 4 else None


def main():
    days = int(sys.argv[sys.argv.index('--days') + 1]) if '--days' in sys.argv else 400
    token = os.environ.get('ENTSOE_TOKEN')
    if not token:
        sys.exit('ENTSOE_TOKEN missing')
    healed, calls, CAP = 0, 0, 120   # at most 120 requests a run, one every 0.3 s: far under ENTSO-E's 400 a minute; a big hole is filled over a few runs
    fn = os.path.join(DAILY, date.today().isoformat() + '.json')
    nxt = {z: series(v) for z, v in ((json.load(open(fn)).get('zones') or {}) if os.path.exists(fn) else {}).items()}   # the next day's quarter-hours, as stored (today's for yesterday)
    for k in range(1, days + 1):   # yesterday and before, newest first: today and tomorrow are the main fetch's job
        d = date.today() - timedelta(days=k)
        fp = os.path.join(DAILY, d.isoformat() + '.json')
        if not os.path.exists(fp):
            nxt = {}
            continue
        snap = json.load(open(fp))
        zones = snap.setdefault('zones', {})
        after, nxt = nxt, {z: series(v) for z, v in zones.items()}
        holes = [z for z in KEY if not (isinstance(zones.get(z), dict) and zones[z].get('avg') is not None)
                 and (z != 'GB' or 'GB' in zones)]   # GB only when the file ever had it (not published since Brexit)
        copies = [z for z, v in zones.items() if series(v) and series(v) == after.get(z)]
        if not holes and not copies:
            continue
        got, removed = {}, []
        for z in holes + copies:
            if calls >= CAP:
                break
            calls += 1; time.sleep(0.3)
            try:
                h = es.fetch_prices_for_date(token, z, d)
            except Exception as e:
                print(f'{d} {z}: {e}'); h = None
            if h and any(v is not None for v in h) and h != after.get(z):
                got[z] = h
                LOG.append({'day': d.isoformat(), 'zone': z, 'result': 'filled' if z in holes else 'copy of the next day replaced', 'points': len(h)})
                continue
            if z in copies and h is None:   # ENTSO-E not reached: asked again at the next run
                continue
            if z in copies:   # ENTSO-E has nothing for this day: the next day's prices go, the day stays a hole
                for key in PRICE_KEYS:
                    zones[z].pop(key, None)
                if not zones[z]:
                    zones.pop(z)
                removed.append(z)
                LOG.append({'day': d.isoformat(), 'zone': z, 'result': 'copy of the next day removed (no document for the day)'})
            else:   # what ENTSO-E answered, to see why (no document, other resolution, error)
                try:
                    st = date.fromisoformat(d.isoformat())
                    raw = es._entsoe_fetch(token, {'documentType': 'A44', 'in_Domain': es.ZONES_EIC.get(z), 'out_Domain': es.ZONES_EIC.get(z),
                                                   'periodStart': st.strftime('%Y%m%d') + '0000', 'periodEnd': (st + timedelta(days=1)).strftime('%Y%m%d') + '0000'})
                    import re as _re
                    info = 'resolutions ' + ','.join(sorted(set(_re.findall(r'<resolution>([^<]+)</resolution>', raw or '')))) + ' · ' + (raw or '')[:160].replace('\n', ' ')
                except Exception as e:
                    info = 'error: ' + str(e)[:200]
                LOG.append({'day': d.isoformat(), 'zone': z, 'result': 'empty', 'answer': info})
        if not got and not removed:
            print(f'{d}: {holes} still missing'); continue
        part = es.build_daily_snapshot(d.isoformat(), got, {}) if got else {}
        for z, v in (part.get('zones') or {}).items():
            zones.setdefault(z, {}).update(v)   # the prices only: the zone's production arrays stay
        json.dump(snap, open(fp, 'w'), separators=(',', ':'))
        healed += 1
        print(f'{d}: filled {sorted(got)}' + (f', next day\'s prices removed {removed}' if removed else ''))
    # days that differ from the second source (scripts/verify_prices.py → price_check.json), last 30 days:
    # asked again to ENTSO-E (the publication may have been corrected since, as NL on 10 Oct 2026)
    chk = {}
    try:
        chk = json.load(open(os.path.join(os.path.dirname(DAILY), 'price_check.json'))).get('zones') or {}
    except (OSError, ValueError):
        pass
    for z, info in chk.items():
        for row in (info.get('days') or [])[-30:]:
            d = date.fromisoformat(row['day'])
            if (date.today() - d).days > 30 or calls >= CAP:
                continue
            fp = os.path.join(DAILY, d.isoformat() + '.json')
            if not os.path.exists(fp):
                continue
            calls += 1; time.sleep(0.3)
            try:
                h = es.fetch_prices_for_date(token, z, d)
            except Exception as e:   # network or ENTSO-E: this day stays as it is, the others go on
                print(f'  {z} {d}: not asked again ({e})')
                h = None
            if not h:
                continue
            part = (es.build_daily_snapshot(d.isoformat(), {z: h}, {}).get('zones') or {}).get(z)
            if not part:
                continue
            snap = json.load(open(fp)); zz = snap.setdefault('zones', {}).setdefault(z, {})
            if abs((zz.get('avg') or 0) - part['avg']) >= 0.005:
                zz.update(part); json.dump(snap, open(fp, 'w'), separators=(',', ':')); healed += 1
                LOG.append({'day': d.isoformat(), 'zone': z, 'result': 'refetched', 'was': row.get('ours'), 'now': part['avg'], 'second_source': row.get('ec')})
    if calls >= CAP:
        print(f'request cap reached ({CAP}): the rest at the next run')
    if healed:
        es.recalc_summary_from_daily()
    print(f'{healed} day(s) healed')
    if LOG:
        json.dump({'run': date.today().isoformat(), 'log': LOG[-200:]}, open(os.path.join(os.path.dirname(DAILY), 'heal_log.json'), 'w'), indent=0)


if __name__ == '__main__':
    main()
