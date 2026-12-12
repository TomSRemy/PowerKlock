#!/usr/bin/env python3
"""Checks of scripts/bess_optim.py on small days whose answer can be worked out by hand."""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'scripts'))
import bess_optim as b  # noqa: E402

fails = []


def check(name, ok, detail=''):
    print(('ok   ' if ok else 'FAIL ') + name + (' ' + str(detail) if detail and not ok else ''))
    if not ok:
        fails.append(name)


# 12 h at 0 EUR/MWh then 12 h at 100: a 2 h battery that starts empty, with no losses and no costs, earns one full cycle
prm = {**b.PARAMS, 'rte': 1.0, 'soc_start': 0.0, 'grid_withdrawal': 0.0, 'grid_injection': 0.0, 'max_cycles_day': 1.0}
p = np.array([0.0] * 48 + [100.0] * 48)
rev, mwh = b.optimise_day(p, 2, 0.0, prm)
check('one cycle without losses = 2 MWh x 100', abs(rev - 200) < 1e-6 and abs(mwh - 2) < 1e-6, (rev, mwh))

# 81 % round trip (90 % each way): 2 MWh stored cost 2/0.9 MWh of grid energy and give back 2 x 0.9 MWh
prm2 = {**prm, 'rte': 0.81}
rev2, mwh2 = b.optimise_day(p, 2, 0.0, prm2)
check('efficiency is applied on both legs', abs(mwh2 - 1.8) < 1e-6 and abs(rev2 - 180) < 1e-6, (rev2, mwh2))

# flat prices: nothing to earn, and a wear cost never makes the battery lose money
flat = np.full(96, 50.0)
r0 = b.optimise_day(flat, 2, 0.0, b.PARAMS)
check('flat prices earn nothing', r0 is not None and r0[0] <= 1e-6, r0)
rw = b.optimise_day(p, 2, 15.0, prm2)
check('wear cost shrinks the schedule, never negative', rw is not None and rw[0] >= -1e-9 and rw[1] <= mwh2 + 1e-9, rw)

# the daily cycle cap holds
prm3 = {**b.PARAMS, 'max_cycles_day': 0.5}
zig = np.tile(np.array([0.0] * 4 + [100.0] * 4), 12)
r3 = b.optimise_day(zig, 2, 0.0, prm3)
check('cycle cap respected', r3 is not None and r3[1] <= 0.5 * 2 + 1e-6, r3)

# the schedule without price knowledge never beats the one that sees the day
rng = np.random.default_rng(1)
worse = 0
for _ in range(20):
    base = np.repeat(rng.normal(80, 30, 24), 4)
    day = base + rng.normal(0, 10, 96)
    pf = b.optimise_day(day, 2, 0.0, b.PARAMS)[0]
    nv = b.naive_day(day, base, 2, b.PARAMS)[0]
    worse += nv <= pf + 1e-6
check('naive <= perfect on 20 random days', worse == 20, worse)

# Day-ahead + FCR in one schedule
flat = np.full(96, 50.0)
co = b.cooptimise_day(flat, [100.0] * 6, 2, b.PARAMS['wear'])
check('flat prices: the whole MW goes to FCR (6 x 100)', co and abs(co[1] - 600) < 1e-6 and abs(co[3] - 1) < 1e-6, co)
co0 = b.cooptimise_day(p, [0.0] * 6, 2, 0.0, prm)
check('FCR at 0: same as the day-ahead alone', co0 and abs(co0[0] - rev) < 1e-6 and co0[3] < 1e-9, (co0, rev))
ge = 0
for _ in range(10):
    day = base + rng.normal(0, 25, 96)
    blocks = list(rng.uniform(0, 120, 6))
    c = b.cooptimise_day(day, blocks, 2, b.PARAMS['wear'])
    da = b.optimise_day(day, 2, b.PARAMS['wear'])
    ge += c is not None and c[0] + c[1] - b.PARAMS['wear'] * c[2] >= max(da[0] - b.PARAMS['wear'] * da[1], sum(blocks)) - 1e-6
check('co-optimised >= the better of day-ahead alone and FCR alone', ge == 10, ge)

