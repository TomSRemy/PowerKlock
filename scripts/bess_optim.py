#!/usr/bin/env python3
"""Day-ahead arbitrage value of a grid battery in France, per delivery day.

Reads the French day-ahead prices already in the repository (data/history/daily/<D>.json, 96 quarter-hours,
Paris delivery day) and writes data/history/bess_da.json: what 1 MW of battery (1 h, 2 h and 4 h) earns on the
day-ahead market alone, month by month since 2022 and day by day for the last 120 days.

Method (one delivery day at a time, so nothing is known about the days after it):
  * "perfect": linear programme (HiGHS). The battery sees the day's 96 prices and picks the best charge / discharge
    schedule under its limits. Day-ahead prices are published before the day starts, so this is the upper bound of what
    a well-built set of day-ahead bids can reach on the day, not a forecast.
  * "naive": no price knowledge of the day. It charges in the h cheapest and discharges in the h dearest hours of the
    average profile of the previous 30 days (h = the duration in hours), then is paid at the real prices.
    This is a floor that any trading desk beats.
The truth for a real battery sits between the two (bid curves, forecast errors, exclusive blocks, intraday re-trading).

Modelling choices that differ from a monthly "perfect foresight" run (and why):
  * horizon = the delivery day: a monthly horizon lets the battery shift energy to a day whose prices are not yet
    known when the day-ahead bids for the first day must be placed, which inflates the result;
  * losses on both legs (eta = sqrt(round-trip efficiency)), the grid fee on the energy drawn from the grid
    (charge / eta is NOT used: the variable is the grid-side power, the battery stores eta x that);
  * wear cost per MWh discharged is inside the objective (the schedule changes with it), reported separately: the
    "gross" figures use wear = 0, the "net" ones the wear cost below;
  * a cap on full cycles per day (warranty) and a start = end state of charge, so every day stands alone.
Not modelled: ancillary services, intraday, imbalance, degradation of capacity, ramp limits, market impact.

    python scripts/bess_optim.py            # incremental: the last 10 days, the rest is kept
    python scripts/bess_optim.py --full     # everything again from 2022-01-01
"""
import argparse
import bisect
import glob
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import coo_matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DAILY = os.path.join(ROOT, 'data', 'history', 'daily')
OUT = os.path.join(ROOT, 'data', 'history', 'bess_da.json')

START = '2022-01-01'
DURATIONS = (1, 2, 4)          # hours of energy per MW of power
PARAMS = {
    'rte': 0.85,               # round-trip efficiency (AC to AC), the convention of the Battery spreads section
    'soc_min': 0.0, 'soc_max': 1.0,   # usable window of the rated energy (rated energy = usable energy)
    'soc_start': 0.5,          # start = end of every day
    'max_cycles_day': 2.0,     # full equivalent cycles per day
    'grid_withdrawal': 7.0,    # EUR/MWh paid on energy drawn from the grid (TURPE, HTB, off-peak mix) - assumption
    'grid_injection': 0.0,     # EUR/MWh on injection (nil at HTB) - assumption
    'wear': 15.0,              # EUR per MWh discharged: battery price / lifetime throughput - assumption
    'trailing_days': 30,       # window of the naive schedule
    # the revenue stack only (build_stack), from 11 Dec. 2026:
    'cycles_year': 550,        # full cycles a year, the warranty-like budget (≈ 1.5 a day: Clean Horizon's index uses
                               # 1.5 a day, integrators' warranties commonly 1 to 2 a day); max_cycles_day stays the daily cap
    'aux_kw_mwh': 3.0,         # auxiliaries (cooling, control) drawn all the time, kW per MWh installed: 2 to 4 kW/MWh for
                               # liquid-cooled containers (PNNL test reports measure them apart); paid at the day-ahead price
    'fee': 0.10,               # optimiser's share of the gross market revenue: 5 to 15 % commonly quoted (contracts not
                               # public); the page lets the reader change auxiliaries and fee
}
DT = 0.25                      # hours per step (96 quarter-hours)


def day_prices(path, zone='FR'):
    """96 quarter-hour prices of one file (France unless told), or None if the day is incomplete."""
    try:
        z = json.load(open(path))['zones'].get(zone)
    except (OSError, ValueError, KeyError):
        return None
    if not z or not z.get('hourly') or len(z['hourly']) != 96 or any(v is None for v in z['hourly']):
        return None
    return np.array(z['hourly'], dtype=float)


def optimise_day(p, hours, wear, prm=PARAMS, detail=False):
    """Best schedule of 1 MW / `hours` MWh on prices p (EUR/MWh, T steps). Returns (revenue EUR, MWh discharged),
    and with detail=True also the schedule: MW drawn from the grid, MW sent to it, state of charge (MWh) per step."""
    T = len(p)
    eta = prm['rte'] ** 0.5
    e = float(hours)
    s0 = prm['soc_start'] * e
    gw, gi = prm['grid_withdrawal'], prm['grid_injection']
    # x = [c_0..c_T-1 (MW from grid), d_0..d_T-1 (MW to grid), s_1..s_T (MWh)]
    cost = np.concatenate([(p + gw) * DT, -(p - gi - wear) * DT, np.zeros(T)])
    rows, cols, vals = [], [], []
    for t in range(T):
        rows += [t, t, t]
        cols += [t, T + t, 2 * T + t]
        vals += [-eta * DT, DT / eta, 1.0]
        if t:
            rows.append(t)
            cols.append(2 * T + t - 1)
            vals.append(-1.0)
    A_eq = coo_matrix((vals, (rows, cols)), shape=(T, 3 * T)).tocsr()
    b_eq = np.zeros(T)
    b_eq[0] = s0
    bounds = [(0, 1.0)] * (2 * T) + [(prm['soc_min'] * e, prm['soc_max'] * e)] * (T - 1) + [(s0, s0)]
    # discharged energy per day <= cycles x energy
    A_ub = coo_matrix(([DT] * T, ([0] * T, list(range(T, 2 * T)))), shape=(1, 3 * T)).tocsr()
    r = linprog(cost, A_ub=A_ub, b_ub=[prm['max_cycles_day'] * e], A_eq=A_eq, b_eq=b_eq, bounds=bounds, method='highs')
    if not r.success:
        return None
    c, d = r.x[:T], r.x[T:2 * T]
    rev = float(np.sum((p - gi) * d * DT) - np.sum((p + gw) * c * DT))
    if detail:
        return rev, float(np.sum(d) * DT), c, d, r.x[2 * T:]
    return rev, float(np.sum(d) * DT)


def cooptimise_day(p, fcr, hours, wear, prm=PARAMS, res_h=0.25, cap=1.0, afrr=None, res_a=1.0, detail=False):
    """Day-ahead, FCR and (optionally) aFRR capacity in one schedule of 1 MW / `hours` MWh.
    p: 96 quarter-hour prices (EUR/MWh); fcr: the 6 FCR block prices (EUR per MW per 4-hour block), or None;
    afrr: {'up': 6 block prices, 'down': 6 block prices} in EUR per MW per hour (4-hour blocks), or None.
    In each block the battery holds f MW for FCR (symmetric), u MW of upward and w MW of downward aFRR, and trades
    the rest: discharge + f + u <= 1 and charge + f + w <= 1 at every quarter-hour. The state of charge keeps res_h
    hours of f both ways (15 minutes of full FCR activation) and res_a hours of u below / of w above (1 hour of aFRR
    by default, a cautious reading of the prequalification of storage). Activation energy is left out (FCR about
    energy-neutral; aFRR activation is paid on its own market, not modelled). cap: the most MW FCR may take
    (1 = price taker). Wear is paid per MWh discharged.
    Returns (day-ahead revenue EUR, FCR revenue EUR, MWh discharged, mean MW in FCR, aFRR revenue EUR,
    mean MW in aFRR up, mean MW in aFRR down) or None; with detail=True one more item, the schedule (c, d, f, u, w)."""
    T = len(p)
    B = 6
    per = T // B
    fcr = np.zeros(B) if fcr is None else np.asarray(fcr, dtype=float)
    au = np.zeros(B) if not afrr else np.asarray(afrr.get('up') or [0] * B, dtype=float) * 24 / B   # EUR/MW/h → per block
    ad = np.zeros(B) if not afrr else np.asarray(afrr.get('down') or [0] * B, dtype=float) * 24 / B
    eta = prm['rte'] ** 0.5
    e = float(hours)
    s0 = prm['soc_start'] * e
    gw, gi = prm['grid_withdrawal'], prm['grid_injection']
    F, U, Wd = 3 * T, 3 * T + B, 3 * T + 2 * B
    n = 3 * T + 3 * B
    # x = [c (T), d (T), s (T), f (B), u (B), w (B)]
    cost = np.concatenate([(p + gw) * DT, -(p - gi - wear) * DT, np.zeros(T), -fcr, -au, -ad])
    rows, cols, vals = [], [], []
    for t in range(T):
        rows += [t, t, t]
        cols += [t, T + t, 2 * T + t]
        vals += [-eta * DT, DT / eta, 1.0]
        if t:
            rows.append(t)
            cols.append(2 * T + t - 1)
            vals.append(-1.0)
    A_eq = coo_matrix((vals, (rows, cols)), shape=(T, n)).tocsr()
    b_eq = np.zeros(T)
    b_eq[0] = s0
    ur, uc, uv, ub = [], [], [], []
    k = 0

    def row(pairs, rhs):
        nonlocal k
        for var, coef in pairs:
            ur.append(k)
            uc.append(var)
            uv.append(coef)
        ub.append(rhs)
        k += 1
    for t in range(T):
        bk = t // per
        row([(T + t, 1.0), (F + bk, 1.0), (U + bk, 1.0)], 1.0)                       # discharge + FCR + aFRR up <= 1
        row([(t, 1.0), (F + bk, 1.0), (Wd + bk, 1.0)], 1.0)                          # charge + FCR + aFRR down <= 1
        # energy kept to go up (what leaves the cells is the grid-side energy / eta) and room kept to go down (eta x it)
        row([(2 * T + t, -1.0), (F + bk, res_h / eta), (U + bk, res_a / eta)], -prm['soc_min'] * e)
        row([(2 * T + t, 1.0), (F + bk, res_h * eta), (Wd + bk, res_a * eta)], prm['soc_max'] * e)
    row([(T + t, DT) for t in range(T)], prm['max_cycles_day'] * e)                   # cycles
    A_ub = coo_matrix((uv, (ur, uc)), shape=(k, n)).tocsr()
    zero = (0, 0)
    bounds = ([(0, 1.0)] * (2 * T) + [(prm['soc_min'] * e, prm['soc_max'] * e)] * (T - 1) + [(s0, s0)]
              + [(0, cap) if fcr.any() else zero] * B + [(0, 1.0) if au.any() else zero] * B + [(0, 1.0) if ad.any() else zero] * B)
    r = linprog(cost, A_ub=A_ub, b_ub=ub, A_eq=A_eq, b_eq=b_eq, bounds=bounds, method='highs')
    if not r.success:
        return None
    c, d = r.x[:T], r.x[T:2 * T]
    f, u, w = r.x[F:F + B], r.x[U:U + B], r.x[Wd:Wd + B]
    da = float(np.sum((p - gi) * d * DT) - np.sum((p + gw) * c * DT))
    out = (da, float(np.dot(fcr, f)), float(np.sum(d) * DT), float(np.mean(f)), float(np.dot(au, u) + np.dot(ad, w)), float(np.mean(u)), float(np.mean(w)))
    return out + ((c, d, f, u, w),) if detail else out

