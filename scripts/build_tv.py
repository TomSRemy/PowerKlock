"""Figures for the office TV screen (powerklock.com/tv/): one small file, data/tv.json, built from the site's own data files.
Usage: python3 scripts/build_tv.py [repo_dir] [out_json]   (defaults: . and data/tv.json)
Run by .github/workflows/build_tv.yml; the page reads data/tv.json every 5 minutes.
"""
import csv, json, os, sys
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import market_conv as MC  # noqa: E402   the site's conventions for written readings

repo = sys.argv[1] if len(sys.argv) > 1 else '.'
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(repo, 'data', 'tv.json')
D = os.path.join(repo, 'data')
J = lambda p: json.load(open(os.path.join(D, p), encoding='utf-8'))

days = sorted(f[:-5] for f in os.listdir(os.path.join(D, 'history/daily')) if f.endswith('.json'))
paris_today = datetime.now(ZoneInfo('Europe/Paris')).date().isoformat()
today = paris_today if paris_today in days else [d for d in days if d <= paris_today][-1]
tomorrow = (date.fromisoformat(today) + timedelta(days=1)).isoformat()

def day(d):
    p = os.path.join(D, 'history/daily', d + '.json')
    if not os.path.exists(p):
        return None
    z = json.load(open(p))['zones']
    fr = z.get('FR')
    if not fr:
        return None
    r = {k: fr.get(k) for k in ('avg', 'min', 'max', 'negH', 'peakAvg', 'offAvg')}
    r['q'] = fr.get('hourly')
    r['de'] = (z.get('DE_LU') or {}).get('avg')
    return r

spot30 = []
for d in [x for x in days if x <= today][-30:]:
    x = day(d)
    if x and x['avg'] is not None:
        spot30.append([d, x['avg']])
y = [d for d in days if d < today]
yday = day(y[-1]) if y else None

cs = J('history/commodities_series.json')['series']
def series(key, n=200):
    pts = cs[key]['points']
    return pts[-n:]

chain = J('history/fr_market_calchain.json')['FR']['years']
cals = []
y0 = int(today[:4]) + 1
for yr in (y0, y0 + 1, y0 + 2):
    c = chain.get(str(yr))
    if c:
        v = c['values'][0] if isinstance(c['values'][0], list) else c['values']
        cals.append({'y': yr, 'pts': [list(p) for p in zip(c['dates'][-130:], v[-130:])]})

go = []
with open(os.path.join(D, 'go_prices.csv'), encoding='utf-8') as f:
    for r in csv.DictReader(f):
        if r['product'] == 'GO AIB Renewable' and r['year'] == str(y0) and r['bid']:
            mid = (float(r['bid']) + float(r['ask'])) / 2 if r['ask'] else float(r['bid'])
            go.append([r['mail_date'], round(mid, 3)])
go = sorted(go)[-26:]

dg = J('market_digest.json')
news = J('news.json')['items']
cut = (datetime.now(timezone.utc) - timedelta(hours=36)).isoformat()
keep = [n for n in news if n.get('date', '') >= cut and n.get('trust') in ('press', 'official')
        and set(n.get('topics', []) + n.get('tags', [])) & {'power', 'gas', 'renewables', 'nuclear', 'carbon'}]
keep.sort(key=lambda n: -(n.get('impact') or 0))
news_out = [{'t': n['title'], 's': n.get('source') or n.get('site'), 'd': n['date']} for n in keep[:5]]

# neighbours, today and tomorrow
ZN = [('FR', 'France'), ('DE_LU', 'Allemagne'), ('BE', 'Belgique'), ('NL', 'Pays-Bas'), ('CH', 'Suisse'), ('IT_NORD', 'Italie N.'), ('ES', 'Espagne')]
def zavg(d):
    p = os.path.join(D, 'history/daily', d + '.json')
    if not os.path.exists(p):
        return {}
    z = json.load(open(p))['zones']
    return {k: (z.get(k) or {}).get('avg') for k, _ in ZN}
zt, zm = zavg(today), zavg(tomorrow)
zones = [{'k': k, 'n': n, 't': zt.get(k), 'm': zm.get(k)} for k, n in ZN]
# spot by month, 13 months (mean of the daily averages)
from collections import defaultdict
mm = defaultdict(list)
for d in days:
    if d <= today:
        x = day(d)
        if x and x['avg'] is not None:
            mm[d[:7]].append(x['avg'])