# aFRR on flat prices: lossless and free trading, a 2 h battery holds 1 MW up and 1 MW down all day; with the real
# losses (energy kept = activation / eta up, x eta down) a little less, never more
_ll = {**b.PARAMS, 'rte': 1.0, 'grid_withdrawal': 0.0, 'grid_injection': 0.0}
co_a = b.cooptimise_day(flat, None, 2, 0.0, _ll, afrr={'up': [10.0] * 6, 'down': [5.0] * 6})
co_l = b.cooptimise_day(flat, None, 2, b.PARAMS['wear'], afrr={'up': [10.0] * 6, 'down': [5.0] * 6})
check('aFRR on flat prices: 1 MW up and 1 MW down all day (24 x 10 + 24 x 5), less with losses', co_a and abs(co_a[4] - 360) < 1e-6 and co_l and 340 < co_l[4] < 360, (co_a, co_l))
co_1h = b.cooptimise_day(flat, None, 1, b.PARAMS['wear'], afrr={'up': [10.0] * 6, 'down': [0.0] * 6})
# a 1 h battery starts half full: it holds at least the 0.5 MW its energy covers, and buys energy to hold more when that pays
check('a 1 h battery: upward aFRR limited by stored energy, charging to hold more when it pays', co_1h and 0.5 - 1e-6 <= co_1h[5] <= 1 + 1e-9 and co_1h[4] + co_1h[0] >= 120 - 1e-6, co_1h)

# without perfect foresight: a perfect forecast gives back the perfect value; a wrong one never beats it
day = np.array([40.0] * 28 + [5.0] * 20 + [90.0] * 20 + [60.0] * 28)
perf = b.optimise_day(day, 2, b.PARAMS['wear'])
rl_same = b.realistic_da(day, day, 2, b.PARAMS['wear'])
check('realistic with the real prices as forecast = perfect', rl_same is not None and abs(rl_same - (perf[0] - b.PARAMS['wear'] * perf[1])) < 1e-6, (rl_same, perf))
rl_bad = b.realistic_da(day, np.roll(day, 16), 2, b.PARAMS['wear'])
check('realistic with a wrong forecast earns less than perfect', rl_bad is not None and rl_bad < perf[0] - b.PARAMS['wear'] * perf[1] - 1, (rl_bad, perf))
blocks = [500.0] * 6
co = b.cooptimise_day(day, blocks, 2, b.PARAMS['wear'])
rc = b.realistic_co(day, day, blocks, blocks, 2, b.PARAMS['wear'])
check('co-optimised realistic with exact forecasts = perfect', rc is not None and abs(rc[0] - (co[0] + co[1] + co[4] - b.PARAMS['wear'] * co[2])) < 1e-6, (rc, co))
rc0 = b.realistic_co(day, day, blocks, None, 2, b.PARAMS['wear'])
check('no FCR forecast: no FCR held, no FCR earned', rc0 is not None and abs(rc0[2]) < 1e-9, rc0)

# ── the revenue stack, optimal ex post (stack_day): synthetic days ──
W = b.PARAMS['wear']
net = lambda o: o['da'] + o['fcr'] + o['up'] + o['down'] + o['en'] - o['wear']   # noqa: E731
rng = np.random.default_rng(11)
okc = ge = same = 0
N = 12
for i in range(N):
    day = base + rng.normal(0, 30, 96)
    blocks = list(rng.uniform(0, 150, 6))
    n = 24 if i % 2 else 6                       # hourly products (France) and 4-hour blocks (Germany)
    af = {'up': list(rng.uniform(0, 60, n)), 'down': list(rng.uniform(0, 30, n))}
    h = (1, 2, 4)[i % 3]
    o = b.stack_day(day, blocks, af, h, W)
    s_ = b.stack_day(day, blocks, af, h, W, fix=b.SIMPLE)
    e, eta, pa = float(h), b.PARAMS['rte'] ** 0.5, 96 // n
    f, u, w = np.repeat(o['f'], 16), np.repeat(o['u'], pa), np.repeat(o['w'], pa)
    soc = o['soc']
    prev = np.concatenate([[0.5 * e], soc[:-1]])
    okc += (np.all(o['d'] + f + u <= 1 + 1e-7) and np.all(o['c'] + f + w <= 1 + 1e-7)                    # power
            and np.all(soc - (b.FCR_H * f + b.AFRR_H * u) / eta >= -1e-7) and np.all(soc + (b.FCR_H * f + b.AFRR_H * w) * eta <= e + 1e-7)   # energy kept, losses included
            and np.allclose(soc, prev + eta * o['c'] * b.DT - o['d'] * b.DT / eta, atol=1e-7)             # the state of charge follows
            and abs(soc[-1] - 0.5 * e) < 1e-7 and o['mwh'] <= b.PARAMS['max_cycles_day'] * e + 1e-7)      # start = end, cycles
    ge += s_ is not None and net(o) >= net(s_) - 1e-6
    da = b.optimise_day(day, h, W)
    o0 = b.stack_day(day, None, None, h, W)
    same += abs(net(o0) - (da[0] - W * da[1])) < 1e-6 and not o0['f'].any() and not o0['u'].any() and not o0['w'].any()