def naive_day(p, trailing, hours, prm=PARAMS):
    """Fixed schedule from the average profile of the previous days; paid at the real prices of the day."""
    T = len(p)
    eta = prm['rte'] ** 0.5
    e = float(hours)
    prof = trailing.reshape(24, 4).mean(axis=1)            # EUR/MWh per hour of the day
    k = int(round(hours))
    cheap, dear = set(np.argsort(prof)[:k].tolist()), set(np.argsort(prof)[-k:].tolist())
    soc = prm['soc_min'] * e          # starts empty and leftover energy is worth nothing: no free energy from the start state
    rev = disch = 0.0
    for t in range(T):
        h = t // 4
        if h in cheap:
            c = min(1.0, (prm['soc_max'] * e - soc) / (eta * DT))      # MW from the grid
            c = max(c, 0.0)
            soc += eta * c * DT
            rev -= (p[t] + prm['grid_withdrawal']) * c * DT
        elif h in dear:
            d = min(1.0, (soc - prm['soc_min'] * e) * eta / DT)         # MW to the grid
            d = max(d, 0.0)
            soc -= d * DT / eta
            rev += (p[t] - prm['grid_injection']) * d * DT
            disch += d * DT
    return rev, disch


# ── without perfect foresight: the schedule is chosen on a forecast of the day, then paid at the real prices ──
# Forecast = the average of the 7 previous delivery days, quarter-hour by quarter-hour (all known when the bids for the
# day are placed), for the day-ahead prices and for the reserve block prices alike. Chosen on 2024-2025 among plain
# forecasts (previous day, same day a week before, both averaged, 7 and 30 days averaged), checked on 2026: the
# 7-day average keeps 68 % then 78 % of the perfect day-ahead value in France, the previous day 55 % then 71 %. A desk
# with a real forecast does better: a plain, reproducible estimate between the naive profile (floor) and the perfect
# schedule (ceiling).
FC_DAYS = 7


def forecast(by_day, d, n=FC_DAYS, need=5):
    """mean of the values of the n days before d in {day: array or list}, or None with fewer than `need` of them"""
    D = date.fromisoformat(d)
    xs = [by_day.get((D - timedelta(days=k)).isoformat()) for k in range(1, n + 1)]
    xs = [np.asarray(x, dtype=float) for x in xs if x is not None and len(x)]
    if len(xs) < need or len({len(x) for x in xs}) != 1:
        return None
    return np.mean(xs, axis=0)
def at_prices(p, c, d, prm=PARAMS):
    """day-ahead revenue (EUR) of a fixed schedule, MW drawn c and sent d per step, at prices p, grid fees included"""
    return float(np.sum((p - prm['grid_injection']) * d * DT) - np.sum((p + prm['grid_withdrawal']) * c * DT))


def realistic_da(p, p_fc, hours, wear, prm=PARAMS):
    """day-ahead alone: scheduled on p_fc, paid on p, net of wear (EUR), or None"""
    r = optimise_day(p_fc, hours, wear, prm, detail=True)
    if r is None:
        return None
    c, d = r[2], r[3]
    return at_prices(p, c, d, prm) - wear * float(np.sum(d) * DT)


def realistic_co(p, p_fc, fcr, fcr_fc, hours, wear, prm=PARAMS, afrr=None, afrr_fc=None, res_h=0.25):
    """day-ahead + FCR (+ aFRR capacity) scheduled on the forecasts, paid at the real prices: (total net of wear,
    day-ahead net of wear, FCR, aFRR), EUR, or None. Reserves are pay-as-cleared: the MW held earn the real price."""
    r = cooptimise_day(p_fc, fcr_fc, hours, wear, prm, res_h=res_h, afrr=afrr_fc, detail=True)
    if r is None:
        return None
    c, d, f, u, w = r[-1]
    B = len(f)
    fr = np.zeros(B) if fcr is None else np.asarray(fcr, dtype=float)
    au = np.zeros(B) if not afrr else np.asarray(afrr.get('up') or [0] * B, dtype=float) * 24 / B
    ad = np.zeros(B) if not afrr else np.asarray(afrr.get('down') or [0] * B, dtype=float) * 24 / B
    da = at_prices(p, c, d, prm) - wear * float(np.sum(d) * DT)
    fv, av = float(np.dot(fr, f)), float(np.dot(au, u) + np.dot(ad, w))
    return da + fv + av, da, fv, av


def run(days, prices, prm=PARAMS):
    """Daily results for the given days. Each: {d, <h>h: {pf, pf_w, pf_e, nv, nv_e}} in EUR per MW of power."""
    out = []
    for d in days:
        p = prices[d]
        row = {'d': d}
        trail = [prices[x] for x in sorted(prices) if x < d][-prm['trailing_days']:]
        for h in DURATIONS:
            g = optimise_day(p, h, 0.0, prm)
            w = optimise_day(p, h, prm['wear'], prm)
            if g is None or w is None:
                row = None
                break
            res = {'pf': round(g[0], 2), 'pf_e': round(g[1], 3),                      # gross, MWh discharged
                   'pw': round(w[0] - prm['wear'] * w[1], 2), 'pw_e': round(w[1], 3)}  # net of wear, MWh discharged
            if len(trail) >= 10:
                nv = naive_day(p, np.mean(trail, axis=0), h, prm)
                res['nv'] = round(nv[0], 2)
                res['nv_e'] = round(nv[1], 3)
            row[f'{h}h'] = res
        if row:
            out.append(row)
    return out


def example(d, p, prm=PARAMS):
    """The last delivery day, quarter-hour by quarter-hour: price and the net-of-wear schedule of each duration
    (for the page's typical-day chart)."""
    out = {'d': d, 'price': [round(float(v), 2) for v in p]}
    for h in DURATIONS:
        r = optimise_day(p, h, prm['wear'], prm, detail=True)
        if r is None:
            continue
        rev, mwh, c, dch, soc = r
        out[f'{h}h'] = {'rev': round(rev, 2), 'wear': round(prm['wear'] * mwh, 2),   # EUR per MW: market revenue, wear cost
                        'charge': [round(float(v), 3) for v in c], 'discharge': [round(float(v), 3) for v in dch],
                        'soc': [round(float(v) / h, 3) for v in soc]}
    return out


def aggregate(rows):
    """Monthly means per MW of power (EUR per MW and per month, cycles per day)."""
    by = {}
    for r in rows:
        by.setdefault(r['d'][:7], []).append(r)
    months = []
    for m in sorted(by):
        rs = by[m]
        item = {'m': m, 'days': len(rs)}
        for h in DURATIONS:
            k = f'{h}h'
            ent = {}
            for f in ('pf', 'pw', 'nv'):
                v = [r[k][f] for r in rs if f in r[k]]
                if v:
                    ent[f] = round(sum(v) / len(v), 2)                          # EUR per MW per day
            for f in ('pf_e', 'pw_e', 'nv_e'):
                v = [r[k][f] for r in rs if f in r[k]]
                if v:
                    ent[f.replace('_e', '_cyc')] = round(sum(v) / len(v) / h, 3)  # cycles per day
            item[k] = ent
        months.append(item)
    return months


# ── PowerKlock BESS index, France, 1 MW / 2 h (data/history/bess_index.json) ──
# Two figures, both in k€ per MW of power per year:
#  · forward: the day-ahead value of the battery over the Cal strip of the PPA benchmark (2027-2029), as of each day:
#    trailing 12 months of the perfect schedule net of wear × mean Cal of the strip ÷ mean published daily average
#    of those 12 months. Rebuilt for past days from that day's forwards (fr_market_calchain.json).
#  · realised: per delivery day, what the whole MW earned in each market (day-ahead net of wear; FCR, the sum of the
#    6 French block prices; aFRR, up + down capacity price × 24 h when published), and the best of them: a battery
#    small enough not to move the price, choosing each day the market that pays most. Not a stack: one MW sold once.
INDEX_OUT = os.path.join(ROOT, 'data', 'history', 'bess_index.json')
STRIP = (2027, 2028, 2029)


