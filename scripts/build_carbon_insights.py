"""data/carbon_insights.json: the figures of Système › Intensité carbone (beta) that need more history than a page can load.

Two conventions, both from RTE éCO2mix (data/history/rte):
  rte  « Scope 2 · RTE »: RTE's CO₂ rate (direct emissions of combustion; nuclear, wind, solar, hydro count 0).
  lca  « Cycle de vie (GIEC) »: the same quarter-hours of French generation × the life-cycle factors of js/carbon.js
       (IPCC AR5 medians: nuclear 12, wind 11, solar 45, hydro 24, gas 490, coal 820, oil 650, bio 230 g/kWh).

Sections:
  tomorrow  intensity of the next delivery day, hour by hour, from the TSO forecasts (indicative). The hour's intensity
            follows the share of consumption left to gas, hydro and imports once nuclear, solar and wind are served:
            x = (load − nuclear − solar − wind) ÷ load; intensity = a + b·x + c·x², least squares over the 60 days before.
            Inputs: load, solar, wind forecasts (ENTSO-E via Energy-Charts, data/forecast.json), nuclear available
            (data/neg_forecast.json). Price: the published day-ahead (data/history/daily/<D>.json) when it exists.
  replay    the same model replayed on each of the last 30 days, fitted on the 60 days before, with that day's TSO
            forecasts (data/history/forecast) and its measured nuclear output: mean absolute error (g/kWh) and how many
            of the 4 announced greenest hours were among the 6 greenest measured.
  monthly   mean of the days, month by month (13 months and the same months a year earlier).
  link      the last 90 days of hours sorted in four quarters of intensity, with the mean day-ahead price of each.
  countries ENTSO-E generation by fuel (data/history/daily byCode) × the same life-cycle factors, France and five
            neighbours: last complete day and mean of the last 30 days (life cycle only: RTE's rate exists for France only).
Run:  python scripts/build_carbon_insights.py   (no dependency)"""
import datetime as dt
import glob
import json
import os
import re
import statistics as st
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, 'data')
OUT = os.path.join(D, 'carbon_insights.json')
PARIS = ZoneInfo('Europe/Paris')
ZONES = ['FR', 'BE', 'DE_LU', 'ES', 'PT', 'NL']


def load(p, default=None):
    try:
        with open(p) as f: return json.load(f)
    except Exception:
        return default


def factors():
    """Life-cycle factors (g/kWh) by ENTSO-E code, read from js/carbon.js so the page and this file never differ."""
    src = open(os.path.join(ROOT, 'js', 'carbon.js')).read()
    return {k: float(v) for k, v in re.findall(r"\b(B\d\d):\s*\{[^}]*?co2:\s*([\d.]+)", src)}


F = factors()
# RTE éCO2mix fields → ENTSO-E codes of the same factors
RTE_F = {'nuclear': F['B14'], 'windOnshore': F['B19'], 'windOffshore': F['B18'], 'solar': F['B16'], 'hydroRoR': F['B11'], 'hydroLake': F['B12'],
         'hydroPS': F['B10'], 'gas': F['B04'], 'coal': F['B05'], 'oil': F['B06'], 'bio': F['B01'], 'batteryDischarge': F['B25']}
LOW = ['B01', 'B09', 'B11', 'B12', 'B13', 'B14', 'B15', 'B16', 'B18', 'B19']


def hourly(a):
    """24 hourly means of a day's series (96 quarter-hours, 24 or 48 steps); None for a DST day or a gap."""
    if not a or len(a) not in (24, 48, 96) or any(x is None for x in a): return None
    k = len(a) // 24
    return [sum(a[i * k:(i + 1) * k]) / k for i in range(24)]


def rte_days():
    out = {}
    for f in sorted(glob.glob(os.path.join(D, 'history', 'rte', '20*.json')))[-26:]:
        for d, v in (load(f, {}).get('days') or {}).items(): out[d] = v
    return out


def day_series(v):
    """{field: 24 hourly values} + 'lca' (life-cycle intensity) for one RTE day, or None."""
    H = {}
    for k in ['load', 'nuclear', 'solar', 'wind', 'co2'] + list(RTE_F):
        h = hourly(v.get(k))
        if h is not None: H[k] = h
    if not all(k in H for k in ('load', 'nuclear', 'solar', 'wind', 'co2')) or min(H['co2']) <= 0: return None
    lca = []
    for h in range(24):
        num = tot = 0.0
        for k, f in RTE_F.items():
            x = H.get(k, [0] * 24)[h]
            if x > 0: num += x * f; tot += x
        lca.append(num / tot if tot else None)
    if None in lca: return None
    H['lca'] = lca
    return H