check('stack: power, energy kept for the reserves, state of charge and cycles respected', okc == N, okc)
check('stack: the optimum is never below the fixed split (50 / 25 / 25)', ge == N, ge)
check('stack: a day with day-ahead prices only = the day-ahead optimum', same == N, same)
s_ = b.stack_day(flat, [100.0] * 6, {'up': [10.0] * 24, 'down': [5.0] * 24}, 2, W, fix=b.SIMPLE)
check('stack, fixed split on flat prices: a quarter of FCR and a quarter of aFRR all day',
      s_ and abs(s_['fcr'] - 150) < 1e-6 and abs(s_['up'] + s_['down'] - 90) < 1e-6 and abs(s_['da']) < 1e-6, s_ and {k: s_[k] for k in ('da', 'fcr', 'up', 'down')})
# a 1 h battery cannot hold 1 MW of aFRR both ways (1 h of energy each way at the grid connection, losses included)
# u / eta of energy above empty and u x eta of room below full, so u = e / (1/eta + eta) each way
eta = b.PARAMS['rte'] ** 0.5
mid = {**b.PARAMS, 'soc_start': (1 / eta) / (1 / eta + eta)}   # the state of charge where both ways fit, no trade needed
ll = {**b.PARAMS, 'rte': 1.0, 'grid_withdrawal': 0.0, 'grid_injection': 0.0}   # lossless: the bounds are exact
o1 = b.stack_day(flat, None, {'up': [10.0] * 24, 'down': [10.0] * 24}, 1, 0.0, ll)
check('stack: 1 h of energy limits the aFRR held both ways to half the MW', o1 and abs(o1['up'] + o1['down'] - 240) < 1e-6, o1 and (o1['up'], o1['down']))
o2 = b.stack_day(flat, None, {'up': [10.0] * 24, 'down': [10.0] * 24}, 2, 0.0, ll)
o2l = b.stack_day(flat, None, {'up': [10.0] * 24, 'down': [10.0] * 24}, 2, W)
check('stack: 2 h of energy hold the whole MW both ways (lossless), a little less with losses', o2 and abs(o2['up'] + o2['down'] - 480) < 1e-6 and o2l and 460 < o2l['up'] + o2l['down'] < 480, o2 and (o2['up'], o2['down'], o2l['up'] + o2l['down']))
o2b = b.stack_day(flat, None, {'up': [10.0] * 24, 'down': [10.0] * 24}, 2, 0.0, ll, res_a=2.0)
check('stack: keeping 2 h per MW of aFRR halves what a 2 h battery holds', o2b and abs(o2b['up'] + o2b['down'] - 240) < 1e-6, o2b and (o2b['up'], o2b['down']))
# Germany: 27.5 min kept per MW of FCR each way (PQ conditions 3.1.5); a 0.5 h battery holds less FCR than with 15 min
fde = b.stack_day(flat, [100.0] * 6, None, 0.5, W, mid, res_h=b.RES_RULES['DE_LU']['fcr_h'])
ffr = b.stack_day(flat, [100.0] * 6, None, 0.5, W, mid, res_h=b.RES_RULES['FR']['fcr_h'])
fmax = lambda e, r: min(1.0, e / (r / eta + r * eta))   # noqa: E731
check('stack: the German FCR energy rule holds less FCR on a short battery than the French one',
      fde and ffr and np.allclose(fde['f'], fmax(0.5, 27.5 / 60), atol=1e-6) and np.allclose(ffr['f'], fmax(0.5, 0.25), atol=1e-6) and fmax(0.5, 27.5 / 60) < 0.6, fde and (fde['f'], ffr['f']))