def build_index(rows, prices=None, k='2h'):
    def load(p):
        try:
            return json.load(open(os.path.join(ROOT, 'data', 'history', p)))
        except (OSError, ValueError):
            return {}
    res, chain = load('reserves_fr.json'), load('fr_market_calchain.json').get('FR', {}).get('years', {})
    avg = {}
    for r in rows:
        try:
            v = json.load(open(os.path.join(DAILY, r['d'] + '.json')))['zones']['FR'].get('avg')
            if v is not None:
                avg[r['d']] = float(v)
        except (OSError, ValueError, KeyError):
            pass
    # Cal price of each strip year on each trading day (carried forward over days without a quote)
    cal = {}
    for y in STRIP:
        c = chain.get(str(y)) or {}
        cal[y] = dict(zip(c.get('dates', []), c.get('values', [])))
    ds = sorted(rows, key=lambda r: r['d'])
    dlist = [r['d'] for r in ds]
    pw = [r[k]['pw'] for r in ds]
    fwd, last = {}, {y: None for y in STRIP}
    trade_days = sorted(set().union(*[set(cal[y]) for y in STRIP])) if all(cal[y] for y in STRIP) else []
    for t in trade_days:
        for y in STRIP:
            if t in cal[y] and cal[y][t] is not None:
                last[y] = float(cal[y][t])
        if any(v is None for v in last.values()):
            continue
        j = bisect.bisect_left(dlist, t)            # delivery days strictly before the trading day
        if j < 300:
            continue
        win = range(max(0, j - 365), j)
        ltm = sum(pw[i] for i in win) / len(win) * 365 / 1000
        av = [avg[dlist[i]] for i in win if dlist[i] in avg]
        if len(av) < 300:
            continue
        base = sum(av) / len(av)
        strip = sum(last.values()) / len(STRIP)
        fwd[t] = {'v': round(ltm * strip / base, 1), 'ltm': round(ltm, 1), 'base': round(base, 2), 'strip': round(strip, 2),
                  'y': {str(y): round(ltm * last[y] / base, 1) for y in STRIP}}
    fcr, af = res.get('fcr', {}), res.get('afrr', {})
    real = {}
    for r in ds:
        d = r['d']
        e = {'da': round(r[k]['pw'], 1)}
        if d in fcr:
            e['fcr'] = round(fcr[d], 1)
        a = af.get(d) or {}
        if a:
            e['afrr'] = round((a.get('up', 0) + a.get('down', 0) + a.get('sym', 0)) * 24, 1)
        if len(e) > 1:                               # the best market needs at least one reserve price that day
            m = max(e, key=e.get)
            e['best'], e['mkt'] = e[m], m
        blocks = (res.get('fcr_blocks') or {}).get(d)
        pfc = forecast(prices, d) if prices is not None and d in prices else None
        if pfc is not None:
            # without perfect foresight (realistic_*): scheduled on the 7-day average, paid at the day's own prices
            h = int(k[:-1])
            rd = realistic_da(prices[d], pfc, h, PARAMS['wear'])
            if rd is not None:
                e['rl_da'] = round(rd, 1)
            bp = forecast({x: v for x, v in (res.get('fcr_blocks') or {}).items() if v and len(v) == 6}, d)
            if blocks and len(blocks) == 6 and bp is not None:
                rc = realistic_co(prices[d], pfc, blocks, bp, h, PARAMS['wear'])
                if rc is not None:
                    e['co_rl'], e['co_rl_da'], e['co_rl_fcr'] = round(rc[0], 1), round(rc[1], 1), round(rc[2], 1)
        if prices is not None and d in prices and blocks and len(blocks) == 6:
            h = int(k[:-1])
            co = cooptimise_day(prices[d], blocks, h, PARAMS['wear'])
            if co:
                da_, fc_, mwh, fm = co[:4]
                e['co'] = round(da_ + fc_ - PARAMS['wear'] * mwh, 1)        # net of wear
                e['co_da'] = round(da_ - PARAMS['wear'] * mwh, 1)
                e['co_fcr'] = round(fc_, 1)
                e['co_f'] = round(fm, 3)
        real[d] = e
    months = {}
    for d, e in real.items():
        mo = months.setdefault(d[:7], {'n': 0, 'nb': 0, 'da': 0, 'fcr': [], 'afrr': [], 'best': 0, 'share': {}, 'co': [], 'co_da': [], 'co_fcr': [], 'co_f': [],
                                       'rl': [], 'corl': []})
        if 'rl_da' in e:
            mo['rl'].append((e['rl_da'], e['da']))
        if 'co_rl' in e and 'co' in e:
            mo['corl'].append((e['co_rl'], e['co']))
        if 'co' in e:
            for x in ('co', 'co_da', 'co_fcr', 'co_f'):
                mo[x].append(e[x])
        mo['n'] += 1
        mo['da'] += e['da']
        if 'fcr' in e:
            mo['fcr'].append(e['fcr'])
        if 'afrr' in e:
            mo['afrr'].append(e['afrr'])
        if 'best' in e:
            mo['nb'] += 1
            mo['best'] += e['best']
            mo['share'][e['mkt']] = mo['share'].get(e['mkt'], 0) + 1
    def ann(v):
        return round(v * 365 / 1000, 1)
    mrows = []
    for m in sorted(months):
        mo = months[m]
        mrows.append({'m': m, 'days': mo['n'], 'da': ann(mo['da'] / mo['n']),
                      'fcr': ann(sum(mo['fcr']) / len(mo['fcr'])) if len(mo['fcr']) >= 5 else None,
                      'afrr': ann(sum(mo['afrr']) / len(mo['afrr'])) if len(mo['afrr']) >= 5 else None,
                      'best': ann(mo['best'] / mo['nb']) if mo['nb'] >= 5 else None,
                      'share': {x: round(c / mo['nb'] * 100) for x, c in mo['share'].items()} if mo['nb'] else {},
                      **({'co': ann(sum(mo['co']) / len(mo['co'])), 'co_da': ann(sum(mo['co_da']) / len(mo['co_da'])),
                          'co_fcr': ann(sum(mo['co_fcr']) / len(mo['co_fcr'])), 'co_f': round(sum(mo['co_f']) / len(mo['co_f']), 2)}
                         if len(mo['co']) >= 5 else {}),
                      # without perfect foresight, and what it keeps of the perfect value (same days)
                      **({'rl_da': ann(sum(x for x, _ in mo['rl']) / len(mo['rl'])),
                          'rl_da_ratio': round(sum(x for x, _ in mo['rl']) / sum(y for _, y in mo['rl']), 3) if sum(y for _, y in mo['rl']) > 0 else None}
                         if len(mo['rl']) >= 5 else {}),
                      **({'co_rl': ann(sum(x for x, _ in mo['corl']) / len(mo['corl'])),
                          'co_rl_ratio': round(sum(x for x, _ in mo['corl']) / sum(y for _, y in mo['corl']), 3) if sum(y for _, y in mo['corl']) > 0 else None}
                         if len(mo['corl']) >= 5 else {})})
    today = datetime.now(timezone.utc).strftime('%Y-%m-%d')
    doc = {'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'battery': '1 MW, ' + k.replace('h', ' h'),
           'strip': '-'.join(map(str, STRIP)),
           'note': 'kEUR per MW per year. forward: day-ahead value over the Cal strip, rebuilt from each day\'s forwards. '
                   'realised: per delivery day, EUR per MW per day in each market and the best one (not a stack). '
                   'rl_da / co_rl: the same without perfect foresight (scheduled on the 7 previous days\' average prices, '
                   'paid at the day\'s own); *_ratio: what they keep of the perfect value, same days.',
           'forward': fwd, 'computed_on': today,
           'realised': {d: real[d] for d in dlist[-400:]}, 'months': mrows}
    with open(INDEX_OUT, 'w') as f:
        json.dump(doc, f, separators=(',', ':'))
    return doc


# ── the same battery across Europe (data/history/bess_europe.json): day-ahead alone over 12 months, and the
#    co-optimised value with the reserves published for each zone (FCR blocks of the common auction; aFRR capacity
#    for Germany), last 30 days and by month. One MW, 2 h, net of wear, price taker. ──
EU_OUT = os.path.join(ROOT, 'data', 'history', 'bess_europe.json')
EU_ZONES = ('FR', 'DE_LU', 'BE', 'NL', 'AT', 'CH', 'CZ', 'DK_W', 'PL', 'ES', 'IT_NORD', 'SE')


