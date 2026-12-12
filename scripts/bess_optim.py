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
    'availability': 0.97,      # share of the power and energy available for the markets, the default of the index (owner, 12 Dec.
                               # 2026): measured, 97 % on average for ERCOT batteries in 2023 (Modo Energy, « ERCOT: the cost
                               # of unavailability », 7 Aug. 2024); guarantees 98 % (Entergy's public O&M agreement template,
                               # Exhibit G-2) to 99 % (Fluence Smart Service Plans, fleet about 98 % in 2024); Modo's
                               # methodology §5.9: « modern assets are available ~98 % of the time », with no separate factor.
                               # Applied as a derate of the power and the energy (pub_plan, pub_energy: avail), which scales
                               # every revenue and the wear exactly (the programmes are linear); the page offers 95 / 97 / 98 / 100 %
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


# ── The PowerKlock BESS Index (ex « realistic » stack): the published method of the benchmark providers (owner, 12 Dec. 2026) ──
# « appliquer la même méthode que ces entreprises, pas de correction après ». Every rule below is taken from a published
# methodology or an official market rule, cited where it is used; nothing is tuned on our own results or on anyone's
# published figures, and no calibration factor is applied afterwards (Modo multiplies its simulation by 0.80 and ISEA by
# « capture rates »: we do not; the benchmark compares like with like, see the page).
# Sources (read 12 Dec. 2026):
#   [MF] Modo Energy, ME vBESS FR methodology, modoenergy.com/benchmarks/methodology/virtual-asset/france (§ cited)
#   [MD] Modo Energy, ME vBESS DE methodology, modoenergy.com/benchmarks/methodology/virtual-asset/germany (§ cited)
#   [IS] ISEA RWTH Aachen / enspired, Battery Revenue Index, methodology › aFRR Energy and Cross-market
#        (battery-revenue-index-96345f.pages.rwth-aachen.de)
#   [CH] Clean Horizon Storage Index (Nord Pool; press of the revised index, 2026): 85 % round trip, 1.5 cycles a day,
#        full availability (its full methodology is not public)
# Stage 1, day-ahead step [MF §5.3.1, MD §5.3.1]: FCR, aFRR capacity and the day-ahead programme are co-optimised for the
#   day with the day's cleared prices known (Modo's stated simplification: the three gates close at 08:00, 09:00 and
#   12:00 D-1 and the model gives them full mutual knowledge). Capacity is paid the cleared price and every bid is
#   accepted in full [MF §9, MD §2 « bids are always selected in full »]. Held capacity is withheld from the energy
#   markets [MF §5.4]; aFRR capacity carries no energy [MF §5.6, MD §5.6].
# Stage 2, intraday auction (IDA2) [MF §5.3.2]: not modelled, EPEX's intraday auction prices have no free source.
# Stage 3, aFRR energy step [MF §5.3.3, MD §5.3.3]: 15-minute steps, 2-hour windows advanced one after the other; all
#   earlier positions fixed. Inside the window the realised prices are known; beyond it, a centred 2-hour rolling mean
#   [MD §5.3.3]. Intraday trades only bring the state of charge back after activations, with €50/MWh charged in the
#   optimiser only [MF §5.3.3]; their price is the quarter-hour's day-ahead price (ID3 / ID1 have no free source).
#   The battery's aFRR energy bid is priced by ISEA's rule [IS aFRR Energy]: upward at the reference price + 50 % of its
#   absolute value, downward at the reference price − 50 % (reference: the day-ahead price for ISEA's IDA1). It is
#   called when PICASSO's marginal price of the area reaches it (pay-as-cleared merit order [MF §5.7]): the share of the
#   4-second cycles of the quarter-hour that call it and the mean price paid come from the PICASSO files
#   (fetch_reserves.py › cbmp_bids, 'rel'). The volume called is at most that share × the power the setpoint can still
#   move in that direction, net of the day-ahead position and of FCR [MF §5.6 v_max], independent of the aFRR capacity
#   won [MF §5.6, MD §5.6]; checked against the power limits once with aFRR capacity, once with aFRR energy [MF §5.4].
# The index's name, version and changelog (bess_stack.json › index; the page shows them in « Méthode et sources »).
# A new version whenever a rule changes the figures; the history is recomputed with it.
INDEX = {
    'name': {'fr': 'Indice BESS PowerKlock', 'en': 'PowerKlock BESS Index'},
    'version': 'v1', 'date': '2026-12-12',
    'foresight': 'perfect on day-ahead and capacity (the day\'s published prices, as in Modo\'s method §5.3); aFRR energy in '
                 '2-hour windows with a centred rolling mean beyond (Modo §5.3.3)',
    'changelog': [
        {'v': 'v1', 'date': '2026-12-12',
         'fr': 'Première version : méthode publiée de Modo (étapes, règles de réserve, cycles), offre d’énergie aFRR de '
               'l’ISEA, aucun calage ; disponibilité 97 % par défaut (mesurée sur le parc de l’ERCOT ; garanties 98-99 %) ; day-ahead, FCR et capacité '
               'aFRR co-optimisés sur les prix publiés du jour (prévision parfaite : référence haute, pas une prévision).',
         'en': 'First version: Modo’s published method (steps, reserve rules, cycles), ISEA’s aFRR energy bid, '
               'no calibration; 97 % availability by default (measured on the ERCOT fleet; guarantees 98-99 %); day-ahead, FCR and '
               'aFRR capacity co-optimised on the day’s published prices (perfect foresight: an upper reference, not a forecast).'},
    ],
}
PUB = {
    'rte': 0.85,                    # [CH] 85 % round trip (Modo 88 %); the ceiling's value, so both differ only by market rules
    'cycles_day': 1.5,              # [MF §5.5, MD §9, CH] discharge a day ≤ 1.5 × energy, activation included
    'fcr_cap': 0.8,                 # [MF §5.8, MD §5.7, IS FCR] FCR ≤ 80 % of rated power (PQ conditions, formula 3.9)
    'window': 8,                    # [MF §5.3.3, MD §5.3.3] 2-hour windows of the aFRR energy step (quarter-hours)
    'roll': 8,                      # [MD §5.3.3] beyond the window: centred 2-hour rolling mean
    'id_cost': 50.0,                # [MF §5.3.3] EUR/MWh on every intraday MWh, in the optimiser only
    'rel': 0.5,                     # [IS aFRR Energy] bid price margin, a share of the absolute reference price
}
# per zone: hours of full activation kept in the state of charge per MW held, and which directions are kept
PUB_ZONE = {
    # [MF §5.4.1] FCR 15 min; aFRR capacity « until a programme change can take effect »: 2 h at :00 down to 1.25 h at
    # :45 until 27 Jan. 2026, 1.25 h from 28 Jan. 2026; charging-direction products need room to absorb too [MF §5.4].
    # [MF §5.4.2] aFRR up + down ≤ 108 / 117 / 128 % of rated power (1 / 2 / 4 h, RTE's storage certification tests,
    # each direction ≤ 100 %), falling in a straight line to 0 when FCR reaches 160 % (up + down).
    'FR': {'fcr_h': 0.25, 'afrr_h': 1.25, 'afrr_h_old': (2.0, 1.75, 1.5, 1.25), 'old_until': '2026-01-27',
           'both': True, 'afrr_sum': {1: 1.08, 2: 1.17, 4: 1.28}, 'afrr_clip': None},
    # [MD §5.4] FCR 30 min, aFRR 60 min; no combined cap on the representative asset [MD §3]; [MD §5.8] the aFRR
    # capacity price (volume-weighted average of the accepted bids, the auction is pay-as-bid) is clipped at 50 EUR/MW/h,
    # the bid discipline of a BESS. Modo keeps energy for discharge-direction products only; the TSOs' prequalification
    # conditions (regelleistung.net, 5 July 2024, 2.7.1: « in the case of a combined reservation of positive and negative
    # FRR, operating ranges must be reserved in both directions ») ask for room both ways: the official rule wins where a
    # methodology is looser (without it a 1 h battery holds downward aFRR it could not deliver, above the ceiling).
    'DE_LU': {'fcr_h': 0.5, 'afrr_h': 1.0, 'both': True, 'afrr_sum': None, 'afrr_clip': 50.0},
}