# hourly profile, France: today vs the last 30 days (mean, min, max of each hour)
def hours(q):
    out = []
    for h in range(24):
        v = [x for x in (q or [])[h * 4:h * 4 + 4] if x is not None]
        out.append(round(sum(v) / len(v), 2) if v else None)
    return out
H30 = [hours((day(d) or {}).get('q')) for d in [x for x in days if x < today][-30:]]
prof = {'today': hours(day(today)['q']), 'mean': [], 'lo': [], 'hi': []}
for h in range(24):
    v = [r[h] for r in H30 if r[h] is not None]
    prof['mean'].append(round(sum(v) / len(v), 2)); prof['lo'].append(min(v)); prof['hi'].append(max(v))
monthly = [[m, round(sum(v) / len(v), 2), len(v)] for m, v in sorted(mm.items())][-13:]

# negative hours per month, France, since Jan of 3 years ago
nm = defaultdict(float)
y_start = str(int(today[:4]) - 2) + '-01'
for d in days:
    if d[:7] >= y_start and d <= today:
        x = day(d)
        if x and x['negH'] is not None:
            nm[d[:7]] += x['negH']
negmonths = [[m, round(v, 2)] for m, v in sorted(nm.items())]


# ---------- système électrique ----------
FAC = {'B14': 12, 'B10': 24, 'B11': 24, 'B12': 24, 'B13': 17, 'B18': 12, 'B19': 11, 'B16': 45, 'B04': 490, 'B05': 820, 'B06': 650,
       'B01': 230, 'B17': 580, 'B15': 26, 'B09': 38, 'B20': 700, 'B25': 0, 'B02': 1050, 'B03': 820}
CAT = [('Nucléaire', ['B14'], '#A78BDB'), ('Hydraulique', ['B10', 'B11', 'B12', 'B13'], '#4C9BE8'), ('Éolien', ['B18', 'B19'], '#14D3A9'),
       ('Solaire', ['B16'], '#FBBF24'), ('Gaz', ['B04'], '#ED6965'), ('Bioénergies', ['B01', 'B17'], '#94D2BD'), ('Charbon, fioul', ['B05', 'B06', 'B02', 'B03'], '#B5651D')]
gm = J('genmix.json'); bc = (gm['countries'].get('FR') or {}).get('byCode') or {}; tot = sum(bc.values())
if tot:
    seen = set(c for _, cs, _ in CAT for c in cs)
    mix = [{'n': n, 'mw': sum(bc.get(c, 0) for c in cs), 'c': col} for n, cs, col in CAT]
    rest = sum(v for k, v in bc.items() if k not in seen)
    if rest: mix.append({'n': 'Autres', 'mw': rest, 'c': '#7A93AB'})
    co2_now, mix_asof = round(sum(v * FAC.get(k, 700) for k, v in bc.items()) / tot), gm['updated']
else:   # FR skipped by the source this run (18 Dec. 2026): keep the last mix with its own time rather than fail the job
    try: prev = json.load(open(out, encoding='utf-8')).get('system') or {}
    except (OSError, ValueError): prev = {}
    mix, tot, co2_now, mix_asof = prev.get('mix') or [], prev.get('total') or 0, prev.get('co2'), prev.get('asof')
DF = {'nuclear': 12, 'hydro': 24, 'wind': 11, 'solar': 45, 'biomass': 230, 'fossil': 490, 'other': 580}
def gdays(y1):
    """{day: {fuel: MW}} for France up to year y1, from the files of y1 - 2 to y1: a day goes by its date, not its
    file (a file written before the New Year fix may hold the first days of the next year; the newer file wins)"""
    out = {}
    for y in range(y1 - 2, y1 + 1):
        p = os.path.join(D, 'history/genmix_daily/%d.json' % y)
        if not os.path.exists(p): continue
        z = json.load(open(p))['zones'].get('FR') or {}
        out.update({d: {f: z[f][i] for f in DF} for i, d in enumerate(z.get('days', []))})
    return out
GALL = gdays(int(today[:4]))
G26 = {d: v for d, v in GALL.items() if d[:4] == today[:4]}
G25 = {d: v for d, v in GALL.items() if d[:4] == str(int(today[:4]) - 1)}
def ci(r):
    t = sum(r[f] or 0 for f in DF); return round(sum((r[f] or 0) * DF[f] for f in DF) / t, 1) if t else None