check('zones: German storage pays no grid fee (§ 118 (6) EnWG), France keeps the TURPE assumption',
      b.zone_prm('DE_LU')['grid_withdrawal'] == 0 and b.zone_prm('FR')['grid_withdrawal'] == b.PARAMS['grid_withdrawal'] > 0, b.zone_prm('DE_LU'))
# hourly aFRR products: the MW follows the dear hour, not the block mean
hot = [0.0] * 24
hot[18] = 200.0
o3 = b.stack_day(flat, [100.0] * 6, {'up': hot, 'down': [0.0] * 24}, 2, W)
check('stack: an hourly aFRR price is taken for its hour only', o3 and abs(o3['up'] - 200) < 1e-6 and abs(o3['u'][18] - 1) < 1e-6, o3 and (o3['up'], o3['fcr']))
# aFRR activation energy: 20 % of the held MW called upward all day at 300 EUR/MWh empties the battery unless it recharges
act = [{'up': [0.2] * 96, 'down': [0.0] * 96, 'pu': [300.0] * 96, 'pd': [0.0] * 96}]
o4 = b.stack_day(flat, None, {'up': [10.0] * 6, 'down': [0.0] * 6}, 2, W, act=act)
eta = b.PARAMS['rte'] ** 0.5
called = o4['ue']
prev = np.concatenate([[1.0], o4['soc'][:-1]])
check('stack: activated energy leaves the battery and is paid at the energy price',
      o4 and np.allclose(o4['soc'], prev + eta * o4['c'] * b.DT - (o4['d'] * b.DT + called) / eta, atol=1e-7)
      and abs(o4['en'] - 300 * called.sum()) < 1e-6 and called.sum() > 1 and o4['mwh'] <= 4 + 1e-7 and o4['c'].sum() > 0, o4 and (o4['en'], o4['mwh']))
# a level that loses money (called upward at 1 EUR/MWh, below wear) is left: the MW is held at « never called »
bad = [{'up': [0.5] * 96, 'down': [0.0] * 96, 'pu': [1.0] * 96, 'pd': [0.0] * 96}]
o5 = b.stack_day(flat, None, {'up': [10.0] * 6, 'down': [0.0] * 6}, 2, W, act=bad)
o6 = b.stack_day(flat, None, {'up': [10.0] * 6, 'down': [0.0] * 6}, 2, W)
check('stack: a losing energy bid is not placed, the capacity is still held', o5 and abs(o5['en']) < 1e-6 and abs(o5['up'] - o6['up']) < 1e-6, o5 and (o5['en'], o5['up']))
# downward energy at a negative price: the battery is paid to charge, then sells on day-ahead only if it pays
neg = [{'up': [0.0] * 96, 'down': [0.25] * 96, 'pu': [0.0] * 96, 'pd': [-100.0] * 96}]
o7 = b.stack_day(flat, None, {'up': [0.0] * 6, 'down': [1.0] * 6}, 2, W, act=neg)
check('stack: downward energy at a negative price pays the battery and fills it', o7 and o7['en'] > 0 and abs(o7['en'] - (100 - b.PARAMS['grid_withdrawal']) * o7['we'].sum()) < 1e-6, o7 and (o7['en'], o7['we'].sum()))
s8 = b.stack_day(flat, [100.0] * 6, {'up': [10.0] * 6, 'down': [5.0] * 6}, 2, W, fix=b.SIMPLE, act=act)
o8 = b.stack_day(flat, [100.0] * 6, {'up': [10.0] * 6, 'down': [5.0] * 6}, 2, W, act=act)
check('stack with energy: the fixed split holds a quarter of aFRR each way and stays below the optimum',
      s8 and np.allclose(s8['u'], 0.25) and np.allclose(s8['w'], 0.25) and net(o8) >= net(s8) - 1e-6, s8 and (net(s8), net(o8)))