def pub_hold(zone, d, T=96):
    """hours of aFRR capacity kept in the state of charge, per quarter-hour of day d"""
    z = PUB_ZONE[zone]
    if z.get('afrr_h_old') and d <= z['old_until']:
        return np.array([z['afrr_h_old'][t % 4] for t in range(T)])
    return np.full(T, float(z['afrr_h']))


def pub_plan(p, fcr, afrr, hours, prm, zone='FR', d='2026-06-01', pub=PUB, avail=1.0):
    """Stage 1, the day-ahead step: MW in FCR per block, aFRR capacity up / down per period, day-ahead programme, all
    on the day's cleared prices (perfect foresight on day-ahead and capacity, as in Modo's method §5.3: the index is an
    upper reference of what a battery could capture, not a forecast-based revenue). avail: the share of the power and
    the energy available (1 MW x avail, hours x avail MWh). p: 96 prices; fcr: 6 block prices (EUR/MW per block) or None; afrr: {'up', 'down'}
    EUR/MW/h, n periods. Returns {da, fcr, up, down, c, d, s, f, u, w (per period), F, U, W (per quarter-hour)} or None."""
    z = PUB_ZONE[zone]
    T, B = len(p), 6
    fcr = np.zeros(B) if fcr is None else np.asarray(fcr, dtype=float)
    up = np.asarray((afrr or {}).get('up') or [0.0] * B, dtype=float)
    dn = np.asarray((afrr or {}).get('down') or [0.0] * B, dtype=float)
    if z['afrr_clip'] is not None:
        up, dn = np.minimum(up, z['afrr_clip']), np.minimum(dn, z['afrr_clip'])
    n = len(up)
    if len(dn) != n or T % n or len(fcr) != B:
        return None
    pa, per = T // n, T // B
    au, ad = up * pa * DT, dn * pa * DT
    eta = pub['rte'] ** 0.5
    A = float(avail)
    e = float(hours) * A
    s0 = prm['soc_start'] * e
    gw, gi = prm['grid_withdrawal'], prm['grid_injection']
    hold = pub_hold(zone, d, T)
    F, U, Wd = 3 * T, 3 * T + B, 3 * T + B + n
    nv = 3 * T + B + 2 * n
    cost = np.concatenate([(p + gw) * DT, -(p - gi) * DT, np.zeros(T), -fcr, -au, -ad])
    rows, cols, vals = [], [], []
    for t in range(T):
        rows += [t, t, t]
        cols += [t, T + t, 2 * T + t]
        vals += [-eta * DT, DT / eta, 1.0]
        if t:
            rows.append(t)
            cols.append(2 * T + t - 1)
            vals.append(-1.0)
    A_eq = coo_matrix((vals, (rows, cols)), shape=(T, nv)).tocsr()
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
    cap = (z['afrr_sum'] or {}).get(int(hours)) if z['afrr_sum'] else None
    for t in range(T):
        bk, ak = t // per, t // pa
        row([(T + t, 1.0), (F + bk, 1.0), (U + ak, 1.0)], A)
        row([(t, 1.0), (F + bk, 1.0), (Wd + ak, 1.0)], A)
        row([(2 * T + t, -1.0), (F + bk, z['fcr_h'] / eta), (U + ak, hold[t] / eta)], -prm['soc_min'] * e)
        if z['both']:
            row([(2 * T + t, 1.0), (F + bk, z['fcr_h'] * eta), (Wd + ak, hold[t] * eta)], prm['soc_max'] * e)
        if cap:                                          # u + w ≤ cap × (1 − 2f / 1.6)
            row([(U + ak, 1.0), (Wd + ak, 1.0), (F + bk, cap * 2 / (2 * pub['fcr_cap']))], cap * A)
    row([(T + t, DT) for t in range(T)], pub['cycles_day'] * e)
    A_ub = coo_matrix((uv, (ur, uc)), shape=(k, nv)).tocsr()
    zero = (0.0, 0.0)
    bounds = ([(0, A)] * (2 * T) + [(prm['soc_min'] * e, prm['soc_max'] * e)] * (T - 1) + [(s0, s0)]
              + [(0, pub['fcr_cap'] * A) if fcr.any() else zero] * B + [(0, A) if au.any() else zero] * n
              + [(0, A) if ad.any() else zero] * n)
    r = linprog(cost, A_ub=A_ub, b_ub=ub, A_eq=A_eq, b_eq=b_eq, bounds=bounds, method='highs')
    if not r.success:
        return None
    x = r.x
    c, dd = x[:T], x[T:2 * T]
    f, u, w = x[F:F + B], x[U:U + n], x[Wd:Wd + n]
    return {'da': float(np.sum((p - gi) * dd * DT) - np.sum((p + gw) * c * DT)), 'fcr': float(np.dot(fcr, f)),
            'up': float(np.dot(au, u)), 'down': float(np.dot(ad, w)), 'c': c, 'd': dd, 's': x[2 * T:3 * T],
            'f': f, 'u': u, 'w': w, 'F': np.repeat(f, per), 'U': np.repeat(u, pa), 'W': np.repeat(w, pa), 'hold': hold, 'A': A}


