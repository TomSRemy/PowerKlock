"""The phone app's light data file: data/app.json, what the app's Today and Grid screens draw, cut from the site's own
data files (about 60 KB instead of about 2 MB of history files).

Usage: python3 scripts/build_app_json.py [repo_dir] [out_json] [--now 2026-12-10T19:00:00Z]
       (defaults: . and data/app.json; --now is for the tests)

The file keeps each source under the name the app asks for, with the same shape, holding only the fields and the days
the app reads:  {"built": "...Z", "v": 1, "files": {"prices.json": {...}, "history/daily/2026-12-10.json": {...}, ...}}
js/app.js reads it first (lite()) and falls back to the site's own file for anything it does not hold, and for
everything when app.json is missing or older than two hours. tests/test_app_json.py checks that both ways draw the
same screens. France's generation of the day is not in it: the app reads it live (RTE éCO2mix through js/fr-rte.js).

Built by ONE job only (owner, 11 Dec. 2026): build_tv.yml, every 15 minutes by day and every hour at night
(workers/scheduler/schedule.json), which catches the inputs of every data job. It is rewritten when its content
changes; unchanged, at most once an hour (so a quiet night does not commit it every run), which is enough for the app
(it trusts the file for two hours) and for the watchdog (scripts/check_data_freshness.py, 3 hours).
"""
import json
import os
import re
import sys
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

PARIS = ZoneInfo('Europe/Paris')
HEARTBEAT_S = 55 * 60          # unchanged, rewritten no more often than this: once per hourly night run, at most once an hour
                               # by day (the app trusts it for 2 hours, the watchdog for 3)
SESSIONS = 30                  # sessions drawn by the sparklines of Today
NUC_DAYS = 21                  # days of nuclear availability kept (the app draws 14 and compares with 7 days before)


def _args(argv):
    pos, now = [], None
    it = iter(argv)
    for a in it:
        if a == '--now':
            now = next(it)
        elif a.startswith('--now='):
            now = a[6:]
        else:
            pos.append(a)
    repo = pos[0] if pos else '.'
    out = pos[1] if len(pos) > 1 else os.path.join(repo, 'data', 'app.json')
    t = datetime.fromisoformat(now.replace('Z', '+00:00')) if now else datetime.now(timezone.utc)
    return repo, out, t.astimezone(timezone.utc)


def _ts(s):
    """'2026-12-10T21:00Z' (outage messages) → UTC datetime."""
    return datetime.fromisoformat(s.replace('Z', '+00:00'))


def _midnight(d):
    """Midnight in Paris of the day d (ISO), as a UTC datetime."""
    return datetime.combine(date.fromisoformat(d), datetime.min.time(), PARIS).astimezone(timezone.utc)