# ── the realistic stack (pub_plan / pub_energy / pub_day / stack_zone): the published method of the benchmark providers ──
from datetime import date, timedelta  # noqa: E402
rng = np.random.default_rng(7)
D0 = date(2026, 3, 1)
shape = 60 + 40 * np.sin(np.arange(96) / 96 * 2 * np.pi * 2)
P, INP, REL = {}, {}, {}
for i in range(40):
    d = (D0 + timedelta(days=i)).isoformat()
    P[d] = shape + rng.normal(0, 35, 96)
    acts = [{'up': list(np.clip(rng.uniform(-0.1, 0.4, 96), 0, 1)), 'down': list(np.clip(rng.uniform(-0.1, 0.4, 96), 0, 1)),
             'pu': list(P[d] + rng.uniform(0, 120, 96)), 'pd': list(P[d] - rng.uniform(0, 120, 96))} for _ in range(2)]
    INP[d] = (list(rng.uniform(20, 120, 6)), {'up': list(rng.uniform(0, 40, 24)), 'down': list(rng.uniform(0, 25, 24))}, acts)
    # the ISEA bid (day-ahead ± 50 % of |day-ahead|) is called less often than the ceiling's lowest bid level
    REL[d] = {'up': list(np.array(acts[0]['up']) * 0.5), 'down': list(np.array(acts[0]['down']) * 0.5), 'pu': acts[0]['pu'], 'pd': acts[0]['pd']}
tot = lambda r: r['da'] + r.get('id', 0) + r['fcr'] + r['up'] + r['down'] + r['en']   # noqa: E731
PF = b.zone_prm('FR')
ok_rule = {'fcr': True, 'sum': True, 'cyc': True, 'soc': True, 'acc': True, 'pow': True}
eta = b.PUB['rte'] ** 0.5
for d in sorted(P)[10:16]:
    fb, af, ac = INP[d]
    for h in (1, 2, 4):
        r = b.pub_day(P[d], fb, af, REL[d], h, W, PF, 'FR', d)
        pl, en = r['plan'], r['energy']
        ok_rule['fcr'] &= bool(np.all(pl['f'] <= 0.8 + 1e-6))
        cap = {1: 1.08, 2: 1.17, 4: 1.28}[h]
        ok_rule['sum'] &= bool(np.all(pl['U'] + pl['W'] <= cap * (1 - pl['F'] / 0.8) + 1e-6))
        ok_rule['cyc'] &= r['mwh'] <= 1.5 * h + 1e-6
        lo = (0.25 * pl['F'] + 1.25 * pl['U']) / eta
        hi = h - (0.25 * pl['F'] + 1.25 * pl['W']) * eta
        ok_rule['soc'] &= bool(np.all(en['s'] >= lo - 1e-5) and np.all(en['s'] <= hi + 1e-5)) and abs(en['s'][-1] - h / 2) < 1e-5 and r['fail'] < 1e-6
        # acceptance: energy only where PICASSO's price reached the bid, never more than that share of the free power
        net_ = pl['d'] - pl['c']
        ok_rule['acc'] &= bool(np.all(en['aU'] <= np.array(REL[d]['up']) * np.maximum(0, 1 - pl['F'] - net_) + 1e-6)
                               and np.all(en['aD'] <= np.array(REL[d]['down']) * np.maximum(0, 1 - pl['F'] + net_) + 1e-6))
        ok_rule['pow'] &= bool(np.all(net_ + en['xs'] - en['xb'] + pl['F'] + pl['U'] <= 1 + 1e-6)
                               and np.all(-net_ + en['xb'] - en['xs'] + pl['F'] + pl['W'] <= 1 + 1e-6))