def centred(v, k=8):
    """centred rolling mean over k values (fewer at the edges)"""
    v = np.asarray(v, dtype=float)
    out = np.empty_like(v)
    for t in range(len(v)):
        a, b = max(0, t - k // 2), min(len(v), t + k - k // 2)
        out[t] = v[a:b].mean()
    return out


def pub_energy(plan, p, rel, hours, prm, zone='FR', pub=PUB):
    """Stage 3, the aFRR energy step, on the stage-1 plan. rel: the ISEA bid of the day, {'up', 'down': [96] share of
    the 4-second cycles that call it, 'pu', 'pd': [96] mean price paid / charged, EUR/MWh} or None (no energy bid).
    Returns {en (aFRR energy, EUR), id (intraday corrections at the day-ahead price), mwh (discharged), aU, aD, xb, xs,
    s, slack (MWh of state-of-charge rule the battery could not keep)} or None."""
    z = PUB_ZONE[zone]
    T = len(p)
    eta = pub['rte'] ** 0.5
    A = plan.get('A', 1.0)                         # the availability of the plan: power A MW, energy hours x A MWh
    e = float(hours) * A
    s0 = prm['soc_start'] * e
    gw, gi = prm['grid_withdrawal'], prm['grid_injection']
    c, d, F, U, Wq, hold = plan['c'], plan['d'], plan['F'], plan['U'], plan['W'], plan['hold']
    arr = lambda v: np.array([0.0 if x is None else float(x) for x in v])   # noqa: E731
    if rel:
        rU, rD, pU, pD = arr(rel['up']), arr(rel['down']), arr(rel['pu']), arr(rel['pd'])
    else:
        rU = rD = pU = pD = np.zeros(T)
    net = d - c
    vU, vD = np.maximum(0.0, A - F - net), np.maximum(0.0, A - F + net)          # [MF §5.6] v_max
    # beyond the window: centred 2-hour rolling means (the money per MW called, then the price = money / share)
    fU, fD = centred(rU, pub['roll']), centred(rD, pub['roll'])
    fpU = np.divide(centred(rU * pU, pub['roll']), fU, out=np.zeros(T), where=fU > 1e-9)
    fpD = np.divide(centred(rD * pD, pub['roll']), fD, out=np.zeros(T), where=fD > 1e-9)
    fpid = centred(p, pub['roll'])
    lo = prm['soc_min'] * e + (z['fcr_h'] * F + hold * U) / eta
    hi = prm['soc_max'] * e - ((z['fcr_h'] * F + hold * Wq) * eta if z['both'] else np.zeros(T))
    BIG = 1e4
    aU, aD, xb, xs = np.zeros(T), np.zeros(T), np.zeros(T), np.zeros(T)
    s_prev, used, slack = s0, 0.0, 0.0
    for t0 in range(0, T, pub['window']):
        H = T - t0
        ts = np.arange(t0, T)
        inw = ts < t0 + pub['window']
        cU, cD = np.where(inw, rU[ts], fU[ts]), np.where(inw, rD[ts], fD[ts])
        qU, qD = np.where(inw, pU[ts], fpU[ts]), np.where(inw, pD[ts], fpD[ts])
        qid = np.where(inw, p[ts], fpid[ts])
        # x = [aU, aD, xb, xs, s, sl_lo, sl_hi] (H each) + [sl_cyc, sl_end+, sl_end-]: slacks only if a rule cannot be kept
        nv = 7 * H + 3
        AU, AD, XB, XS, S, SL, SH, SC = 0, H, 2 * H, 3 * H, 4 * H, 5 * H, 6 * H, 7 * H
        cost = np.concatenate([-(qU - gi) * DT, (qD + gw) * DT, (qid + gw + pub['id_cost']) * DT,
                               -(qid - gi - pub['id_cost']) * DT, np.zeros(H), np.full(2 * H, BIG), [BIG, BIG, BIG]])
        rows, cols, vals, beq = [], [], [], []
        for j, t in enumerate(ts):
            rows += [j] * 5
            cols += [S + j, AD + j, XB + j, AU + j, XS + j]
            vals += [1.0, -eta * DT, -eta * DT, DT / eta, DT / eta]
            if j:
                rows.append(j)
                cols.append(S + j - 1)
                vals.append(-1.0)
            beq.append(eta * c[t] * DT - d[t] * DT / eta + (s_prev if j == 0 else 0.0))
        rows += [H, H, H]                                 # end of day back at the start (50 %) [MF §5.5]
        cols += [S + H - 1, SC + 1, SC + 2]
        vals += [1.0, 1.0, -1.0]
        beq.append(s0)
        A_eq = coo_matrix((vals, (rows, cols)), shape=(H + 1, nv)).tocsr()
        ur, uc, uv, ub = [], [], [], []
        k = 0
        for j, t in enumerate(ts):
            for pairs, rhs in (
                    # power: the capacity held stays deliverable, and the energy bids fit too (parallel checks)
                    ([(XS + j, 1.0), (XB + j, -1.0)], max(0.0, A - F[t] - U[t] - net[t])),
                    ([(XB + j, 1.0), (XS + j, -1.0)], max(0.0, A - F[t] - Wq[t] + net[t])),
                    ([(XS + j, 1.0), (XB + j, -1.0), (AU + j, 1.0)], max(0.0, A - F[t] - net[t])),
                    ([(XB + j, 1.0), (XS + j, -1.0), (AD + j, 1.0)], max(0.0, A - F[t] + net[t])),
                    # state of charge: the hours of activation the capacity held needs, in every step [MF §5.4.1]
                    ([(S + j, -1.0), (SL + j, -1.0)], -lo[t]),
                    ([(S + j, 1.0), (SH + j, -1.0)], hi[t])):
                for var, coef in pairs:
                    ur.append(k)
                    uc.append(var)
                    uv.append(coef)
                ub.append(rhs)
                k += 1
        # discharge of the day, activation and intraday sales included ≤ 1.5 × energy [MF §5.5]
        for j, t in enumerate(ts):
            ur += [k, k]
            uc += [AU + j, XS + j]
            uv += [DT, DT]
        ur.append(k)
        uc.append(SC)
        uv.append(-1.0)
        ub.append(pub['cycles_day'] * e - used - float(np.sum(d[t0:]) * DT))
        k += 1
        A_ub = coo_matrix((uv, (ur, uc)), shape=(k, nv)).tocsr()
        bounds = ([(0, max(0.0, cU[j] * vU[t])) for j, t in enumerate(ts)] + [(0, max(0.0, cD[j] * vD[t])) for j, t in enumerate(ts)]
                  + [(0, None)] * (2 * H) + [(None, None)] * H + [(0, None)] * (2 * H) + [(0, None)] * 3)
        r = linprog(cost, A_ub=A_ub, b_ub=ub, A_eq=A_eq, b_eq=beq, bounds=bounds, method='highs')
        if not r.success:
            return None
        x = r.x
        m = min(pub['window'], H)
        sl = slice(t0, t0 + m)
        aU[sl], aD[sl], xb[sl], xs[sl] = x[AU:AU + m], x[AD:AD + m], x[XB:XB + m], x[XS:XS + m]
        s_prev = float(x[S + m - 1])
        used += float(np.sum(d[sl] + xs[sl] + aU[sl]) * DT)
        slack += float(np.sum(x[SL:SL + m]) + np.sum(x[SH:SH + m]))
        if t0 + m >= T:
            slack += float(x[SC] + x[SC + 1] + x[SC + 2])
    s = s0 + np.cumsum(eta * (c + xb + aD) * DT - (d + xs + aU) * DT / eta)
    en = float(np.sum(aU * (pU - gi) * DT) - np.sum(aD * (pD + gw) * DT))
    idv = float(np.sum(xs * (p - gi) * DT) - np.sum(xb * (p + gw) * DT))
    return {'en': en, 'id': idv, 'mwh': float(np.sum(d + xs + aU) * DT), 'aU': aU, 'aD': aD, 'xb': xb, 'xs': xs,
            's': s, 'slack': slack}


def pub_day(p, fcr, afrr, rel, hours, wear, prm, zone='FR', d='2026-06-01', pub=PUB, avail=1.0):
    """The realistic result of one day by the published method: stage 1 (pub_plan) then stage 3 (pub_energy).
    {da, id, fcr, up, down, en, wear, mwh, cyc, slack} in EUR per MW (gross per market; wear = cost of the MWh
    discharged at prm['wear'], for the net figure only: Modo's dispatch has no degradation cost [MF §5.5]), or None."""
    pl = pub_plan(p, fcr, afrr, hours, prm, zone, d, pub, avail)
    if pl is None:
        return None
    st = pub_energy(pl, p, rel, hours, prm, zone, pub)
    if st is None:
        return None
    return {'da': pl['da'], 'id': st['id'], 'fcr': pl['fcr'], 'up': pl['up'], 'down': pl['down'], 'en': st['en'],
            'wear': wear * st['mwh'], 'mwh': st['mwh'], 'cyc': st['mwh'] / (hours * avail), 'fail': st['slack'],
            'plan': pl, 'energy': st}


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


def load_rel(folder):
    """{day: the ISEA-priced aFRR energy bid, {'up', 'down', 'pu', 'pd': [96]}} from data/history/<folder>/ ('rel' of
    fetch_reserves.py › cbmp_bids)"""
    out = {}
    for f in sorted(glob.glob(os.path.join(ROOT, 'data', 'history', folder, '*.json'))):
        try:
            for d, e in (json.load(open(f)).get('days') or {}).items():
                r = (e or {}).get('rel')
                if r and all(len(r.get(k) or []) == 96 for k in ('up', 'down', 'pu', 'pd')):
                    out[d] = r
        except (OSError, ValueError):
            pass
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


def stack_zone(prices, inputs, prm=PARAMS, first=STACK_FROM, rules=None, zone='FR', rel=None):
    """The stack of one zone: per duration and delivery day, the ceiling (optimum ex post), the realistic result
    (pub_day: the published method, zone's rules PUB_ZONE[zone]) and the simple rule, EUR per MW per day, gross market
    revenue per market and wear apart. rel: {day: the ISEA-priced aFRR energy bid} (load_rel); when given, a day without
    it is left out (the realistic battery would have no energy bid that day).
    prices: {day: 96 prices} (the days before `first` serve the forecasts); inputs: {day: (fcr blocks, afrr, act)};
    The yearly cycle budget (prm['cycles_year']) is kept as a warranty is: day after day, the cycles used since the
    first day never exceed the budget's pro-rata (unused cycles are carried forward, none borrowed), within the cap
    of prm['max_cycles_day'] a day (the ceiling); the realistic battery keeps Modo's 1.5 cycles a day (PUB)."""
    days = [d for d in sorted(prices) if d >= first and d in inputs and (rel is None or d in rel)]
    W = prm['wear']
    rh, ra = (rules or RES_RULES['FR'])['fcr_h'], (rules or RES_RULES['FR'])['afrr_h']
    gw = prm['grid_withdrawal']
    allow = prm.get('cycles_year', 365 * prm['max_cycles_day']) / 365
    r1 = lambda v: round(float(v), 1)          # noqa: E731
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
            o = stack_day(prices[d], fb, af, h, W, prm, res_h=rh, res_a=ra, act=act, cyc=co)
            s = stack_day(prices[d], fb, af, h, W, prm, res_h=rh, res_a=ra, fix=SIMPLE, act=act, cyc=co)
            rl = pub_day(prices[d], fb, af, (rel or {}).get(d), h, W, prm, zone, d)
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
    A = prm.get('availability', 1.0)       # the derate of the index: the daily figures stay at full availability
    for hk, k in keep.items():
        h = int(hk[:-1])
        mean = lambda side, key: A * sum(k[side][key][i] for i in win) / nw    # noqa: E731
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
        sm['availability'] = A
        sm['cycles_day'] = round(sum(k['cyc'][i] for i in win) / nw, 2)          # per MWh available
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
    fr = stack_zone(prices, stack_inputs_fr(), zone_prm('FR', prm), rules=RES_RULES['FR'], zone='FR', rel=load_rel('fr_afrr_bids'))
    if fr:
        if fr['energy']:
            fr['bids'] = bid_levels('fr_afrr_bids')
        zones['FR'] = fr
    inp = stack_inputs_de()
    if inp:
        pde = {d: day_prices(os.path.join(DAILY, d + '.json'), 'DE_LU') for d in sorted(inp)}
        de = stack_zone({d: p for d, p in pde.items() if p is not None}, inp, zone_prm('DE_LU', prm), rules=RES_RULES['DE_LU'],
                        zone='DE_LU', rel=load_rel('de_afrr_energy'))
        if de:
            de['bids'] = bid_levels('de_afrr_energy')
            zones['DE_LU'] = de
    doc = {'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
           'battery': '1 MW of power; 1 h, 2 h and 4 h of energy',
           'index': INDEX,
           'params': prm, 'rules': {'fcr_h': FCR_H, 'afrr_h': AFRR_H, 'simple': SIMPLE, 'by_zone': RES_RULES},
           'method': {'pub': PUB, 'zones': {z: {k: v for k, v in r.items() if k != 'afrr_sum'} | ({'afrr_sum': {str(h): x for h, x in r['afrr_sum'].items()}} if r.get('afrr_sum') else {})
                                            for z, r in PUB_ZONE.items()}},
           'note': 'Per zone (FR: aFRR capacity per hour, RTE daily auction; DE_LU: per 4-hour block, average accepted bid). aFRR '
                   'energy from the PICASSO marginal prices of the zone\'s area per bid level (`bids`: day-ahead price of the quarter-hour '
                   '+/- m EUR/MWh, or never called), when `energy` is true. days = delivery days; paux = EUR for 1 MW drawn all day at '
                   'the day-ahead price + grid fee (auxiliaries: kW per MWh / 1000 x hours x paux). <h>h.opt = the ceiling (perfect '
                   'foresight), .real = the PowerKlock BESS Index (`index`: name, version, changelog), the published method of the '
                   'benchmark providers with the day\'s published prices known at step 1 (`method`: each rule and its source; id = intraday trades that bring the state of charge back after aFRR activations, at the day-ahead price), .simple = the fixed split of `rules.simple`: EUR per MW per day, GROSS per '
                   'market (da with the energy part of the grid fee, fcr, up / down = aFRR capacity, en = aFRR activation energy), '
                   'wear apart, all at FULL availability; cyc / rcyc = full cycles of the day (ceiling / index). summary = kEUR per MW per year over '
                   '`window` (mean per day x 365) at params.availability (market revenues and wear x availability, the derate '
                   'of power and energy; auxiliaries run all the time): '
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