co2_30 = []
for d in sorted(GALL)[-30:]:   # the last 30 days, across New Year in January
    ly = str(int(d[:4]) - 1) + d[4:]
    co2_30.append([d, ci(GALL[d]), ci(GALL[ly]) if ly in GALL else None])
nuc = {'cur': [[d, round(G26[d]['nuclear'] / 1000, 1)] for d in sorted(G26) if G26[d]['nuclear']],
       'prev': [[str(int(d[:4]) + 1) + d[4:], round(G25[d]['nuclear'] / 1000, 1)] for d in sorted(G25) if G25[d]['nuclear']]}
nowz = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ')
ev = [e for e in J('history/fr_outages.json')['events'] if e['fuel'] == 'nuclear' and e['start'] <= nowz < e['end']]
nuc['units'] = len(set(e['unit'] for e in ev)); nuc['unavail'] = round(sum(e['unavail'] for e in ev) / 1000, 1)
ld = J('load.json')['countries'].get('FR') or {}   # FR skipped by the source this run: the tile shows no load rather than the job failing
fh = {}
for y in (int(today[:4]) - 1,):
    p = os.path.join(D, 'history/fr_hourly/%d.json' % y)
    if os.path.exists(p): fh = json.load(open(p))['days']
lyd = (date.fromisoformat(today) - timedelta(days=364)).isoformat()   # same weekday last year
load = {'actual': ld.get('actual'), 'forecast': ld.get('forecast'), 'ly': (fh.get(lyd) or {}).get('l'), 'lyd': lyd, 'peak': ld.get('peak')}
bde = gm['countries'].get('DE_LU', {}).get('byCode', {})
co2_de = round(sum(v * FAC.get(k, 700) for k, v in bde.items()) / sum(bde.values())) if bde else None
def lowc(r):   # share of nuclear, hydro, wind and solar in the day's production, %, as the TV tile
    t = sum(r[f] or 0 for f in DF); return round(sum(r[f] or 0 for f in ('nuclear', 'hydro', 'wind', 'solar')) / t * 100, 1) if t else None
low30 = [[d, lowc(GALL[d])] for d in sorted(GALL)[-30:]]
system = {'co2_de': co2_de, 'mix': mix, 'total': tot, 'co2': co2_now, 'asof': mix_asof, 'co2_30': co2_30, 'low30': low30, 'nuc': nuc, 'load': load}

# ---------- drivers: why prices move ----------
def hmean(a):
    v = [x for x in (a or []) if x is not None]; return sum(v) / len(v) if v else None
FH = {}
for y in {today[:4], (date.fromisoformat(today) - timedelta(days=1)).isoformat()[:4]}:
    pth = os.path.join(D, 'history/fr_hourly/%s.json' % y)
    if os.path.exists(pth): FH.update(json.load(open(pth))['days'])
yd = (date.fromisoformat(today) - timedelta(days=1)).isoformat()
def dd(a, b):
    return None if a is None or b is None else round((a - b) / 1000, 2)
t0, t1 = FH.get(today, {}), FH.get(yd, {})
d1 = {k: dd(hmean(t0.get(c)), hmean(t1.get(c))) for k, c in (('load', 'l'), ('wind', 'w'), ('solar', 's'), ('nuc', 'n'))}
if today in GALL and yd in GALL: d1['gas'] = dd(GALL[today]['fossil'], GALL[yd]['fossil'])
FC = J('forecast.json')['zones']['FR']['days']
d2 = {k: dd(hmean(FC.get(tomorrow, {}).get(c)), hmean(FC.get(today, {}).get(c))) for k, c in (('load', 'load'), ('wind', 'wind'), ('solar', 'solar'))}
wk = lambda d: date.fromisoformat(d).weekday()
s30 = sorted(GALL)[-30:]
def avg30(G, ds, f):
    v = [G[d][f] for d in ds if d in G and G[d][f] is not None]; return round(sum(v) / len(v) / 1000, 2) if v else None
ly30 = [str(int(d[:4]) - 1) + d[4:] for d in s30]
sys30 = {f: [avg30(GALL, s30, f), avg30(GALL, ly30, f)] for f in ('fossil', 'nuclear', 'wind', 'hydro')}
drivers = {'d1': d1, 'd2': d2, 'wd': [wk(yd), wk(today), wk(tomorrow)], 'sys30': sys30}