check('realistic FR: FCR at most 80 % of the power (Modo §5.8, PQ 3.9)', ok_rule['fcr'])
check('realistic FR: aFRR up + down within 108/117/128 %, falling with FCR (Modo §5.4.2)', ok_rule['sum'])
check('realistic: at most 1.5 cycles a day, activation and intraday included (Modo §5.5)', ok_rule['cyc'])
check('realistic FR: state of charge keeps FCR 15 min and aFRR 1.25 h both ways, back to 50 % at midnight', ok_rule['soc'])
check('realistic: aFRR energy only when PICASSO reaches the ISEA bid, within the share × free power (Modo §5.6)', ok_rule['acc'])
check('realistic: intraday corrections never eat the capacity held', ok_rule['pow'])
# acceptance: a bid never called earns no energy, whatever its price
nocall = {'up': [0.0] * 96, 'down': [0.0] * 96, 'pu': [5000.0] * 96, 'pd': [-5000.0] * 96}
d = sorted(P)[12]
r = b.pub_day(P[d], INP[d][0], INP[d][1], nocall, 2, W, PF, 'FR', d)
check('realistic: a bid PICASSO never reaches is never paid', r and abs(r['en']) < 1e-9 and np.all(r['energy']['aU'] < 1e-12), r and r['en'])
# no energy bid at all: stage 3 changes nothing, the plan stays as decided
r = b.pub_day(P[d], INP[d][0], INP[d][1], None, 2, W, PF, 'FR', d)
check('realistic: without energy bids no intraday trade and no energy', r and abs(r['id']) < 1e-6 and abs(r['en']) < 1e-9, r and (r['id'], r['en']))
# before 28 Jan. 2026 the French aFRR hold falls from 2 h at :00 to 1.25 h at :45 (Modo §5.4.1)
check('realistic FR: aFRR hold 2 h → 1.25 h within the hour until 27 Jan. 2026, then 1.25 h',
      list(b.pub_hold('FR', '2026-01-10')[:4]) == [2.0, 1.75, 1.5, 1.25] and set(b.pub_hold('FR', '2026-02-10')) == {1.25})
# Germany: the aFRR capacity price is clipped at 50 EUR/MW/h (Modo §5.8), no combined cap, only discharge kept
PD = b.zone_prm('DE_LU')
hi_ = b.pub_plan(flat, None, {'up': [400.0] * 6, 'down': [0.0] * 6}, 2, PD, 'DE_LU', '2026-06-01')
check('realistic DE: aFRR capacity paid at most 50 EUR/MW/h', hi_ and abs(hi_['up'] - 50 * 24 * np.mean(hi_['u'])) < 1e-6 and hi_['up'] <= 50 * 24 + 1e-6, hi_ and hi_['up'])
dn_ = b.pub_plan(flat, None, {'up': [0.0] * 6, 'down': [10.0] * 6}, 1, PD, 'DE_LU', '2026-06-01')
check('realistic DE: room kept both ways (PQ conditions 2.7.1): 1 h of downward aFRR always fits above the state of charge',
      dn_ and bool(np.all(dn_['s'] <= 1 - (0.5 * dn_['F'] + 1.0 * dn_['W']) * eta + 1e-6)) and max(dn_['w']) > 0.5, dn_ and list(dn_['w']))
# realistic never above the ceiling, day by day here (same battery, ceiling at 1.5 cycles)
le = cnt = 0
for d in sorted(P)[10:22]:
    fb, af, ac = INP[d]
    for h in (1, 2, 4):
        r = b.pub_day(P[d], fb, af, REL[d], h, W, PF, 'FR', d)
        o = b.stack_day(P[d], fb, af, h, 0.0, PF, act=ac, cyc=1.5)
        cnt += 1
        le += r is not None and o is not None and tot(r) <= tot(o) + 1e-6