def build(repo, now):
    D = os.path.join(repo, 'data')

    def J(p):
        try:
            with open(os.path.join(D, p), encoding='utf-8') as f:
                return json.load(f)
        except (OSError, ValueError):
            return None

    today = now.astimezone(PARIS).date()
    iso = lambda k: (today + timedelta(days=k)).isoformat()   # noqa: E731
    D0, D1, Dm = iso(0), iso(1), iso(-1)
    F = {}

    # ── Today ──
    nl = J('newsletter.json')
    if nl:
        F['newsletter.json'] = {'brief': nl.get('brief'), 'brief_en': nl.get('brief_en'),
                                'cons': [{'deadline': c.get('deadline'), 'title': c.get('title')} for c in nl.get('cons') or [] if c.get('deadline')]}

    # the imbalance prices of the two latest days published (this month's file and the one before)
    mo = D0[:7]
    pm = (date.fromisoformat(mo + '-01') - timedelta(days=1)).isoformat()[:7]
    im, imp = J(f'history/fr_imbalance_price/{mo}.json'), J(f'history/fr_imbalance_price/{pm}.json')
    idays = {}
    idays.update((imp or {}).get('days') or {})
    idays.update((im or {}).get('days') or {})
    last2 = sorted(idays)[-2:]
    if im is not None or imp is not None:
        F[f'history/fr_imbalance_price/{mo}.json'] = {'days': {d: {'short': idays[d].get('short'), 'long': idays[d].get('long')} for d in last2}}
        F[f'history/fr_imbalance_price/{pm}.json'] = {'days': {}}

    # France's day-ahead prices of the days the app shows: yesterday, today, tomorrow and the imbalance days
    for d in sorted({iso(-2), Dm, D0, D1, *last2}):
        j = J(f'history/daily/{d}.json')
        z = ((j or {}).get('zones') or {}).get('FR') if isinstance((j or {}).get('zones'), dict) else None
        if z:
            F[f'history/daily/{d}.json'] = {'zones': {'FR': {k: z[k] for k in ('avg', 'hourly', 'peakAvg', 'negH', 'negHours') if k in z}}}
        elif d == D1:
            F[f'history/daily/{d}.json'] = {}          # tomorrow not published yet: said here, so the app does not ask for a file that is not there

    neg = J('neg_forecast.json')
    if neg:
        F['neg_forecast.json'] = {'days': {d: {'price': v.get('price'), 'expected_hours': v.get('expected_hours')} for d, v in (neg.get('days') or {}).items()}}

    pp = J('rte_pp.json')
    if pp:
        F['rte_pp.json'] = {'days': pp.get('days') or {}, 'known': pp.get('known')}

    fm = J('fr_market.json')
    curve = [{'tenor': x.get('tenor'), 'contract': x.get('contract')} for x in (fm or {}).get('forwardCurve') or []]
    if fm:
        F['fr_market.json'] = {'forwardCurve': curve, 'forwardCurveDate': fm.get('forwardCurveDate')}
    tenor = {x['tenor']: x['contract'] for x in reversed(curve)}          # the first of each tenor, as the app's find()
    y1 = re.search(r'20\d\d', str(tenor.get('Y+1') or ''))
    cy = y1.group(0) if y1 else None

    fc = J('history/fr_market_contracts_FR.json')
    if fc:
        names = {tenor.get(t) for t in ('Y+1', 'Q+1', 'M+1')} - {None}
        F['history/fr_market_contracts_FR.json'] = {'FR': {
            k: {'marketName': v.get('marketName'), 'points': dict(sorted((v.get('points') or {}).items())[-SESSIONS:])}
            for k, v in (fc.get('FR') or {}).items() if v.get('marketName') in names}}

    cm = J('commodities.json')
    if cm:
        S = cm.get('series') or {}
        out = {'series': {}, 'calYears': {'ttf': {}}}
        for y, v in ((cm.get('calYears') or {}).get('ttf') or {}).items():
            out['calYears']['ttf'][y] = {'dates': (v.get('dates') or [])[-SESSIONS:], 'values': (v.get('values') or [])[-SESSIONS:]}
        if S.get('eua'):
            out['series']['eua'] = {'contract': S['eua'].get('contract'), 'points': (S['eua'].get('points') or [])[-SESSIONS:]}
        na = (S.get('fr_nuc_avail') or {}).get('points') or []
        if na:
            out['series']['fr_nuc_avail'] = {'points': na[-NUC_DAYS:]}
            first = na[-NUC_DAYS:][0][0]
            out['series']['fr_nuc_avail_fc'] = {'points': [p for p in (S.get('fr_nuc_avail_fc') or {}).get('points') or [] if p[0] >= first]}
        F['commodities.json'] = out
    nuc_last = ((((cm or {}).get('series') or {}).get('fr_nuc_avail') or {}).get('points') or [[None]])[-1][0]

    cap = J('history/fr_capture.json')
    if cap and cap.get('days'):
        ym = cap['days'][-1][0][:7]
        lym = str(int(ym[:4]) - 1) + ym[4:]
        F['history/fr_capture.json'] = {'fields': cap.get('fields'), 'days': [r for r in cap['days'] if r[0][:7] in (ym, lym)]}

    bd = J('history/bess_da.json')
    if bd and bd.get('months'):
        bm = bd['months'][-1]
        lm = str(int(bm['m'][:4]) - 1) + bm['m'][4:]
        keep = [x for x in bd['months'][:-1] if x.get('m') == lm][:1] + [bm]
        F['history/bess_da.json'] = {'months': [{'m': x['m'], **({'2h': {'pf': x['2h'].get('pf')}} if x.get('2h') else {})} for x in keep]}

    ev = J('events.json')
    if ev:
        F['events.json'] = {'items': [{'date': x.get('date'), **({'short': x['short']} if x.get('short') else {'title': x.get('title')}), 'source': (x.get('source') or [])[:1]}
                                      for x in ev.get('items') or [] if str(x.get('date') or '') >= iso(-2)]}

    ac = J('auction_calendar.json')
    if ac:
        F['auction_calendar.json'] = {'auctions': [{k: x.get(k) for k in ('type', 'date', 'label_fr', 'label_en')} for x in ac.get('auctions') or []
                                                   if str(x.get('date') or '') >= iso(-2) and (x.get('type') == 'go_fr' or x['date'] <= iso(45))]}

    # guarantees of origin: the rows of the Cal+1 year, the last 30 by date (a text file, kept as text)
    try:
        with open(os.path.join(D, 'go_prices.csv'), encoding='utf-8') as f:
            lines = f.read().split('\n')
        rows = [(ln, ln.split(',')) for ln in lines[1:]]
        rows = [(ln, r) for ln, r in rows if len(r) > 6 and r[4] == 'GO AIB Renewable' and r[5] == cy and r[6]]
        rows.sort(key=lambda x: x[1][1])
        F['go_prices.csv'] = '\n'.join([lines[0]] + [ln for ln, _ in rows[-SESSIONS:]])
    except OSError:
        pass

    # ── Grid ──
    g = J('genmix.json')
    if g:
        fr = (g.get('countries') or {}).get('FR') or {}
        F['genmix.json'] = {'updated': g.get('updated'), 'countries': {'FR': {k: v for k, v in fr.items() if not isinstance(v, (dict, list))}}}

    ld = J('load.json')
    if ld:
        F['load.json'] = {'countries': {'FR': {'actual': ((ld.get('countries') or {}).get('FR') or {}).get('actual')}}}

    fo = J('forecast.json')
    if fo:
        days = (((fo.get('zones') or {}).get('FR') or {}).get('days')) or {}
        F['forecast.json'] = {'zones': {'FR': {'days': {d: {k: v[k] for k in ('wind', 'solar', 'load') if k in v} for d, v in days.items()}}}}

    xb = J('crossborder.json')
    if xb:
        F['crossborder.json'] = {'countries': {'FR': (xb.get('countries') or {}).get('FR') or []}}

    pr = J('prices.json')
    if pr:
        F['prices.json'] = {'zones': [{'code': z.get('code'), 'today': z.get('today')} for z in pr.get('zones') or []]}

    # outage messages: the latest revision of each, kept where its id first appears (the app's order), for the
    # outages that overlap the days the app looks at (from the last day of the nuclear series to the day after tomorrow)
    ou = J('history/fr_outages.json')
    if ou:
        best, order = {}, []
        for e in ou.get('events') or []:
            if e['id'] not in best:
                order.append(e['id'])
                best[e['id']] = e
            elif e.get('rev', 0) > best[e['id']].get('rev', 0):
                best[e['id']] = e
        lo = _midnight(min(Dm, nuc_last or Dm)) - timedelta(days=1)
        hi = _midnight(iso(3))
        keep = []
        for i in order:
            e = best[i]
            try:
                if (e.get('unavail') or 0) > 0 and _ts(e['end']) > lo and _ts(e['start']) < hi:
                    keep.append({k: e.get(k) for k in ('id', 'rev', 'unit', 'fuel', 'type', 'start', 'end', 'unavail')})
            except (KeyError, ValueError):
                continue
        F['history/fr_outages.json'] = {'events': keep}

    wx = J('weather_outlook.json')
    if wx:
        t = ((((wx.get('countries') or {}).get('FR') or {}).get('series')) or {}).get('temp') or {}
        ix = [i for i, d in enumerate(t.get('days') or []) if d >= Dm]
        F['weather_outlook.json'] = {'countries': {'FR': {'series': {'temp': {k: [(t.get(k) or [None] * (i + 1))[i] for i in ix] for k in ('days', 'mean', 'normal')}}}}}

    raw = J('rte_pp_raw.json')
    if raw:
        vals = (raw.get('answer') or {}).get('values') if isinstance(raw.get('answer'), dict) else None
        F['rte_pp_raw.json'] = {'answer': {'values': {k: v for k, v in (vals or {}).items() if re.fullmatch(r'\d{4}-\d\d-\d\d', k) and k >= iso(-30)}}}

    # hourly physical flows on France's borders, yesterday and today
    for ym in sorted({mo, Dm[:7]}):
        fl = J(f'history/flows/{ym}.json')
        if fl:
            F[f'history/flows/{ym}.json'] = {'days': {d: {'FR': v['FR']} for d, v in (fl.get('days') or {}).items() if d in (Dm, D0) and v.get('FR')}}

    return {'built': now.strftime('%Y-%m-%dT%H:%M:%SZ'), 'v': 1, 'files': F}


def main(argv):
    repo, out, now = _args(argv)
    new = build(repo, now)
    try:
        with open(out, encoding='utf-8') as f:
            old = json.load(f)
    except (OSError, ValueError):
        old = None
    if old and old.get('files') == new['files'] and old.get('v') == new['v']:
        try:
            age = (now - datetime.fromisoformat(old['built'].replace('Z', '+00:00'))).total_seconds()
        except (KeyError, ValueError):
            age = HEARTBEAT_S
        if 0 <= age < HEARTBEAT_S:
            print(f'{out}: unchanged, built {int(age // 60)} min ago, kept')
            return
    tmp = out + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(new, f, ensure_ascii=False, separators=(',', ':'))
    os.replace(tmp, out)
    print(f'{out}: {os.path.getsize(out) / 1024:.0f} KB, {len(new["files"])} files')


if __name__ == '__main__':
    main(sys.argv[1:])