# ---------- billing month, long history, prod vs conso, renewables ----------
mtd = [x for x in spot30 if x[0][:7] == today[:7]]
month_long = []
mm2 = defaultdict(list)
for d in days:
    if '2019-01-01' <= d <= today:
        x = day(d)
        if x and x['avg'] is not None: mm2[d[:7]].append(x['avg'])
month_long = [[m, round(sum(v) / len(v), 1)] for m, v in sorted(mm2.items())]
pvc = []
for d in [x for x in sorted(GALL) if x < today][-21:]:
    prod = sum((GALL[d][f] or 0) for f in DF)
    l = hmean(FH.get(d, {}).get('l'))
    pvc.append([d, round(prod / 1000, 2), round(l / 1000, 2) if l else None])
CR = J('cre_m0.json'); est, off = CR['estimate'], CR['official']
renew = []
for m in sorted(est)[-13:]:
    e = est[m]; ow, osol = off.get('wind', {}).get(m), off.get('solar', {}).get(m)
    renew.append({'m': m, 'base': e.get('baseAll') or e.get('base'), 'wM0': ow if ow is not None else e.get('wind'), 'sM0': osol if osol is not None else e.get('solar'),
                  'wCap': e.get('windCap'), 'sCap': e.get('solarCap'), 'off': ow is not None and osol is not None})
enr30 = [[d, round((GALL[d]['wind'] or 0) / 1000, 2), round((GALL[d]['solar'] or 0) / 1000, 2),
          round(((GALL.get(str(int(d[:4]) - 1) + d[4:]) or {}).get('wind') or 0) / 1000 + ((GALL.get(str(int(d[:4]) - 1) + d[4:]) or {}).get('solar') or 0) / 1000, 2)] for d in [x for x in sorted(GALL) if x < today][-30:]]
extra = {'mtd': {'avg': round(sum(x[1] for x in mtd) / len(mtd), 2) if mtd else None, 'n': len(mtd)}, 'month_long': month_long, 'pvc': pvc, 'renew': renew, 'enr30': enr30}

# ---------- PowerBrunch-style briefing ----------
WX = J('weather_outlook.json')['countries']['FR']['series']
wx = {'days': WX['temp']['days']}
for k in ('temp', 'wind', 'solar'):
    if k in WX:
        wx[k] = {f: WX[k][f] for f in ('mean', 'p10', 'p90', 'normal', 'actual')}
FM = J('history/fr_forward_monthly.json')['months']
mlong = dict((m, v) for m, v in month_long)
fwdm = []
for m in sorted(FM)[:6]:
    bench = [mlong.get('%d-%s' % (y, m[5:])) for y in (2023, 2024, 2025)]
    bench = [b for b in bench if b is not None]
    fwdm.append({'m': m, 'v': FM[m]['value'], 'bench': round(sum(bench) / len(bench), 1) if bench else None, 'from': FM[m]['from']})
# nuclear available against the operator's forecast, GW (the convention's nuclear signal: below the forecast supports prices)
NA, NF = cs.get('fr_nuc_avail', {}).get('points') or [], dict((cs.get('fr_nuc_avail_fc', {}).get('points') or []))
nucgap = [[d, round(v / 1000, 1), round(NF[d] / 1000, 1)] for d, v in NA if d in NF][-14:]
nuc28 = [[d, round((GALL[d]['nuclear'] or 0) / 1000, 2), round(((GALL.get(str(int(d[:4]) - 1) + d[4:]) or {}).get('nuclear') or 0) / 1000, 2)] for d in [x for x in sorted(GALL) if x < today][-21:]]
# solar output, this year against the same date last year (TV, Pourquoi ce prix)
sol28 = [[d, round((GALL[d]['solar'] or 0) / 1000, 2), round(((GALL.get(str(int(d[:4]) - 1) + d[4:]) or {}).get('solar') or 0) / 1000, 2)] for d in [x for x in sorted(GALL) if x < today][-21:]]
FRM = J('drivers/frames.json')
wf = {'spot': FRM['spot']['w'][-1], 'cal': FRM['cal']['w'][-1], 'm1': FRM['m1']['w'][-1]}
NB = J('newsletter_brief.json')
brief = {'asof': NB.get('asof'), 'title': (NB.get('brunch') or {}).get('title') or NB.get('week_title'), 'keys': NB.get('week_keys') or []}