check('realistic: never above the ceiling (same day, same battery)', le == cnt, (le, cnt))
# no calibration factor: the code holds no 0.80 or capture rate, and no tuned bid margin
src_py = open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'scripts', 'bess_optim.py'), encoding='utf-8').read()
check('realistic: no tuned bid margin and no calibration factor in the code', 'ACT_MARGIN' not in src_py and 'calib' not in src_py.lower().replace('no calibration', ''), None)
# the yearly cycle budget of the ceiling: the cycles used never pass the budget's pro-rata
prm_b = {**b.PARAMS, 'cycles_year': 365 * 0.6}
z = b.stack_zone(P, INP, prm_b, first='2026-03-09', rel=REL)
okb = z is not None
for hk in ('1h', '2h', '4h'):
    if not okb:
        break
    run_ = np.cumsum(z[hk]['cyc'])
    okb &= bool(np.all(run_ <= 0.62 * np.arange(1, len(run_) + 1)))
    okb &= max(z[hk]['rcyc']) <= 1.5 + 0.01
check('cycle budget: the ceiling within the yearly pro-rata, the realistic battery within 1.5 a day', okb, z and {k: (sum(z[k]['cyc']), max(z[k]['rcyc']), len(z['days'])) for k in ('1h', '2h', '4h')})
check('cycle budget: a tight budget lowers the ceiling', z and b.stack_zone(P, INP, b.PARAMS, first='2026-03-09', rel=REL)['summary']['2h']['opt']['net'] >= z['summary']['2h']['opt']['net'], None)
# availability: a derate of power and energy (1 MW x A, h x A MWh) scales every market and the energy discharged by A
# exactly (the programmes are linear and homogeneous), so the summary's « x availability » is the physical derate
ok_av, worst = True, 0.0
for zn, prm_ in (('FR', PF), ('DE_LU', b.zone_prm('DE_LU'))):
    for d in sorted(P)[12:15]:
        fb, af, ac = INP[d]
        for h in (1, 2, 4):
            r1, ra = b.pub_day(P[d], fb, af, REL[d], h, W, prm_, zn, d), b.pub_day(P[d], fb, af, REL[d], h, W, prm_, zn, d, avail=0.97)
            for key in ('da', 'id', 'fcr', 'up', 'down', 'en', 'mwh'):
                gap = abs(ra[key] - 0.97 * r1[key])
                worst = max(worst, gap)
                ok_av &= gap <= 1e-4 * max(1.0, abs(r1[key]))
            ok_av &= abs(ra['cyc'] - r1['cyc']) < 1e-6 and ra['fail'] < 1e-6
check('availability: 97 % of the power and energy earns 97 % of every market and discharges 97 % of the MWh (FR, DE)', ok_av, worst)
za = b.stack_zone(P, INP, {**b.PARAMS, 'availability': 0.97}, first='2026-03-09', rel=REL)
z100 = b.stack_zone(P, INP, {**b.PARAMS, 'availability': 1.0}, first='2026-03-09', rel=REL)
ok_s = all(abs(za['summary'][k][sd]['gross'] - 0.97 * z100['summary'][k][sd]['gross']) <= 0.11
           and abs(za['summary'][k][sd]['wear'] - 0.97 * z100['summary'][k][sd]['wear']) <= 0.11
           and za['summary'][k][sd]['aux'] == z100['summary'][k][sd]['aux'] for k in ('1h', '2h', '4h') for sd in ('opt', 'real'))
check('availability: the summary scales gross and wear by the availability, the auxiliaries run all the time', ok_s and za['summary']['2h']['availability'] == 0.97, None)
check('availability: 97 % by default, the page offers 95 / 97 / 98 / 100 %', b.PARAMS['availability'] == 0.97
      and '[95, 97, 98, 100]' in open(os.path.join(os.path.dirname(__file__), '..', 'js', 'beta-bess-stack.js')).read(), None)
check('index: name, version, date and changelog stamped (bess_optim.INDEX)', b.INDEX['version'] == 'v1' and b.INDEX['changelog'][-1]['v'] == b.INDEX['version']
      and all(c.get('fr') and c.get('en') and c.get('date') for c in b.INDEX['changelog']), b.INDEX['version'])