def build_europe(days=370, k=2):
    try:
        eu = json.load(open(os.path.join(ROOT, 'data', 'history', 'reserves_fr.json'))).get('eu', {})
    except (OSError, ValueError):
        eu = {}
    files = sorted(glob.glob(os.path.join(DAILY, '*.json')))[-days:]
    W = PARAMS['wear']
    acc = {z: {} for z in EU_ZONES}
    hist = {z: {} for z in EU_ZONES}          # {zone: {day: prices}} for the 7-day forecast
    fcrh = {z: {} for z in EU_ZONES}
    afh = {'up': {}, 'down': {}}
    for f in files:
        d = os.path.basename(f)[:-5]
        try:
            zs = json.load(open(f))['zones']
        except (OSError, ValueError, KeyError):
            continue
        res = eu.get(d) or {}
        for z in EU_ZONES:
            h = (zs.get(z) or {}).get('hourly')
            if not h or len(h) != 96 or any(v is None for v in h):
                continue
            p = np.array(h, dtype=float)
            zp, rh = zone_prm(z), RES_RULES.get(z, RES_RULES['FR'])['fcr_h']
            r = optimise_day(p, k, W, zp)
            if r is None:
                continue
            e = {'da': r[0] - W * r[1]}
            fb = (res.get('fcr') or {}).get(z)
            af = res.get('afrr_de') if z == 'DE_LU' else None
            if fb or af:
                co = cooptimise_day(p, fb, k, W, zp, res_h=rh, afrr=af)
                if co:
                    e.update(co=co[0] + co[1] + co[4] - W * co[2], co_da=co[0] - W * co[2], co_fcr=co[1], co_afrr=co[4], f=co[3])
            # without perfect foresight: the 7 previous days' average prices (and reserve prices) as the forecast
            pp = forecast(hist[z], d)
            if pp is not None:
                rd = realistic_da(p, pp, k, W, zp)
                if rd is not None:
                    e['rl_da'] = rd
                if 'co' in e:
                    fbp = forecast(fcrh[z], d)
                    afp = None
                    if z == 'DE_LU':
                        up, dn = forecast(afh['up'], d), forecast(afh['down'], d)
                        afp = {'up': list(up), 'down': list(dn)} if up is not None and dn is not None else None
                    rc = realistic_co(p, pp, fb, None if fbp is None else list(fbp), k, W, zp, afrr=af, afrr_fc=afp, res_h=rh)
                    if rc is not None:
                        e['co_rl'] = rc[0]
            hist[z][d] = p
            if fb and len(fb) == 6:
                fcrh[z][d] = fb
            if z == 'DE_LU' and af and af.get('up') and af.get('down'):
                afh['up'][d], afh['down'][d] = af['up'], af['down']
            acc[z][d] = e
    ann = lambda v: round(v * 365 / 1000, 1)   # noqa: E731
    out = {}
    for z, by in acc.items():
        if not by:
            continue
        ds = sorted(by)
        last30 = ds[-30:]
        co30 = [by[d] for d in last30 if 'co' in by[d]]
        e = {'da30': ann(np.mean([by[d]['da'] for d in last30])), 'da365': ann(np.mean([by[d]['da'] for d in ds[-365:]])), 'last': ds[-1]}
        if len(co30) >= 20:
            for key in ('co', 'co_da', 'co_fcr', 'co_afrr'):
                e[key + '30'] = ann(np.mean([x[key] for x in co30]))
            e['f30'] = round(float(np.mean([x['f'] for x in co30])), 2)
        rl30 = [by[d] for d in last30 if 'rl_da' in by[d]]
        if len(rl30) >= 20:
            e['rl_da30'] = ann(np.mean([x['rl_da'] for x in rl30]))
            e['rl_da30_ratio'] = round(float(np.sum([x['rl_da'] for x in rl30]) / np.sum([x['da'] for x in rl30])), 3)
        rl365 = [by[d] for d in ds[-365:] if 'rl_da' in by[d]]
        if len(rl365) >= 200:
            e['rl_da365'] = ann(np.mean([x['rl_da'] for x in rl365]))
        corl30 = [by[d] for d in last30 if 'co_rl' in by[d]]
        if len(corl30) >= 20:
            e['co_rl30'] = ann(np.mean([x['co_rl'] for x in corl30]))
            e['co_rl30_ratio'] = round(float(np.sum([x['co_rl'] for x in corl30]) / np.sum([x['co'] for x in corl30])), 3)
        months = {}
        for d in ds:
            months.setdefault(d[:7], []).append(by[d])
        e['months'] = {m: {'da': ann(np.mean([x['da'] for x in v])), **({'co': ann(np.mean([x['co'] for x in v if 'co' in x]))} if sum('co' in x for x in v) >= 10 else {}),
                           **({'rl_da': ann(np.mean([x['rl_da'] for x in v if 'rl_da' in x]))} if sum('rl_da' in x for x in v) >= 10 else {}),
                           **({'co_rl': ann(np.mean([x['co_rl'] for x in v if 'co_rl' in x]))} if sum('co_rl' in x for x in v) >= 10 else {})}
                       for m, v in sorted(months.items()) if len(v) >= 10}
        out[z] = e
    doc = {'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), 'battery': f'1 MW, {k} h',
           'note': 'kEUR per MW per year. da: day-ahead alone, perfect schedule net of wear. co: day-ahead + FCR (+ aFRR capacity '
                   'for DE_LU) in one schedule a day, price taker. rl_da / co_rl: the same without perfect foresight (scheduled on '
                   'the 7 previous days\' average prices, paid at the day\'s own); *_ratio: what they keep of the perfect value, same days. '
                   '30 = last 30 delivery days. Energy kept per MW of FCR: 27.5 min each way in DE_LU (German PQ conditions), 15 min '
                   'elsewhere; grid fees: none in DE_LU (storage exemption, § 118 (6) EnWG), the French assumption elsewhere.',
           'zones': out}
    with open(EU_OUT, 'w') as f:
        json.dump(doc, f, separators=(',', ':'))
    return doc


# ── The revenue stack, optimal ex post (data/history/bess_stack.json, page #tools/bess-stack) ──
# One linear programme per delivery day and per duration, with the day's published prices all known (perfect
# foresight: a ceiling, not a forecast). The battery's MW is shared, period by period, between
#   · FCR, symmetric, one price per 4-hour block (common European auction);
#   · aFRR capacity upward and aFRR capacity downward, one price per product period of the zone's auction (France:
#     the hour, RTE's daily auction; Germany: the 4-hour block), pay-as-cleared for a price taker;
#   · day-ahead arbitrage on the 96 quarter-hours.
# Rules (the same for every zone, written on the page):
#   power    discharge + FCR + aFRR up <= 1 MW and charge + FCR + aFRR down <= 1 MW at every quarter-hour;
#   energy   at every quarter-hour the state of charge keeps, per MW held, the hours of full activation the zone's
#            grid operator asks of a limited energy reservoir (RES_RULES, at the grid connection, losses included):
#            FCR both ways, aFRR in the direction sold. Up and down are kept separately, so a 2 h battery at half
#            charge can hold 1 MW of aFRR up and 1 MW down at once (both rulebooks allow it, see RES_RULES);
#   the rest as the day-ahead optimiser above: round-trip efficiency on both legs, grid fee on the energy drawn, wear
#   per MWh discharged inside the objective, the cap on full cycles per day, start = end state of charge at 50 %.
# aFRR activation energy (act): only where a free source gives both the volumes activated and their price. The
# battery is taken to be called like the zone on average: per quarter-hour, energy = MW held × (energy activated in
# the zone ÷ capacity procured), paid (up) or charged (down) at the quarter-hour's energy price; that energy moves the
# state of charge in the programme, wears the battery and counts in the cycle cap. Without volumes, nothing is counted.
# « simple »: the same rules with the MW shared by a fixed rule all day (SIMPLE), only the day-ahead leg optimised:
# a feasible point of the same programme, so the optimum is never below it; the gap is the value of optimisation.
STACK_OUT = os.path.join(ROOT, 'data', 'history', 'bess_stack.json')
STACK_FROM = '2026-01-01'          # first delivery day of RTE's daily aFRR capacity auction on the Services Portal
FCR_H, AFRR_H = 0.25, 1.0          # hours of full activation kept in energy, per MW of FCR / of aFRR (France)
# Energy a limited energy reservoir keeps per MW of reserve, by zone (hours of full activation, each direction):
#  FR  FCR 15 min: RTE, Règles Services Système fréquence (CRE 2024-44), 4.G.2 and 4.L.3.2.4.1 (alert state, SOGL
#      art. 156(9)-(10)); aFRR 1 h: 4.L.3.2.4.1, energy « durant toute la période pendant laquelle la Réserve
#      Secondaire est programmée », and the capacity product is the hour (4.H.4.2.1); symmetric offers are allowed
#      (4.H.4.2.2.1), so up and down are held at once with energy kept each way.
#  DE  FCR 27.5 min: PQ-Bedingungen (regelleistung.net, 5 July 2024) 3.1.5: 15 min for the alert state + the larger
#      of a previous activation (15 min at 100 mHz = 7.5 min) and a 30-min storage-management lag at 50 mHz
#      (7.5 min) + 5 min to switch to reserve operation; aFRR 60 min of the marketable power: 2.7.1 (« in the case of a
#      combined reservation of positive and negative FRR, operating ranges must be reserved in both directions »),
#      the rest of the 4-hour block covered by storage management (intraday trades, 2.7.2-2.7.3).
RES_RULES = {'FR': {'fcr_h': FCR_H, 'afrr_h': AFRR_H}, 'DE_LU': {'fcr_h': 27.5 / 60, 'afrr_h': 1.0}}
# Grid fees by zone (EUR/MWh). France: PARAMS (TURPE 7 HTB, see Methodology). Germany: storage built before
# 4 Aug. 2029 is exempt from network charges on the energy it draws and feeds back, for 20 years (§ 118 (6) EnWG),
# and Germany has no injection charge.
ZONE_PRM = {'DE_LU': {'grid_withdrawal': 0.0, 'grid_injection': 0.0}}


def zone_prm(z, prm=PARAMS):
    return {**prm, **ZONE_PRM.get(z, {})}
SIMPLE = {'da': 0.5, 'fcr': 0.25, 'afrr': 0.25}
STACK_DETAIL_DAYS = 14
STACK_SENS = (2.0, 4.0)            # the optimum again with 2 h and 4 h of energy kept per MW of aFRR (how much the rule weighs)