# ---------- 5-page build: stacked production, load vs normal, context, CRE tenders ----------
mixd = []
for d in [x for x in sorted(GALL) if x < today][-21:]:
    g = GALL[d]; l = hmean(FH.get(d, {}).get('l'))
    mixd.append([d] + [round((g[f] or 0) / 1000, 2) for f in ('nuclear', 'hydro', 'wind', 'solar', 'fossil', 'biomass', 'other')] + [round(l / 1000, 2) if l else None])
LH = {}
for y in range(2016, int(today[:4]) + 1):
    pth = os.path.join(D, 'history/fr_hourly/%d.json' % y)
    if os.path.exists(pth):
        for d, v in json.load(open(pth))['days'].items():
            m = hmean(v.get('l'))
            if m: LH[d] = m / 1000
def roll7(d):
    ds = [(date.fromisoformat(d) - timedelta(days=k)).isoformat() for k in range(7)]
    v = [LH[x] for x in ds if x in LH]; return sum(v) / len(v) if len(v) >= 5 else None
loadn = []
for k in range(90, 0, -1):
    d = (date.fromisoformat(today) - timedelta(days=k)).isoformat()
    norm = [roll7(str(y) + d[4:]) for y in range(2016, 2026) if d[5:] != '02-29']
    norm = [x for x in norm if x]
    loadn.append([d, round(LH[d], 2) if d in LH else None, round(roll7(d), 2) if roll7(d) else None, round(sum(norm) / len(norm), 2) if norm else None])
# the context (« Pourquoi ce prix › Géopolitique », ticker, outlook): one writer for the day's analysis (the owner, 12 Dec.
# 2026), the Claude morning brief, as scripts/market_digest.py hands it on (its topics, each with its tone from the
# conventions of scripts/market_conv.py); only the markets-and-world subjects (market_conv.merge_topics), and nothing when
# the digest is not today's or yesterday's
dg_fresh = (dg.get('asof') or '') >= (date.fromisoformat(paris_today) - timedelta(days=1)).isoformat()
ctx = [{'t': c['topic'], 'x': c['text'], 'tone': c['tone'], 'src': c['from']}
       for c in MC.merge_topics([c for c in dg.get('context') or [] if c.get('kind') != 'since'] if dg_fresh else [], [])]
cre = sorted([r for r in J('cre_tenders.json')['rows'] if r.get('result') and r.get('price') and r['tech'] in ('Photovoltaïque sol', 'Éolien terrestre', 'Photovoltaïque bâtiment')], key=lambda r: r['result'])
cre = [{'d': r['result'], 'tech': r['tech'], 'p': r['price'], 'kept': r['kept_mw'], 'off': r['offered_mw'], 'ao': r['ao'], 'per': r['period']} for r in cre if r['result'] >= '2021-01-01']

# ---------- today's production vs consumption, hour by hour ----------
def q2h(a):
    if not a: return [None] * 24
    if len(a) == 24: return [None if v is None else round(v / 1000, 2) for v in a]
    k = len(a) // 24; out = []
    for h in range(24):
        v = [x for x in a[h * k:(h + 1) * k] if x is not None]; out.append(round(sum(v) / len(v) / 1000, 2) if v else None)
    return out
T0 = FH.get(today, {}); FCT = FC.get(today, {})
# consumption done so far: RTE éCO2mix, the same source and hour as the production (ENTSO-E's load comes one to two
# hours later, so the chart stopped at 20 h at 22:15 on 3 Dec 2026); ENTSO-E when RTE has nothing for today
LR = q2h(T0.get('l'))
today_pc = {'n': q2h(T0.get('n')), 'w': q2h(T0.get('w')), 's': q2h(T0.get('s')), 'l': LR if any(v is not None for v in LR) else q2h(ld.get('actual')), 'lf': q2h(ld.get('forecast')),
            'wf': q2h(FCT.get('wind')), 'sf': q2h(FCT.get('solar'))}