# perfect foresight at step 1, stated: the plan of a day depends on that day's prices only (no forecast rule, owner's
# choice of 12 Dec. 2026): the same prices give the same plan whatever the days before were
d1, d0 = sorted(P)[14], sorted(P)[13]
pa = b.pub_plan(P[d1], INP[d1][0], INP[d1][1], 2, PF, 'FR', d1)
P_alt = dict(P)
P_alt[d0] = P[d0] * 3 - 200
pb = b.pub_plan(P_alt[d1], INP[d1][0], INP[d1][1], 2, PF, 'FR', d1)
check('index step 1: decided on the day\'s published prices (perfect foresight as in Modo §5.3), no other day used',
      abs(pa['da'] + pa['fcr'] + pa['up'] + pa['down'] - pb['da'] - pb['fcr'] - pb['up'] - pb['down']) < 1e-9 and 'foresight' in b.INDEX, None)
# auxiliaries and the optimiser's fee: net = gross - wear - aux - fee, each lowering it
z0 = b.stack_zone(P, INP, {**b.PARAMS, 'aux_kw_mwh': 0.0, 'fee': 0.0}, first='2026-03-09', rel=REL)
z1 = b.stack_zone(P, INP, {**b.PARAMS, 'aux_kw_mwh': 3.0, 'fee': 0.0}, first='2026-03-09', rel=REL)
z2 = b.stack_zone(P, INP, {**b.PARAMS, 'aux_kw_mwh': 3.0, 'fee': 0.1}, first='2026-03-09', rel=REL)
ok_af = True
for hk in ('1h', '2h', '4h'):
    for side in ('opt', 'real'):
        a0, a1, a2 = z0['summary'][hk][side], z1['summary'][hk][side], z2['summary'][hk][side]
        ok_af &= a0['net'] > a1['net'] > a2['net'] and a1['aux'] > 0 and abs(a2['fee'] - round(0.1 * a2['gross'], 1)) <= 0.11 \
            and abs(a2['net'] - (a2['gross'] - a2['wear'] - a2['aux'] - a2['fee'])) <= 0.25 and a0['gross'] == a2['gross']
check('auxiliaries and fee: each lowers the net, the gross stays the same', ok_af, z2 and z2['summary']['2h'])
check('realistic: the zone figure stays below the ceiling', all(z2['summary'][k]['real']['gross'] <= z2['summary'][k]['opt']['gross'] for k in ('1h', '2h', '4h')), z2 and {k: (z2['summary'][k]['real']['gross'], z2['summary'][k]['opt']['gross']) for k in ('1h', '2h', '4h')})
check('realistic: a day without the ISEA bid is left out', b.stack_zone(P, INP, b.PARAMS, first='2026-03-09', rel={k: v for k, v in REL.items() if k != '2026-03-20'})['n'] == z['n'] - 1, None)

# ── capacity mechanism: the certified share of a battery is the same on every page and follows RTE's new rules
# (0.55 battery coefficient × daily stock coefficient Kj: RTE parameter report 2026/2027, table 6) ──
import os, re  # noqa: E402,E401
KJ = {0.5: 0.17, 1: 0.33, 2: 0.58, 3: 0.75, 4: 0.86, 5: 0.94, 6: 1.0, 8: 1.0}
want = {h: round(0.55 * k + 1e-9, 2) for h, k in KJ.items()}
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = lambda f: open(os.path.join(root, 'js', f), encoding='utf-8').read()   # noqa: E731
m = re.search(r'const KJKH = \{([^}]*)\}', src('bess.js'))
calc = {float(k): float(v) for k, v in re.findall(r'([\d.]+):\s*([\d.]+)', m.group(1))} if m else {}
check('capacity: the calculator uses 0.55 × Kj for every duration', calc == want, (calc, want))
for f, name in (('beta-bess-stack.js', 'const KJKH = '), ('bess-boa.js', 'const kc = ')):
    m = re.search(re.escape(name) + r"\{ '1h': ([\d.]+), '2h': ([\d.]+), '4h': ([\d.]+) \}", src(f))
    check(f'capacity: {f} uses the same certified shares (1 h, 2 h, 4 h)', m and tuple(map(float, m.groups())) == (want[1], want[2], want[4]), m and m.groups())

print('FAILED' if fails else 'all bess optimiser checks pass')
sys.exit(1 if fails else 0)