def stack_day(p, fcr, afrr, hours, wear, prm=PARAMS, res_h=FCR_H, res_a=AFRR_H, fix=None, act=None, cyc=None):
    """Best share of 1 MW / `hours` MWh on one day. p: 96 quarter-hour prices; fcr: 6 block prices (EUR per MW per
    block) or None; afrr: {'up': [n], 'down': [n]} EUR per MW per hour, n product periods in the day (6 or 24), or
    None; fix: {'da', 'fcr', 'afrr'} shares of the MW held all day (the simple rule) or None for the optimum;
    act: aFRR energy, a list of bid levels, each {'up': [96], 'down': [96]} the share of the held MW called per
    quarter-hour (0..1) and {'pu': [96], 'pd': [96]} the energy price paid / charged (EUR/MWh); the MW held in a
    period is split between the levels and « never called » (a bid at the cap). None: no energy.
    cyc: the full cycles allowed that day (default prm['max_cycles_day']; the yearly budget sets it, see stack_zone).
    Returns {da (market revenue, grid fees paid), wear, fcr, up, down, en, mwh (discharged), f [6], u [n], w [n],
    c, d [96], soc [96]} in EUR per MW, or None."""
    T = len(p)
    B = 6
    per = T // B
    fcr = np.zeros(B) if fcr is None else np.asarray(fcr, dtype=float)
    up = np.asarray((afrr or {}).get('up') or [0.0] * B, dtype=float)
    dn = np.asarray((afrr or {}).get('down') or [0.0] * B, dtype=float)
    n = len(up)
    if len(dn) != n or T % n or len(fcr) != B:
        return None
    pa = T // n                                    # quarter-hours per aFRR product period
    au, ad = up * pa * DT, dn * pa * DT            # EUR per MW per period
    eta = prm['rte'] ** 0.5
    e = float(hours)
    s0 = prm['soc_start'] * e
    gw, gi = prm['grid_withdrawal'], prm['grid_injection']
    z = np.zeros(T)
    arr = lambda v: np.array([0.0 if x is None else float(x) for x in v])   # noqa: E731
    lv = [{'up': z, 'down': z, 'pu': z, 'pd': z}] + [{k: arr(a[k]) for k in ('up', 'down', 'pu', 'pd')} for a in (act or [])]
    L = len(lv)                                    # bid levels, the first one never called
    F, U, W = 3 * T, 3 * T + B, 3 * T + B + n * L
    nv = 3 * T + B + 2 * n * L
    seg = lambda v, k: v[k * pa:(k + 1) * pa]      # noqa: E731
    # activation energy per MW held over a period at a level: paid when going up (net of wear), charged when going
    # down (the price and the grid fee)
    eu = np.array([[np.sum(seg(a['up'], k) * (seg(a['pu'], k) - gi - wear)) * DT for a in lv] for k in range(n)])
    ed = np.array([[np.sum(seg(a['down'], k) * (seg(a['pd'], k) + gw)) * DT for a in lv] for k in range(n)])
    # x = [c (T), d (T), s (T), f (B), u (n x L), w (n x L)]
    cost = np.concatenate([(p + gw) * DT, -(p - gi - wear) * DT, np.zeros(T), -fcr, -(au[:, None] + eu).ravel(), -(ad[:, None] - ed).ravel()])
    rows, cols, vals = [], [], []
    for t in range(T):
        rows += [t, t, t]
        cols += [t, T + t, 2 * T + t]
        vals += [-eta * DT, DT / eta, 1.0]
        for m in range(1, L):
            rows += [t, t]
            cols += [U + (t // pa) * L + m, W + (t // pa) * L + m]
            vals += [lv[m]['up'][t] * DT / eta, -eta * lv[m]['down'][t] * DT]
        if t:
            rows.append(t)
            cols.append(2 * T + t - 1)
            vals.append(-1.0)
    b_eq = np.zeros(T)
    b_eq[0] = s0
    k = T
    if fix:                                        # the simple rule: the aFRR share is held in every period, at any level
        for j in range(n):
            for X in (U, W):
                rows += [k] * L
                cols += [X + j * L + m for m in range(L)]
                vals += [1.0] * L
                k += 1
        b_eq = np.concatenate([b_eq, np.full(2 * n, float(fix['afrr']))])
    A_eq = coo_matrix((vals, (rows, cols)), shape=(k, nv)).tocsr()
    ur, uc, uv, ub = [], [], [], []
    k = 0

    def row(pairs, rhs):
        nonlocal k
        for var, coef in pairs:
            ur.append(k)
            uc.append(var)
            uv.append(coef)
        ub.append(rhs)
        k += 1
    for t in range(T):
        bk, ak = t // per, t // pa
        us, ws = [U + ak * L + m for m in range(L)], [W + ak * L + m for m in range(L)]
        row([(T + t, 1.0), (F + bk, 1.0)] + [(v, 1.0) for v in us], 1.0)                              # discharge + FCR + aFRR up <= 1
        row([(t, 1.0), (F + bk, 1.0)] + [(v, 1.0) for v in ws], 1.0)                                  # charge + FCR + aFRR down <= 1
        # energy kept to go up: res hours of full activation at the grid connection = res / eta out of the cells;
        # room kept to go down: res x eta into the cells (the same losses as the day-ahead legs)
        row([(2 * T + t, -1.0), (F + bk, res_h / eta)] + [(v, res_a / eta) for v in us], -prm['soc_min'] * e)
        row([(2 * T + t, 1.0), (F + bk, res_h * eta)] + [(v, res_a * eta) for v in ws], prm['soc_max'] * e)
    row([(T + t, DT) for t in range(T)] + [(U + j * L + m, float(np.sum(seg(lv[m]['up'], j)) * DT)) for j in range(n) for m in range(1, L)],
        (prm['max_cycles_day'] if cyc is None else max(0.0, float(cyc))) * e)                          # cycles, activation included
    A_ub = coo_matrix((uv, (ur, uc)), shape=(k, nv)).tocsr()
    zero = (0.0, 0.0)
    if fix:
        pw = (0, float(fix['da']))
        bf = [(fix['fcr'], fix['fcr'])] * B
        bu = bw = [(0, float(fix['afrr']))] * (n * L)
    else:
        pw = (0, 1.0)
        bf = [(0, 1.0) if fcr.any() else zero] * B
        bu = [(0, 1.0) if (au.any() or (eu > 0).any()) else zero] * (n * L)
        bw = [(0, 1.0) if (ad.any() or (ed < 0).any()) else zero] * (n * L)
    bounds = [pw] * (2 * T) + [(prm['soc_min'] * e, prm['soc_max'] * e)] * (T - 1) + [(s0, s0)] + bf + bu + bw
    r = linprog(cost, A_ub=A_ub, b_ub=ub, A_eq=A_eq, b_eq=b_eq, bounds=bounds, method='highs')
    if not r.success:
        return None
    x = r.x
    c, d, soc = x[:T], x[T:2 * T], x[2 * T:3 * T]
    f, ul, wl = x[F:F + B], x[U:U + n * L].reshape(n, L), x[W:W + n * L].reshape(n, L)
    u, w = ul.sum(axis=1), wl.sum(axis=1)
    # MWh called per quarter-hour, and the money: paid going up, charged going down
    ue = sum(np.repeat(ul[:, m], pa) * lv[m]['up'] for m in range(L)) * DT
    we = sum(np.repeat(wl[:, m], pa) * lv[m]['down'] for m in range(L)) * DT
    en = sum(float(np.sum(np.repeat(ul[:, m], pa) * lv[m]['up'] * (lv[m]['pu'] - gi)) - np.sum(np.repeat(wl[:, m], pa) * lv[m]['down'] * (lv[m]['pd'] + gw))) for m in range(L)) * DT
    mwh = float(np.sum(d) * DT + np.sum(ue))
    return {'da': float(np.sum((p - gi) * d * DT) - np.sum((p + gw) * c * DT)), 'wear': wear * mwh,
            'fcr': float(np.dot(fcr, f)), 'up': float(np.dot(au, u)), 'down': float(np.dot(ad, w)),
            'en': float(en), 'mwh': mwh, 'f': f, 'u': u, 'w': w, 'c': c, 'd': d, 'soc': soc, 'ue': ue, 'we': we,
            'ul': ul, 'wl': wl}


# ── The realistic stack: decisions with what is known when they are taken, then paid at the real prices ──
# D-1 morning (FCR auction 8:00, aFRR capacity auctions, day-ahead gate 12:00), nothing of day D is known yet:
#   · forecasts = the mean of the 7 previous delivery days, quarter-hour by quarter-hour or period by period (the
#     plain forecast chosen for the day-ahead value above, FC_DAYS): day-ahead prices, FCR block prices, aFRR capacity
#     prices of D-1 … D-7 (all published by then); aFRR activation (share of each bid level called and its price) of
#     D-2 … D-8, since D-1 is not over when the bids are placed. With fewer than FC_NEED days, no forecast: nothing is
#     offered in that market that day (the first days of a series).
#   · the same programme as the ceiling (stack_day) runs on these forecasts and fixes: MW in FCR per block, MW in aFRR
#     up / down per period and how they are split between the energy bid levels (the forecast activation prices less
#     the bid margin ACT_MARGIN), and the day-ahead programme.
# Day D, settlement (settle_day): the MW held are paid the real capacity prices (pay-as-cleared, price taker); the
#   energy bids, set against the real day-ahead price (published D-1 12:45, before the energy gate), are called as the
#   real PICASSO prices say; the day-ahead programme is paid the real prices. The real activation moves the state of
#   charge away from the plan: the battery puts it right with the least energy possible (no price used to choose,
#   corrections as late as possible), bought or sold on intraday at the quarter-hour's day-ahead price ± ID_SPREAD.
#   When the battery could not follow a call (empty or full, no power left), the energy bid is taken back in time
#   (energy bids can be changed until 25 minutes before the quarter-hour; the capacity stays offered at the price cap):
#   that energy is neither delivered nor paid (`fail`, MWh, reported).
FC_NEED = 3
ID_SPREAD = 5.0                   # EUR/MWh: cost of an intraday correction against the day-ahead price (assumption)
# the plan asks every MWh of aFRR energy it expects to be called to earn this much more than its forecast price: a
# call is never where the forecast put it and must be put right on intraday later (two corrections, the forecast's
# error). A bid margin, as desks set one; without it the plan bids too much energy and loses it in corrections
# (Germany, June-July 2026: 2 h 284 → 299, 4 h 247 → 306 kEUR/MW/yr with 30 EUR/MWh; 10 EUR/MWh was not enough).
ACT_MARGIN = 30.0


def fit(v, n):
    """a list of period values brought to n periods (hours from 4-hour blocks by repetition, blocks from hours by mean)"""
    v = np.asarray(v, dtype=float)
    if len(v) == n:
        return v
    if n % len(v) == 0:
        return np.repeat(v, n // len(v))
    if len(v) % n == 0:
        return v.reshape(n, -1).mean(axis=1)
    return None


def fc_mean(by_day, d, n, back=1, k=FC_DAYS, need=FC_NEED):
    """mean of the arrays of the k days before d, starting `back` days before (each brought to n values), or None"""
    D = date.fromisoformat(d)
    xs = []
    for j in range(back, back + k):
        x = by_day.get((D - timedelta(days=j)).isoformat())
        x = fit(x, n) if x is not None and len(x) else None
        if x is not None:
            xs.append(x)
    return np.mean(xs, axis=0) if len(xs) >= need else None


def act_forecast(acts, d, back=2, k=FC_DAYS, need=FC_NEED):
    """forecast of the aFRR activation per bid level: mean share called, price = share-weighted mean price, or None"""
    D = date.fromisoformat(d)
    xs = [acts.get((D - timedelta(days=j)).isoformat()) for j in range(back, back + k)]
    xs = [x for x in xs if x]
    if len(xs) < need or len({len(x) for x in xs}) != 1:
        return None
    arr = lambda v: np.array([0.0 if y is None else float(y) for y in v])   # noqa: E731
    out = []
    for m in range(len(xs[0])):
        lv = {}
        for s, pk in (('up', 'pu'), ('down', 'pd')):
            sh = np.array([arr(x[m][s]) for x in xs])
            pr = np.array([arr(x[m][pk]) for x in xs])
            tot = sh.sum(axis=0)
            lv[s] = sh.mean(axis=0)
            lv[pk] = np.divide((sh * pr).sum(axis=0), tot, out=np.zeros_like(tot), where=tot > 0)
        out.append(lv)
    return out


def settle_day(plan, p, fcr, afrr, act, hours, wear, prm=PARAMS, delta=ID_SPREAD):
    """The plan of stack_day (made on forecasts) paid at the real prices of the day. p: real 96 day-ahead prices; fcr,
    afrr, act: the real reserve prices and activation (same shapes as stack_day; afrr brought to the plan's periods).
    Returns {da, id, fcr, up, down, en, fail (MWh of calls taken back), mwh, wear, cyc} in EUR per MW, or None."""
    T, B = len(p), 6
    f, ul, wl, c1, d1 = plan['f'], plan['ul'], plan['wl'], plan['c'], plan['d']
    n, L = ul.shape
    pa, per = T // n, T // B
    eta = prm['rte'] ** 0.5
    e = float(hours)
    s0 = prm['soc_start'] * e
    gw, gi = prm['grid_withdrawal'], prm['grid_injection']
    z = np.zeros(T)
    arr = lambda v: np.array([0.0 if x is None else float(x) for x in v])   # noqa: E731
    lv = [{'up': z, 'down': z, 'pu': z, 'pd': z}] + [{k: arr(a[k]) for k in ('up', 'down', 'pu', 'pd')} for a in (act or [])]
    if len(lv) < L:                                 # the plan placed energy bids the real day cannot price: never called
        lv += [lv[0]] * (L - len(lv))
    lv = lv[:L]
    U, W = np.repeat(ul.sum(axis=1), pa), np.repeat(wl.sum(axis=1), pa)
    F = np.repeat(f, per)
    ue = sum(np.repeat(ul[:, m], pa) * lv[m]['up'] for m in range(L)) * DT          # MWh called up, per quarter-hour
    we = sum(np.repeat(wl[:, m], pa) * lv[m]['down'] for m in range(L)) * DT
    mu = sum(np.repeat(ul[:, m], pa) * lv[m]['up'] * lv[m]['pu'] for m in range(L)) * DT   # EUR paid for them
    md = sum(np.repeat(wl[:, m], pa) * lv[m]['down'] * lv[m]['pd'] for m in range(L)) * DT
    pu = np.divide(mu, ue, out=np.zeros(T), where=ue > 1e-12)                       # mean price of the MWh called
    pd = np.divide(md, we, out=np.zeros(T), where=we > 1e-12)
    # x = [xp (T), xm (T), q (T), r (T), s (T)]: intraday bought / sold (MW), up / down activation not followed (MWh), state
    nv = 5 * T
    XP, XM, Q, R, S = 0, T, 2 * T, 3 * T, 4 * T
    rows, cols, vals = [], [], []
    b_eq = np.zeros(T)
    for t in range(T):
        rows += [t] * 5
        cols += [S + t, XP + t, XM + t, Q + t, R + t]
        vals += [1.0, -eta * DT, DT / eta, -1.0 / eta, eta]
        if t:
            rows.append(t)
            cols.append(S + t - 1)
            vals.append(-1.0)
        b_eq[t] = eta * c1[t] * DT - d1[t] * DT / eta - ue[t] / eta + eta * we[t] + (s0 if t == 0 else 0.0)
    A_eq = coo_matrix((vals, (rows, cols)), shape=(T, nv)).tocsr()
    ur, uc, uv, ub = [], [], [], []
    for t in range(T):                              # net injection + up reserve <= 1, net withdrawal + down reserve <= 1
        k = 2 * t
        ur += [k, k, k + 1, k + 1]
        uc += [XM + t, XP + t, XP + t, XM + t]
        uv += [1.0, -1.0, 1.0, -1.0]
        ub += [max(0.0, 1 - F[t] - U[t] - (d1[t] - c1[t])), max(0.0, 1 - F[t] - W[t] - (c1[t] - d1[t]))]
    A_ub = coo_matrix((uv, (ur, uc)), shape=(2 * T, nv)).tocsr()
    late = 1 + (T - np.arange(T)) / T               # an early correction costs more: the battery reacts, it does not foresee
    cost = np.concatenate([late * DT, late * DT, np.full(T, 1000.0), np.full(T, 1000.0), np.zeros(T)])
    bounds = [(0, None)] * (2 * T) + [(0, max(0.0, x)) for x in ue] + [(0, max(0.0, x)) for x in we] + \
        [(prm['soc_min'] * e, prm['soc_max'] * e)] * (T - 1) + [(s0, s0)]
    r = linprog(cost, A_ub=A_ub, b_ub=ub, A_eq=A_eq, b_eq=b_eq, bounds=bounds, method='highs')
    if not r.success:
        return None
    x = r.x
    xp, xm, q, rr = x[XP:XP + T], x[XM:XM + T], x[Q:Q + T], x[R:R + T]
    fr = np.zeros(B) if fcr is None else np.asarray(fcr, dtype=float)
    up = fit((afrr or {}).get('up') or [0.0] * n, n)
    dn = fit((afrr or {}).get('down') or [0.0] * n, n)
    if up is None or dn is None:
        return None
    up, dn = np.nan_to_num(up), np.nan_to_num(dn)
    au, ad = up * pa * DT, dn * pa * DT
    # energy: paid going up, charged going down; a call taken back is neither delivered nor paid
    en = float(np.sum((ue - q) * (pu - gi)) - np.sum((we - rr) * (pd + gw)))
    mwh = float(np.sum(d1 + xm) * DT + np.sum(ue - q))
    return {'da': float(np.sum((p - gi) * d1 * DT) - np.sum((p + gw) * c1 * DT)),
            'id': float(np.sum((p - delta - gi) * xm * DT) - np.sum((p + delta + gw) * xp * DT)),
            'fcr': float(np.dot(fr, f)), 'up': float(np.dot(au, ul.sum(axis=1))), 'down': float(np.dot(ad, wl.sum(axis=1))),
            'en': en, 'fail': float(np.sum(q) + np.sum(rr)), 'mwh': mwh, 'wear': wear * mwh, 'cyc': mwh / e}


def real_day(d, prices, inputs, hours, wear, prm=PARAMS, res_h=FCR_H, res_a=AFRR_H, cyc=None, hist=None):
    """The realistic result of day d: the plan on forecasts (stack_day), settled at the real prices (settle_day).
    prices: {day: 96 prices}; inputs: {day: (fcr blocks, afrr, act)}; hist: the series used for the forecasts
    ({'p', 'fcr', 'up', 'down', 'act'}: {day: values}); None when the day cannot be computed."""
    p = prices[d]
    fb, af, act = inputs[d]
    n = len(af['up'])
    pf = fc_mean(hist['p'], d, len(p), need=5)
    if pf is None:
        return None
    ff = fc_mean(hist['fcr'], d, 6)
    uf, df = fc_mean(hist['up'], d, n), fc_mean(hist['down'], d, n)
    af_fc = {'up': list(uf), 'down': list(df)} if uf is not None and df is not None else None
    act_fc = act_forecast(hist['act'], d) if act else None
    for lv in act_fc or []:
        lv['pu'], lv['pd'] = lv['pu'] - ACT_MARGIN, lv['pd'] + ACT_MARGIN
    plan = stack_day(pf, None if ff is None else list(ff), af_fc, hours, wear, prm, res_h=res_h, res_a=res_a,
                     act=act_fc, cyc=cyc)
    if plan is None:
        return None
    if plan['ul'].shape[0] != n:                    # no aFRR forecast: the plan has the default periods, held at zero
        plan['ul'] = np.zeros((n, plan['ul'].shape[1]))
        plan['wl'] = np.zeros((n, plan['wl'].shape[1]))
    return settle_day(plan, p, fb, af, act, hours, wear, prm)


def load_bids(folder):
    """{day: [bid levels, each {'up', 'down', 'pu', 'pd'}: 96 values]} from data/history/<folder>/ (fetch_reserves.py ›
    cbmp_bids: PICASSO marginal prices against the day-ahead price of the quarter-hour)"""
    en = {}
    for f in sorted(glob.glob(os.path.join(ROOT, 'data', 'history', folder, '*.json'))):
        try:
            en.update(json.load(open(f)).get('days') or {})
        except (OSError, ValueError):
            pass
    out = {}
    for d, e in en.items():
        try:
            act = [{k: e[k][m] for k in ('up', 'down', 'pu', 'pd')} for m in range(len(e['up']))]
        except (KeyError, IndexError, TypeError):
            continue
        if act and all(len(a[k]) == 96 for a in act for k in a):
            out[d] = act
    return out


def stack_inputs_fr():
    """{day: (fcr blocks, afrr {'up', 'down'}, act)} for France: FCR blocks, aFRR capacity prices per hour
    (fr_afrr_hours.json; a 23- or 25-hour day, or a day without its hourly prices, takes the 4-hour block means) and
    aFRR energy per bid level (data/history/fr_afrr_bids/, PICASSO marginal prices of the RTE area; None on a day
    without them)."""
    def load(name):
        try:
            return json.load(open(os.path.join(ROOT, 'data', 'history', name)))
        except (OSError, ValueError):
            return {}
    res, hrs = load('reserves_fr.json'), load('fr_afrr_hours.json').get('days') or {}
    bids = load_bids('fr_afrr_bids')
    out = {}
    for d, blk in (res.get('afrr_blocks') or {}).items():
        fb = (res.get('fcr_blocks') or {}).get(d)
        a = hrs.get(d) or {}
        if not all(len(a.get(k) or []) == 24 for k in ('up', 'down')):
            a = blk
        if fb and len(fb) == 6 and all(len(a.get(k) or []) in (6, 24) and None not in a[k] for k in ('up', 'down')):
            out[d] = (fb, {'up': a['up'], 'down': a['down']}, bids.get(d))
    return out


def fcr_hist_fr():
    """{day: 6 French FCR block prices}: the whole history, for the realistic stack's forecasts"""
    try:
        return {d: v for d, v in (json.load(open(os.path.join(ROOT, 'data', 'history', 'reserves_fr.json'))).get('fcr_blocks') or {}).items() if v and len(v) == 6}
    except (OSError, ValueError):
        return {}


def stack_inputs_de():
    """{day: (fcr blocks, afrr {'up', 'down'}, act)} for Germany: FCR blocks of the common auction (German settlement
    price), aFRR capacity per 4-hour block (average price of the accepted bids: the German auction pays each bid its
    own price) and aFRR energy per bid level (data/history/de_afrr_energy/, PICASSO marginal prices: see
    scripts/fetch_reserves.py › cbmp_bids). Only the days that have all three."""
    try:
        eu = json.load(open(os.path.join(ROOT, 'data', 'history', 'reserves_fr.json'))).get('eu', {})
    except (OSError, ValueError):
        eu = {}
    en = load_bids('de_afrr_energy')
    out = {}
    for d, v in eu.items():
        fb, af, act = (v.get('fcr') or {}).get('DE_LU'), v.get('afrr_de') or {}, en.get(d)
        if fb and len(fb) == 6 and all(len(af.get(k) or []) == 6 and None not in af[k] for k in ('up', 'down')) and act:
            out[d] = (fb, {'up': af['up'], 'down': af['down']}, act)
    return out


def stack_zone(prices, inputs, prm=PARAMS, first=STACK_FROM, rules=None, fcr_hist=None):
    """The stack of one zone: per duration and delivery day, the ceiling (optimum ex post), the realistic result
    (real_day) and the simple rule, EUR per MW per day, gross market revenue per market and wear apart.
    prices: {day: 96 prices} (the days before `first` serve the forecasts); inputs: {day: (fcr blocks, afrr, act)};
    fcr_hist: {day: 6 FCR block prices} for the forecasts when the zone has a longer FCR history than its inputs.
    The yearly cycle budget (prm['cycles_year']) is kept as a warranty is: day after day, the cycles used since the
    first day never exceed the budget's pro-rata (unused cycles are carried forward, none borrowed), within the cap
    of prm['max_cycles_day'] a day; the ceiling and the realistic battery each keep their own count."""
    days = [d for d in sorted(prices) if d >= first and d in inputs]
    W = prm['wear']
    rh, ra = (rules or RES_RULES['FR'])['fcr_h'], (rules or RES_RULES['FR'])['afrr_h']
    gw = prm['grid_withdrawal']
    allow = prm.get('cycles_year', 365 * prm['max_cycles_day']) / 365
    r1 = lambda v: round(float(v), 1)          # noqa: E731
    hist = {'p': prices, 'fcr': dict(fcr_hist or {}), 'up': {}, 'down': {}, 'act': {}}
    for d, (fb, af, act) in inputs.items():
        hist['fcr'].setdefault(d, fb)
        hist['up'][d], hist['down'][d] = af['up'], af['down']
        if act:
            hist['act'][d] = act
    out = {'days': [], 'energy': any(inputs[d][2] for d in days), 'paux': []}
    OPT, REAL, SIMP = ('da', 'fcr', 'up', 'down', 'en', 'wear'), ('da', 'id', 'fcr', 'up', 'down', 'en', 'wear'), ('da', 'fcr', 'afrr', 'en', 'wear')
    keep = {f'{h}h': {'opt': {k: [] for k in OPT}, 'real': {k: [] for k in REAL}, 'simple': {k: [] for k in SIMP},
                      'cyc': [], 'rcyc': [], 'fail': []} for h in DURATIONS}
    used = {h: [0.0, 0.0] for h in DURATIONS}      # cycles used so far: ceiling, realistic
    detail = {}
    sens = {f'{h}h': {str(int(a)): [] for a in STACK_SENS} for h in DURATIONS}
    for d in days:
        fb, af, act = inputs[d]
        k0 = len(out['days'])
        res = {}
        for h in DURATIONS:
            co = min(prm['max_cycles_day'], allow * (k0 + 1) - used[h][0])
            cr = min(prm['max_cycles_day'], allow * (k0 + 1) - used[h][1])
            o = stack_day(prices[d], fb, af, h, W, prm, res_h=rh, res_a=ra, act=act, cyc=co)
            s = stack_day(prices[d], fb, af, h, W, prm, res_h=rh, res_a=ra, fix=SIMPLE, act=act, cyc=co)
            rl = real_day(d, prices, inputs, h, W, prm, res_h=rh, res_a=ra, cyc=cr, hist=hist)
            if o is None or s is None or rl is None:
                res = None
                break
            res[h] = (o, s, rl, co)
        if not res:
            continue
        out['days'].append(d)
        out['paux'].append(r1(np.sum(prices[d] + gw) * DT))     # EUR for 1 MW drawn all day: the auxiliaries' price
        for h, (o, s, rl, co) in res.items():
            k = keep[f'{h}h']
            used[h][0] += o['mwh'] / h
            used[h][1] += rl['cyc']
            for key in OPT:
                k['opt'][key].append(r1(o[key]))
            for key in REAL:
                k['real'][key].append(r1(rl[key]))
            for key, v in (('da', s['da']), ('fcr', s['fcr']), ('afrr', s['up'] + s['down']), ('en', s['en']), ('wear', s['wear'])):
                k['simple'][key].append(r1(v))
            k['cyc'].append(round(o['mwh'] / h, 2))
            k['rcyc'].append(round(rl['cyc'], 2))
            k['fail'].append(round(rl['fail'], 3))
            for a in STACK_SENS:
                x = stack_day(prices[d], fb, af, h, W, prm, res_h=rh, res_a=a, act=act, cyc=co)
                sens[f'{h}h'][str(int(a))].append(None if x is None else x['da'] + x['fcr'] + x['up'] + x['down'] + x['en'] - x['wear'])
            detail.setdefault(d, {})[f'{h}h'] = {'f': [round(float(v), 3) for v in o['f']], 'u': [round(float(v), 3) for v in o['u']],
                                                'w': [round(float(v), 3) for v in o['w']],
                                                'c': [round(float(v), 3) for v in o['c']], 'd': [round(float(v), 3) for v in o['d']]}
    ds = out['days']
    if not ds:
        return None
    ann = lambda v: round(float(v) * 365 / 1000, 1)   # noqa: E731
    win = range(max(0, len(ds) - 365), len(ds))
    nw = len(win)
    out['first'], out['last'], out['n'] = ds[0], ds[-1], len(ds)
    out['window'] = {'first': ds[win[0]], 'last': ds[-1], 'days': nw}
    out['summary'], out['months'] = {}, {}
    aux_day = sum(out['paux'][i] for i in win) / nw
    for hk, k in keep.items():
        h = int(hk[:-1])
        mean = lambda side, key: sum(k[side][key][i] for i in win) / nw    # noqa: E731
        aux = prm['aux_kw_mwh'] / 1000 * h * aux_day                      # EUR per day, the default auxiliaries
        sm = {}
        for side, keys in (('opt', OPT), ('real', REAL)):
            g = {key: ann(mean(side, key)) for key in keys if key != 'wear'}
            gross = sum(mean(side, key) for key in keys if key != 'wear')
            g['gross'] = ann(gross)
            g['wear'] = ann(mean(side, 'wear'))
            g['aux'] = ann(aux)
            g['fee'] = ann(prm['fee'] * gross)
            g['net'] = ann(gross - mean(side, 'wear') - aux - prm['fee'] * gross)
            sm[side] = g
        sm['simple'] = ann(sum(mean('simple', key) for key in SIMP if key != 'wear') - mean('simple', 'wear'))
        sm['cycles_day'] = round(sum(k['cyc'][i] for i in win) / nw, 2)
        sm['cycles_day_real'] = round(sum(k['rcyc'][i] for i in win) / nw, 2)
        sm['fail_mwh_day'] = round(sum(k['fail'][i] for i in win) / nw, 3)
        sm['real_share'] = round(sm['real']['net'] / sm['opt']['net'], 3) if sm['opt']['net'] > 0 else None
        # the ceiling net of wear with more energy kept per MW of aFRR (hours): {'2': kEUR/MW/yr, '4': ...}
        sm['afrr_h'] = {a: ann(sum(v[i] for i in win) / nw) for a, v in sens[hk].items() if all(v[i] is not None for i in win)}
        out['summary'][hk] = sm
        by = {}
        for i, d in enumerate(ds):
            by.setdefault(d[:7], []).append(i)
        out['months'][hk] = [{'m': m, 'days': len(ix),
                              **{side: {key: round(sum(k[side][key][i] for i in ix) / 1000, 2) for key in keys} for side, keys in (('opt', OPT), ('real', REAL), ('simple', SIMP))},
                              'paux': round(sum(out['paux'][i] for i in ix) / 1000, 2)} for m, ix in sorted(by.items())]
        out[hk] = {'opt': k['opt'], 'real': k['real'], 'simple': k['simple'], 'cyc': k['cyc'], 'rcyc': k['rcyc']}
    out['detail'] = {d: detail[d] for d in ds[-STACK_DETAIL_DAYS:]}
    out['rules'] = {'fcr_h': round(rh, 4), 'afrr_h': ra}
    out['grid'] = {'withdrawal': prm['grid_withdrawal'], 'injection': prm['grid_injection']}
    return out


def build_stack(prices, prm=PARAMS):
    zones = {}
    def bid_levels(folder):
        try:
            return json.load(open(sorted(glob.glob(os.path.join(ROOT, 'data', 'history', folder, '*.json')))[-1])).get('bids')
        except (OSError, ValueError, IndexError):
            return None
    fr = stack_zone(prices, stack_inputs_fr(), zone_prm('FR', prm), rules=RES_RULES['FR'], fcr_hist=fcr_hist_fr())
    if fr:
        if fr['energy']:
            fr['bids'] = bid_levels('fr_afrr_bids')
        zones['FR'] = fr
    inp = stack_inputs_de()
    if inp:
        d0 = date.fromisoformat(min(inp))           # the week before the first day feeds the forecasts
        want = sorted(set(inp) | {(d0 - timedelta(days=j)).isoformat() for j in range(1, FC_DAYS + 2)})
        pde = {d: day_prices(os.path.join(DAILY, d + '.json'), 'DE_LU') for d in want}
        de = stack_zone({d: p for d, p in pde.items() if p is not None}, inp, zone_prm('DE_LU', prm), rules=RES_RULES['DE_LU'])
        if de:
            de['bids'] = bid_levels('de_afrr_energy')
            zones['DE_LU'] = de
    doc = {'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
           'battery': '1 MW of power; 1 h, 2 h and 4 h of energy',
           'params': prm, 'rules': {'fcr_h': FCR_H, 'afrr_h': AFRR_H, 'simple': SIMPLE, 'by_zone': RES_RULES},
           'note': 'Per zone (FR: aFRR capacity per hour, RTE daily auction; DE_LU: per 4-hour block, average accepted bid). aFRR '
                   'energy from the PICASSO marginal prices of the zone\'s area per bid level (`bids`: day-ahead price of the quarter-hour '
                   '+/- m EUR/MWh, or never called), when `energy` is true. days = delivery days; paux = EUR for 1 MW drawn all day at '
                   'the day-ahead price + grid fee (auxiliaries: kW per MWh / 1000 x hours x paux). <h>h.opt = the ceiling (perfect '
                   'foresight), .real = the realistic result (plan on forecasts made D-1, paid at the real prices; id = intraday '
                   'corrections of the state of charge), .simple = the fixed split of `rules.simple`: EUR per MW per day, GROSS per '
                   'market (da with the energy part of the grid fee, fcr, up / down = aFRR capacity, en = aFRR activation energy), '
                   'wear apart; cyc / rcyc = full cycles of the day. summary = kEUR per MW per year over `window` (mean per day x 365): '
                   'opt / real per market, gross, wear, aux and fee at the defaults of params, net = gross - wear - aux - fee; '
                   'simple = net of wear; afrr_h = the ceiling net of wear with 2 h and 4 h kept per MW of aFRR. months = kEUR per MW '
                   'per month. rules / grid = energy kept per MW of reserve (hours, each direction) and grid fees (EUR/MWh). detail = '
                   'the ceiling of the last days: MW in FCR per block (f), aFRR up / down per period (u, w), MW drawn (c) and sent (d).',
           'zones': zones}
    tmp = STACK_OUT + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(doc, f, separators=(',', ':'))
    os.replace(tmp, STACK_OUT)
    return doc


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--full', action='store_true', help='recompute everything from 2022-01-01')
    ap.add_argument('--recent', type=int, default=10, help='days recomputed in incremental mode')
    a = ap.parse_args()
    files = sorted(glob.glob(os.path.join(DAILY, '*.json')))
    prices = {}
    for f in files:
        d = os.path.basename(f)[:-5]
        if d >= '2021-11-01':                      # a 60-day lead for the trailing window
            p = day_prices(f)
            if p is not None:
                prices[d] = p
    days_all = [d for d in sorted(prices) if d >= START]
    if not days_all:
        print('no French prices found', file=sys.stderr)
        return 1
    # the delivery day after today is published in the afternoon: keep only days with complete prices
    old = {}
    if os.path.exists(OUT) and not a.full:
        try:
            old = {r['d']: r for r in json.load(open(OUT)).get('days', [])}
        except (OSError, ValueError):
            old = {}
    todo = days_all if (a.full or not old) else sorted(set(days_all[-a.recent:]) | (set(days_all) - set(old)))
    new = {r['d']: r for r in run(todo, prices)}
    merged = {**{d: r for d, r in old.items() if d in prices}, **new}
    rows = [merged[d] for d in sorted(merged)]
    ltm = rows[-365:]
    summary = {}
    for h in DURATIONS:
        k = f'{h}h'
        n = len(ltm)
        summary[k] = {f: round(sum(r[k][f] for r in ltm if f in r[k]) / max(n, 1) * 365 / 1000, 1) for f in ('pf', 'pw', 'nv')}
        summary[k]['cycles_day'] = round(sum(r[k]['pf_e'] for r in ltm) / max(n, 1) / h, 2)
    # the year ahead: the 12-month value scaled by each calendar forward against the 12-month baseload. Spreads move
    # with the price level (thermal plants set the evening peak), so a dearer year pays a battery more; first-order only
    # the published daily average of each delivery day (a 25-hour day keeps 96 quarter-hours: never the series mean)
    def day_avg(d):
        try:
            v = json.load(open(os.path.join(DAILY, d + '.json')))['zones']['FR'].get('avg')
            return float(v) if v is not None else None
        except (OSError, ValueError, KeyError):
            return None
    avgs = [v for v in (day_avg(r['d']) for r in ltm) if v is not None]
    base = float(np.mean(avgs)) if avgs else float(np.mean([prices[r['d']].mean() for r in ltm]))
    path = {}
    try:
        fc = json.load(open(os.path.join(ROOT, 'data', 'fr_market.json'))).get('forwardCurve') or []
        cal = {int(x['contract'].split('Cal')[1][:4]): float(x['value']) for x in fc if 'Cal' in x.get('contract', '') and x.get('value')}
        for y, v in sorted(cal.items()):
            path[str(y)] = {k: round(summary[k]['pw'] * v / base, 1) for k in summary} | {'cal': v}
    except (OSError, ValueError, KeyError, IndexError):
        path = {}
    doc = {
        'generated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
        'source': 'PowerKlock day-ahead prices, France (ENTSO-E)',
        'params': PARAMS,
        'unit': 'EUR per MW of power per day; summary in kEUR per MW per year (last 365 days)',
        'first': rows[0]['d'], 'last': rows[-1]['d'], 'n': len(rows),
        'summary_ltm': summary,
        'base_ltm': round(base, 2),
        'da_path': path,
        'months': aggregate(rows),
        'days': rows[-120:],
        'example': example(days_all[-1], prices[days_all[-1]]),
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + '.tmp'
    with open(tmp, 'w') as fh:
        json.dump(doc, fh, separators=(',', ':'))
    os.replace(tmp, OUT)
    if len(rows) >= 400:                         # the index needs the whole history (the job always runs --full)
        ix = build_index(rows, prices)
        if ix['forward']:
            fl = max(ix['forward'])
            print(f"BESS index: forward {ix['forward'][fl]['v']} kEUR/MW/yr on {fl}, {len(ix['forward'])} trading days")
    stk = build_stack(prices)
    for z, v in stk['zones'].items():
        print(f"BESS stack {z}: {v['n']} days {v['first']} to {v['last']};", ', '.join(f"{k} real {m['real']['net']} / ceiling {m['opt']['net']} net (gross {m['real']['gross']} / {m['opt']['gross']}, simple {m['simple']})" for k, m in v['summary'].items()), 'kEUR/MW/yr')
    eu = build_europe()
    print('BESS Europe:', ', '.join(f"{z} {v.get('co30', v['da30'])}" for z, v in eu['zones'].items()))
    print(f'{len(rows)} days {rows[0]["d"]} to {rows[-1]["d"]}; last 365 days (kEUR/MW/yr):')
    for k, v in summary.items():
        print(' ', k, v)
    return 0


if __name__ == '__main__':
    sys.exit(main())