data = {
    'built': datetime.now(timezone.utc).isoformat(timespec='minutes'),
    'today': today, 'tomorrow': tomorrow,
    'spot': {'today': day(today), 'tomorrow': day(tomorrow), 'yday': {'avg': yday['avg']} if yday else None},
    'spot30': spot30,
    'cals': cals,
    'ttf': series('ttf'), 'eua': series('eua'), 'brent': series('brent'),
    'go': {'y': y0, 'pts': go},
    'digest': {'asof': dg.get('asof'), 'context': dg.get('context', []), 'outlook': dg.get('outlook', {})},
    'news': news_out,
    'profile': prof,
    'system': system,
    'drivers': drivers,
    'extra': extra,
    'wx': wx, 'fwdm': fwdm, 'brief': brief, 'wf': wf, 'nuc28': nuc28, 'nucgap': nucgap, 'sol28': sol28, 'mixd': mixd, 'today_pc': today_pc, 'loadn': loadn, 'ctx': ctx, 'cre': cre,
    'negmonths': negmonths,
    'monthly': monthly,
}
json.dump(data, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('ok', today, tomorrow, len(spot30), [c['y'] for c in cals], len(go), len(news_out))

# ---------- records / graph of the day ----------
def since_high(series, hi=True):
    """series: [[date, value]...] sorted; returns date of last earlier point at least as extreme, or None (= record)."""
    d, v = series[-1]
    for dd, vv in reversed(series[:-1]):
        if (vv >= v if hi else vv <= v): return dd
    return None
def gap(d0, d1):
    fx = lambda x: x + '-15' if len(x) == 7 else (x + '-07-01' if len(x) == 4 else x[:10])
    return (date.fromisoformat(fx(d1)) - date.fromisoformat(fx(d0))).days if d0 else 99999
FRMOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
def ddate(s):
    if len(s) == 4: return s
    if len(s) == 7: return '%s %s' % (FRMOIS[int(s[5:7]) - 1], s[:4])
    return '%d %s %s' % (int(s[8:10]), FRMOIS[int(s[5:7]) - 1], s[:4])
recs = []
def add(page, title_hi, title_lo, series, hi, unit, window, kind, label):
    s0 = since_high(series, hi); g = gap(s0, series[-1][0])
    word = 'plus haut' if hi else 'plus bas'
    title = (f'{label} : {word} jamais vu' if s0 is None else f'{label} : {word} depuis {ddate(s0)}')
    recs.append({'page': page, 'score': g, 'title': title, 'unit': unit, 'kind': kind, 'pts': series[-window:], 'since': s0})
ML = [[m, v] for m, v in month_long if m < today[:7]] + ([[today[:7], extra['mtd']['avg']]] if extra['mtd']['n'] >= 5 else [])
add(0, '', '', ML, ML[-1][1] >= ML[-2][1], '€/MWh', 24, 'bar', 'Spot moyen ' + ('du mois' if extra['mtd']['n'] >= 5 else 'de ' + ddate(ML[-1][0])))
DS = [[d, day(d)['avg']] for d in days if '2019-01-01' <= d <= today and day(d) and day(d)['avg'] is not None]
add(0, '', '', DS, DS[-1][1] >= DS[-2][1], '€/MWh', 60, 'bar', 'Spot du jour')
L7 = [[d, round(roll7(d), 2)] for d in sorted(LH) if d <= today and roll7(d)]
add(1, '', '', L7, True, 'GW', 120, 'line', 'Consommation (moyenne 7 j)')
NU = [[d, round(G26[d]['nuclear'] / 1000, 1)] for d in sorted(G26) if d < today and G26[d]['nuclear']]
NU = [[d, round(G25[d]['nuclear'] / 1000, 1)] for d in sorted(G25) if G25[d]['nuclear']] + NU
add(1, '', '', NU, NU[-1][1] >= NU[-8][1], 'GW', 120, 'line', 'Production nucléaire')
TT = cs['ttf']['points']; add(2, '', '', TT, TT[-1][1] >= TT[-6][1], '€/MWh', 180, 'line', 'Gaz TTF')
C7 = [list(p) for p in zip(chain[str(y0)]['dates'], chain[str(y0)]['values'][0] if isinstance(chain[str(y0)]['values'][0], list) else chain[str(y0)]['values'])]
add(2, '', '', C7, C7[-1][1] >= C7[-6][1], '€/MWh', 260, 'line', 'Cal %d' % y0)
M0W = [[m, est[m].get('wind')] for m in sorted(est) if est[m].get('wind') is not None]
add(3, '', '', M0W, M0W[-1][1] >= M0W[-2][1], '€/MWh', 24, 'bar', 'M0 éolien')
NY = defaultdict(float)
for m, v in nm.items(): NY[m[:4]] += v
for d in days:
    if d[:4] < str(int(today[:4]) - 2) and d <= today:
        x = day(d)
        if x and x['negH']: NY[d[:4]] += x['negH']
NYs = [[y, round(NY[y])] for y in sorted(NY)]
add(3, '', '', NYs, True, 'h', 10, 'bar', 'Heures négatives %s' % today[:4])
data['records'] = recs

# PP days (capacity mechanism, signalled by RTE the day before) since 1 November; ok = signal read in the last 36 h
data['pp'] = None
fp = os.path.join(D, 'rte_pp.json')
if os.path.exists(fp):
    PP = json.load(open(fp, encoding='utf-8'))
    try:
        fresh = datetime.now(timezone.utc) - datetime.fromisoformat((PP.get('updated') or '').replace('Z', '+00:00')) < timedelta(hours=36)
    except ValueError:
        fresh = False
    td = date.fromisoformat(paris_today)
    ws = date(td.year if td.month >= 11 else td.year - 1, 11, 1).isoformat()
    data['pp'] = {'ok': fresh, 'from': ws, 'via': PP.get('via'), 'known': PP.get('known'),
                  'days': sorted(d for d, v in (PP.get('days') or {}).items() if d >= ws and (v or {}).get('pp'))}

# nuclear unavailability announced by the operator (REMIT), today and the next four weeks, GW at noon UTC
nev = [e for e in J('history/fr_outages.json')['events'] if e['fuel'] == 'nuclear']
data['nucfc'] = []
for k in range(0, 29, 7):
    t = (datetime.fromisoformat(today + 'T12:00:00+00:00') + timedelta(days=k)).strftime('%Y-%m-%dT%H:%MZ')
    on = [e for e in nev if e['start'] <= t < e['end']]
    data['nucfc'].append([t[:10], round(sum(e['unavail'] for e in on) / 1000, 1), len({e['unit'] for e in on})])

# the last 7 complete delivery days hour by hour: production by source and consumption, GW (TV, Réseau page)
MIXK = {'nuc': ('nuclear',), 'hyd': ('hydro',), 'win': ('wind',), 'sol': ('solar',), 'bio': ('biomass',)}
mix7 = {'d': [], 'h': {k: [] for k in ('nuc', 'hyd', 'win', 'sol', 'bio', 'gas', 'oth', 'load')}}
for k in range(-7, 0):
    dd = (date.fromisoformat(paris_today) + timedelta(days=k)).isoformat()
    fp = os.path.join(D, 'history/daily/%s.json' % dd)
    z = ((json.load(open(fp, encoding='utf-8')).get('zones') or {}).get('FR') or {}) if os.path.exists(fp) else {}
    n = len(z.get('load') or [])
    per = n // 24 if n in (24, 96) else 0
    if not per:
        continue

    def hm(a, h, per=per):
        v = [x for x in (a or [])[h * per:(h + 1) * per] if x is not None]
        return sum(v) / len(v) / 1000 if v else None
    gas = (z.get('byCode') or {}).get('B04')
    mix7['d'].append(dd)
    for h in range(24):
        for key, (f,) in MIXK.items():
            mix7['h'][key].append(round(hm(z.get(f), h) or 0, 2))
        g, fo = hm(gas, h) or 0, hm(z.get('fossil'), h) or 0
        mix7['h']['gas'].append(round(g, 2))
        mix7['h']['oth'].append(round(max(0, fo - g) + (hm(z.get('other'), h) or 0), 2))
        lv = hm(z.get('load'), h)
        mix7['h']['load'].append(round(lv, 2) if lv is not None else None)
data['mix7'] = mix7

# nuclear off at 18 h Paris, today and the next 8 days, as announced by the operators (REMIT), GW
nucd8 = []
for k in range(9):
    t = (datetime.fromisoformat(today + 'T17:00:00+00:00') + timedelta(days=k)).strftime('%Y-%m-%dT%H:%MZ')
    per = {}
    for e in nev:
        if e['start'] <= t < e['end']:
            per[e['unit']] = max(per.get(e['unit'], 0), e['unavail'])
    nucd8.append([t[:10], round(sum(per.values()) / 1000, 1)])
data['nucd8'] = nucd8

# M0 forecast for the next months (data/cre_m0.json: forward base x M0 / price ratio of the same month, last 3 years)
try:
    m0j = json.load(open(os.path.join(D, 'cre_m0.json'), encoding='utf-8'))
    cm = m0j.get('currentMonth'); data['m0m'] = dict(m=cm, **{k: (m0j.get('estimate') or {}).get(cm, {}).get(k) for k in ('base', 'wind', 'solar', 'days')}) if cm else None
    data['m0fc'] = [{k: r.get(k) for k in ('month', 'base', 'wind', 'windLo', 'windHi', 'solar', 'solarLo', 'solarHi')} for r in m0j.get('forecast', [])[:3]]
except (OSError, ValueError):
    data['m0fc'] = []

# every guarantee-of-origin delivery year still quoted (Commerg, AIB renewable, weekly mid)
go_all = {}
with open(os.path.join(D, 'go_prices.csv'), encoding='utf-8') as f:
    for r in csv.DictReader(f):
        if r['product'] == 'GO AIB Renewable' and r['bid'] and int(r['year']) >= int(today[:4]):
            go_all.setdefault(r['year'], []).append([r['mail_date'], round((float(r['bid']) + float(r['ask'])) / 2 if r['ask'] else float(r['bid']), 3)])
data['go_all'] = [{'y': y, 'pts': sorted(v)[-26:]} for y, v in sorted(go_all.items()) if len(v) >= 2]

# this week against the same weekdays last year (7 complete days)
GA = GALL
days7 = [d for d in sorted(GA) if d < today][-7:]
ly7 = [(date.fromisoformat(d) - timedelta(days=364)).isoformat() for d in days7]
LH = {}
for y in {d[:4] for d in days7 + ly7}:
    pth = os.path.join(D, 'history/fr_hourly/%s.json' % y)
    if os.path.exists(pth): LH.update(json.load(open(pth))['days'])
def wavg(ds, f):
    v = [GA[d][f] for d in ds if d in GA and GA[d].get(f) is not None]; return round(sum(v) / len(v) / 1000, 2) if len(v) >= 5 else None
def lavg(ds):
    v = [x for x in (hmean(LH.get(d, {}).get('l')) for d in ds) if x is not None]; return round(sum(v) / len(v) / 1000, 2) if len(v) >= 5 else None
data['wk7'] = {'from': days7[0], 'to': days7[-1], 'rows': [['load', 'Consommation', lavg(days7), lavg(ly7)]] + [[f, n, wavg(days7, f), wavg(ly7, f)] for f, n in
               (('nuclear', 'Nucléaire'), ('hydro', 'Hydraulique'), ('wind', 'Éolien'), ('solar', 'Solaire'), ('fossil', 'Gaz, charbon, fioul'))]} if days7 else None
# health of the inputs: what is missing or late, shown discreetly in the screen's footer (and in the job's log)
pn = datetime.now(ZoneInfo('Europe/Paris'))
warn = []
tp = data.get('today_pc') or {}
nh = max([h for h, v in enumerate(tp.get('n') or []) if v is not None], default=-1)
if pn.hour >= 9 and nh < 0:
    warn.append('production RTE du jour absente')
elif nh >= 0 and pn.hour - nh > 6:
    warn.append('production RTE arrêtée à %d h' % nh)
if not any(v is not None for v in (tp.get('lf') or [])):
    warn.append('prévision de consommation absente')
if not (data.get('mix7') or {}).get('d'):
    warn.append('mix des 7 jours absent')
if not (data.get('wx') or {}).get('days') or paris_today not in data['wx']['days']:
    warn.append('prévision météo absente')
ppd = data.get('pp')
if ppd is not None and not ppd.get('ok') and (pn.month >= 11 or pn.month <= 3):
    warn.append('jours PP non lus')
if not (data.get('spot') or {}).get('today'):
    warn.append('prix spot du jour absent')
data['health'] = {'warn': warn}
for w in warn:
    print('::warning::TV data: ' + w)

json.dump(data, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
for r in recs: print(r['page'], r['score'], r['title'], len(r['pts']))