def fit(xs, ys):
    """Least squares y = a + b·x + c·x² (normal equations, 3×3, Cramer)."""
    s = [sum(x ** k for x in xs) for k in range(5)]
    t = [sum(y * x ** k for x, y in zip(xs, ys)) for k in range(3)]
    A = [[s[0], s[1], s[2]], [s[1], s[2], s[3]], [s[2], s[3], s[4]]]
    det = lambda M: (M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]))
    d0 = det(A)
    if abs(d0) < 1e-12: return None
    out = []
    for j in range(3):
        M = [row[:] for row in A]
        for i in range(3): M[i][j] = t[i]
        out.append(det(M) / d0)
    return out


pred = lambda c, x: c[0] + c[1] * x + c[2] * x * x
r1 = lambda v, n=1: None if v is None else round(v, n)


def main():
    now = dt.datetime.now(PARIS)
    today = now.date().isoformat()
    R = rte_days()
    S = {d: s for d, s in ((d, day_series(v)) for d, v in sorted(R.items())) if s}
    full = [d for d in sorted(S) if d < today]
    if len(full) < 90: raise SystemExit('not enough RTE days')
    rows = {d: [((S[d]['load'][h] - S[d]['nuclear'][h] - S[d]['solar'][h] - S[d]['wind'][h]) / S[d]['load'][h]) for h in range(24)] for d in full}
    out = {'updated': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'factors': 'js/carbon.js (IPCC AR5 life-cycle medians)',
           'sources': 'RTE éCO2mix (data/history/rte), TSO forecasts ENTSO-E via Energy-Charts (data/forecast.json, data/history/forecast), nuclear available (data/neg_forecast.json), day-ahead ENTSO-E (data/history/daily)',
           'conv': {}}

    # ── replay inputs: TSO forecasts of past days (Paris hours) ──
    FC = {}
    for f in sorted(glob.glob(os.path.join(D, 'history', 'forecast', '20*.json'))):
        for d, z in (load(f, {}).get('days') or {}).items():
            fr = (z or {}).get('FR') or {}
            try:
                L, Sx, W = fr['load']['fc'], fr['solar']['fc'], fr['wind']['fc']
                if len(L) == len(Sx) == len(W) == 24 and None not in L + Sx + W: FC[d] = (L, Sx, W)
            except Exception:
                pass

    # ── tomorrow: the next delivery day with TSO forecasts and the nuclear available ──
    fcj = load(os.path.join(D, 'forecast.json'), {}) or {}
    ng = (load(os.path.join(D, 'neg_forecast.json'), {}) or {}).get('days') or {}
    fdays = ((fcj.get('zones') or {}).get('FR') or {}).get('days') or {}
    target = None
    for d in sorted(fdays, reverse=True):
        if d < today: continue
        x = fdays[d]; L, Sx, W = (hourly(x.get(k)) for k in ('load', 'solar', 'wind'))
        N = (ng.get(d) or {}).get('nuclear_available')
        if L and Sx and W and N: target = (d, L, Sx, W, float(N)); break
    price = None
    if target:
        dj = load(os.path.join(D, 'history', 'daily', target[0] + '.json'), {}) or {}
        z = (dj.get('zones') or {}).get('FR') or {}
        ph = hourly(z.get('hourly'))
        if ph and z.get('avg') is not None: price = {'hourly': [round(v, 2) for v in ph], 'avg': z['avg']}

    # ── prices of past days, hourly ──
    P = {}
    for d in full[-95:]:
        z = ((load(os.path.join(D, 'history', 'daily', d + '.json'), {}) or {}).get('zones') or {}).get('FR') or {}
        ph = hourly(z.get('hourly'))
        if ph: P[d] = ph

    last = full[-1]
    for conv in ('rte', 'lca'):
        key = 'co2' if conv == 'rte' else 'lca'
        C = {}
        win = lambda end: [d for d in full if d < end][-60:]
        # replay
        errs, hits, days_r = [], [], []
        for d in [d for d in full if d in FC][-30:]:
            w = win(d)
            if len(w) < 50: continue
            c = fit([x for e in w for x in rows[e]], [y for e in w for y in S[e][key]])
            if not c: continue
            L, Sx, W = FC[d]; N = st.mean(S[d]['nuclear'])
            p = [pred(c, (L[h] - N - Sx[h] - W[h]) / L[h]) for h in range(24)]
            a = S[d][key]
            errs += [abs(x - y) for x, y in zip(p, a)]
            gp = set(sorted(range(24), key=lambda h: p[h])[:4]); ga = set(sorted(range(24), key=lambda h: a[h])[:6])
            hits.append(len(gp & ga) / 4); days_r.append(d)
        C['replay'] = {'mae': r1(st.mean(errs)), 'hit': r1(st.mean(hits) * 100, 0), 'days': len(days_r), 'from': days_r[0] if days_r else None, 'to': days_r[-1] if days_r else None,
                       'mean_actual': r1(st.mean(st.mean(S[d][key]) for d in days_r)) if days_r else None} if days_r else None
        # tomorrow
        if target:
            d, L, Sx, W, N = target
            w = win(d if d <= last else '9999')
            c = fit([x for e in w for x in rows[e]], [y for e in w for y in S[e][key]])
            ints = [max(0.0, pred(c, (L[h] - N - Sx[h] - W[h]) / L[h])) for h in range(24)]
            green = sorted(sorted(range(24), key=lambda h: ints[h])[:4])
            C['tomorrow'] = {'day': d, 'int': [r1(v) for v in ints], 'mean': r1(st.mean(ints)), 'green': green, 'fit': [w[0], w[-1]], 'coef': [round(v, 3) for v in c]}
        C['ref'] = {'day': last, 'mean': r1(st.mean(S[last][key])), 'hourly': [r1(v) for v in S[last][key]]}
        # monthly
        mon = {}
        for d in full: mon.setdefault(d[:7], []).append(st.mean(S[d][key]))
        C['monthly'] = {m: {'mean': r1(st.mean(v)), 'days': len(v)} for m, v in sorted(mon.items())}
        # link with the price, 90 days
        pts = [(S[d][key][h], P[d][h]) for d in full[-90:] if d in P for h in range(24)]
        if len(pts) > 400:
            iv = sorted(x for x, _ in pts); n = len(iv)
            q = [iv[int(n * k / 4)] for k in (1, 2, 3)]
            groups = [[], [], [], []]
            for x, p in pts: groups[0 if x <= q[0] else 1 if x <= q[1] else 2 if x <= q[2] else 3].append((x, p))
            mx, mp = st.mean(x for x, _ in pts), st.mean(p for _, p in pts)
            cov = sum((x - mx) * (p - mp) for x, p in pts); vx = sum((x - mx) ** 2 for x, _ in pts); vp = sum((p - mp) ** 2 for _, p in pts)
            dd = [d for d in full[-90:] if d in P]
            C['link'] = {'from': dd[0], 'to': dd[-1], 'n': len(pts), 'corr': round(cov / (vx * vp) ** 0.5, 2), 'p_all': round(mp, 2),
                         'quarters': [{'lo': r1(min(x for x, _ in g)), 'hi': r1(max(x for x, _ in g)), 'i': r1(st.mean(x for x, _ in g)), 'p': round(st.mean(p for _, p in g), 2), 'n': len(g)} for g in groups]}
        out['conv'][conv] = C
    if target: out['tomorrow'] = {'day': target[0], 'nuclear_available': target[4], 'price': price}

    # ── countries, life cycle (ENTSO-E generation by fuel) ──
    per = {}
    for f in sorted(glob.glob(os.path.join(D, 'history', 'daily', '20*.json')))[-45:]:
        d = os.path.basename(f)[:10]
        if d >= today: continue
        J = (load(f, {}) or {}).get('zones') or {}
        for zc in ZONES:
            bc = ((J.get(zc) or {}).get('genmix') or {}).get('byCode')
            if not bc: continue
            num = tot = low = 0.0
            for k, x in bc.items():
                if x and x > 0 and k in F: num += x * F[k]; tot += x; low += x if k in LOW else 0
            if tot: per.setdefault(zc, {})[d] = (num / tot, low / tot * 100, (J.get(zc) or {}).get('avg'))
    if per.get('FR'):
        dlast = max(per['FR']); d0 = (dt.date.fromisoformat(dlast) - dt.timedelta(days=29)).isoformat()
        d30 = [d for d in sorted(per['FR']) if d >= d0]
        rows_c = []
        for zc in ZONES:
            p = per.get(zc) or {}
            if dlast not in p: continue
            v30 = [p[d][0] for d in d30 if d in p]
            rows_c.append({'z': zc, 'day': r1(p[dlast][0], 0), 'm30': r1(st.mean(v30), 0), 'n30': len(v30), 'low': r1(p[dlast][1], 0), 'price': p[dlast][2]})
        out['countries'] = {'day': dlast, 'from': d0, 'to': dlast, 'rows': rows_c,
                            'fr_rte_day': r1(st.mean(S[dlast]['co2']), 0) if dlast in S else None}
    with open(OUT, 'w') as f: json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    t = out['conv']['rte'].get('tomorrow') or {}
    print('tomorrow', t.get('day'), t.get('mean'), t.get('green'), 'replay', out['conv']['rte'].get('replay'), 'link', (out['conv']['rte'].get('link') or {}).get('corr'))


if __name__ == '__main__':
    main()
