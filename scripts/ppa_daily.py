#!/usr/bin/env python3
"""PPA benchmark, every day: the site's own pricer (Tools › PPA pricer, js/tool-ppa.js) run on
the day's data with its default settings, for French solar and wind, and kept day after day.

The pricer is not copied in Python: the site is served locally and PKPpa.compute() is called in
a headless browser, exactly as tests/test_ppa_frozen.py does, so the benchmark is the price a
reader of the site sees that day. The series shows how the PPA price moves with the forwards,
the capture rates and the GO.

Writes data/history/ppa_benchmark.json:
  {"updated", "note", "days": {"2026-10-25": {"tenor": "2027-2028-2029",
     "solar": {"ppa", "build", "pct", "fpc", "wx", "eu", "blend", "blend4", "lo", "hi", "ref", "go", "imb"}, "wind": {…}}, …}}
  (€/MWh; ppa = the published price = blend4 from the switch day (before it: the capacity trend; days["def"] says
   which), build = capacity trend, pct = past discount (a reference only),
   fpc = forward shape, wx = weather simulation, eu = European price model (from 2026-10-28), int = integrated method (test, from 2026-10-29),
   blend = mean of build, fpc and wx, blend4 = the published price: since 2026-10-30 the scenario generator alone for solar
   (int), before the average of build, fpc, wx and eu weighted by the inverse of their past error for solar; equal weights for wind
   (data/history/ppa_weights.json; from 2026-10-28),
   lo / hi = the capacity trend's price at 10 % and 90 % of 10,000 simulated futures (P10–P90) whose capture drift is
             the measured spread of the published average's errors (since 28 Oct. 2026: tool-ppa.js o.mcBand), moved by
   ppa − build so the band sits around the published price,
   ref = forward baseload of the tenor, go = guarantee of origin, imb = imbalance,
   genLo / genHi = the generator's own P10–P90 (o.ppaGenLo / o.ppaGenHi; stored from 21 Nov. 2026, not published yet))
  Since 21 Nov. 2026 ppa is the generator's price (int) or nothing: a technology without it is not published that day
  (exit 1, so the job's e-mail on failure goes out); the reference methods may be missing (a warning only).

    python scripts/ppa_daily.py            # the day of the forwards priced (data/fr_market.json), overwritten if run again
    python scripts/ppa_daily.py --redefine
    python scripts/ppa_daily.py --recompute-all   (after a change of method: every day with the current model)
        once, on the switch day: every past day without blend4 is recomputed (that day's Cal settlements, today's
        model, flagged rebuilt), then every day's ppa = blend4 and its band moved with it, so the history reads one
        definition and the 7-day alerts see no false jump
    python scripts/ppa_daily.py --rebuild 365
        the past days without a run, rebuilt: same Cal contracts as today, each day's Cal settlements
        (data/history/fr_market_calchain.json), today's capture, imbalance and GO model; flagged "rebuilt"
"""
import functools
import http.server
import json
import os
import sys
import threading
from datetime import datetime
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'history', 'ppa_benchmark.json')
PORT = int(os.environ.get('PPA_DAILY_PORT', '8811'))
CASES = {'solar': {'tech': 'solar'}, 'wind': {'tech': 'wind'}}


def run(rebuild=None, sens=None, sens2=None):
    from playwright.sync_api import sync_playwright   # here, so the checks below import without a browser
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    got, errs = {}, []
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            p = b.new_page(viewport={'width': 1440, 'height': 900})
            p.on('pageerror', lambda e: errs.append(str(e)))
            p.goto(f'http://127.0.0.1:{PORT}/index.html#tools/ppa')
            p.wait_for_function('window.PKPpa && PKPpa.state', timeout=90000)
            p.wait_for_timeout(5000)
            # the blends (three model methods; four with the European model) and the P10–P90 band of the default one (its Monte Carlo)
            p.evaluate("""() => { window.extra = o => {
                const r = v => v == null || !isFinite(v) ? null : Math.round(v * 100) / 100;
                const m = [o.ppaBuild, o.ppaFpc, o.ppaWx].filter(v => v != null && isFinite(v));
                const m4 = [o.ppaBuild, o.ppaFpc, o.ppaWx, o.ppaEu].filter(v => v != null && isFinite(v));
                let lo = null, hi = null;
                const mcB = o.mcBand || o.mc;   // the band's futures: capture drift = the published average's measured spread
                if (mcB && mcB.Us && mcB.Us.length) {
                  const u = Float64Array.from(mcB.Us).sort(), q = a => u[Math.min(u.length - 1, Math.max(0, Math.round(a * (u.length - 1))))];
                  const adj = - o.refW * (o.add || 0) / 100 - o.imb + o.goW - o.margin;
                  lo = q(0.10) + adj; hi = q(0.90) + adj;
                }
                // the integrated method (test, not in the published price): since 30 Oct. 2026 the single scenario
                // generator (scripts/ppa_generator.py); 29 Oct. the anchored European model mix
                const it = o.ppaGen;
                return { wx: r(o.ppaWx), eu: r(o.ppaEu), int: r(it), blend: m.length ? r(m.reduce((a, b) => a + b, 0) / m.length) : null,
                         // the published average as the page computes it (the generator alone since 31 Oct. 2026); no longer
                         // conditioned on the four reference methods being there (PPA review, 21 Nov. 2026)
                         blend4: r(PKPpa.avg4Of ? PKPpa.avg4Of(o) : m4.length === 4 ? m4.reduce((a, b) => a + b, 0) / 4 : null), lo: r(lo), hi: r(hi),
                         // the generator's own P10-P90 (stored only: the published lo / hi stay the capacity trend's band for now)
                         genLo: r(o.ppaGenLo), genHi: r(o.ppaGenHi) };
              };
              // the Cal settlements the pricer read, {year: €/MWh}: each day's record says which session it priced (5 Dec. 2026)
              window.fwdOf = o => o.tenor && o.fwds ? Object.fromEntries(o.tenor.map((y, i) => [String(y), o.fwds[i]])) : null; }""")
            for name, over in CASES.items():
                got[name] = p.evaluate("""async over => {
                    const S = PKPpa.state, keep = {};
                    Object.keys(over).forEach(k => { keep[k] = S[k]; });
                    Object.assign(S, over);
                    const o = await PKPpa.compute();
                    Object.assign(S, keep);
                    const r = v => v == null || !isFinite(v) ? null : Math.round(v * 100) / 100;
                    return Object.assign(extra(o), { ppa: r(o.ppa), build: r(o.ppaBuild), pct: r(o.ppaPct), fpc: r(o.ppaFpc), ref: r(o.refP),
                             go: r(o.goP), imb: r(o.imb), tenor: (o.tenor || []).join('-'), fwd: fwdOf(o) });
                }""", over)
            if rebuild:
                got['rebuilt'] = p.evaluate("""async days => {
                    const S = PKPpa.state, out = {}, r = v => v == null || !isFinite(v) ? null : Math.round(v * 100) / 100;
                    for (const [d, fwd] of days) {
                      out[d] = {};
                      for (const tech of ['solar', 'wind']) {
                        const keep = { tech: S.tech, fwd: S.fwd };
                        S.tech = tech; S.fwd = fwd;
                        const o = await PKPpa.compute();
                        S.tech = keep.tech; S.fwd = keep.fwd;
                        out[d][tech] = Object.assign(extra(o), { ppa: r(o.ppa), build: r(o.ppaBuild), pct: r(o.ppaPct), fpc: r(o.ppaFpc), ref: r(o.refP), go: r(o.goP), imb: r(o.imb), fwd: fwdOf(o) });
                      }
                    }
                    return out;
                }""", rebuild)
            if sens:
                got['sens'] = p.evaluate(SENS_JS, sens)
                b0 = {t: got['sens'].get('base|' + t) for t in ('solar', 'wind')}
                if sens2 and all(b0.values()):
                    got['sens'].update(p.evaluate(SENS_JS, sens2(b0)))
            b.close()
    finally:
        srv.shutdown()
    return got, errs


def past_days(n, years, have):
    """[[day, {year: Cal settlement}]] for the last n days with every Cal of `years` quoted and no run yet"""
    with open(os.path.join(ROOT, 'data', 'history', 'fr_market_calchain.json')) as f:
        ch = json.load(f)['FR']['years']
    by = {str(y): dict(zip(ch[str(y)]['dates'], ch[str(y)]['values'])) for y in years if str(y) in ch}
    if len(by) < len(years):
        return []
    days = sorted(set.intersection(*[set(v) for v in by.values()]))[-n:]
    return [[d, {y: by[y][d] for y in by}] for d in days if d not in have]


NOTE = ('PowerKlock PPA benchmark: the price of the site\'s pricer, default settings (France, baseload pay-as-produced, '
        'output stopped and not paid strictly below 0 EUR/MWh, an hour at 0 is produced and paid 0, as the CRE\'s '
        'complément de rémunération), since 31 Oct. 2026 the scenario generator, run once a day on that day\'s forwards, '
        'capture rates and GO prices. EUR/MWh. Days flagged rebuilt: same Cal contracts, that day\'s Cal settlements, '
        'the current model.')


REFS = ('build', 'fpc', 'wx', 'eu')


def with_fwd(row):
    """the Cal settlements the pricer read ({year: EUR/MWh}, the same for both technologies) moved from each technology's
    record to the day's: the record then says which session it priced (5 Dec. 2026)"""
    f = None
    for t in ('solar', 'wind'):
        if isinstance(row.get(t), dict):
            f = row[t].pop('fwd', None) or f
    if f:
        row['fwd'] = {y: round(v, 2) for y, v in f.items() if v is not None}
    return row


def headline(x, tech='', day=''):
    """the published price = the scenario generator's (int, o.ppaGen); the capacity trend's P10-P90 band moved around it.
    Returns None when done, else what was missing: that technology's day must then not be published. Until 21 Nov. 2026
    (PPA review) a day without the 4-method average kept the capacity trend's price under the published label"""
    if not x or x.get('int') is None:
        return f'{tech} {day}: no scenario-generator price (int / o.ppaGen is null)'.strip()
    gone = [k for k in REFS if x.get(k) is None]
    if gone:
        # the reference methods may fail without blocking the published price, but it is said
        print(f'::warning::PPA benchmark {tech} {day}: reference method(s) without a price: {", ".join(gone)}')
    x['ppa'] = x['int']
    for k in ('lo', 'hi'):
        if x.get(k) is not None:
            x[k] = round(x[k] + x['int'] - x['build'], 2) if x.get('build') is not None else None
    return None


def forwards_day():
    """the Paris date of the forwards the pricer read (data/fr_market.json, or the Cal chain when newer, as js/tool-ppa.js D.fwdDate). The job runs at
    14:15 UTC but has started as late as 22:16 UTC, after midnight in Paris in summer: the run's own date then named the
    wrong session (PPA review, 21 Nov. 2026). None when the file gives no date"""
    try:
        with open(os.path.join(ROOT, 'data', 'fr_market.json')) as f:
            fc = json.load(f).get('forwardCurve') or []
        d = fc[0].get('date') if fc else None
        d = d[:10] if d and len(d) >= 10 else None
    except (OSError, ValueError, AttributeError):
        d = None
    # the pricer takes a Cal chain's close when it is newer than the snapshot's (js/tool-ppa.js, 22 Nov. 2026): same date
    try:
        with open(os.path.join(ROOT, 'data', 'history', 'fr_market_calchain.json')) as f:
            ch = json.load(f)['FR']['years']
        last = max((v['dates'][-1] for v in ch.values() if v.get('dates')), default=None)
        if last and (d is None or last > d):
            d = last
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return d


def recompute_all():
    """after a change of method: every day of the history recomputed with that day's Cal settlements and the current
    model (flagged rebuilt), so the series reads one definition; days without a settlement of each Cal keep theirs"""
    with open(OUT) as f:
        j = json.load(f)
    with open(os.path.join(ROOT, 'data', 'history', 'fr_market_calchain.json')) as f:
        ch = json.load(f)['FR']['years']
    days = []
    for d, v in sorted(j['days'].items()):
        ys = v.get('tenor', '').split('-')
        last = {}
        for y in ys:
            if y in ch:
                ok = [(t, x) for t, x in zip(ch[y]['dates'], ch[y]['values']) if t <= d and x is not None]
                if ok:
                    last[y] = ok[-1][1]
        if ys and len(last) == len(ys):
            days.append([d, last])
    print('recomputing', len(days), 'of', len(j['days']), 'days')
    got, errs = run(days)
    missing = []
    for d, v in (got.get('rebuilt') or {}).items():
        miss = [m for t in ('solar', 'wind') for m in [headline(v.get(t), t, d)] if m]
        if miss:
            missing += miss          # that day keeps its record as it was
            continue
        j['days'][d].update(with_fwd({'rebuilt': True, 'solar': v['solar'], 'wind': v['wind'], 'def': 'blend4'}))
    j['note'] = NOTE
    with open(OUT, 'w') as f:
        json.dump(j, f, separators=(',', ':'))
    print('recomputed', len(got.get('rebuilt') or {}), 'days · JS errors:', len(errs))
    for m in missing:
        print('::error::PPA benchmark not recomputed:', m)
    return 1 if missing else 0


def redefine():
    """the switch day: one definition over the whole history (see the module's docstring)"""
    with open(OUT) as f:
        j = json.load(f)
    todo = [d for d, v in j['days'].items() if any((v.get(t) or {}).get('blend4') is None for t in ('solar', 'wind'))]
    with open(os.path.join(ROOT, 'data', 'history', 'fr_market_calchain.json')) as f:
        ch = json.load(f)['FR']['years']
    days = []
    for d in todo:
        ys = j['days'][d].get('tenor', '').split('-')
        # each Cal's last settlement on or before the day (a weekend run has none of its own)
        last = {}
        for y in ys:
            if y in ch:
                ok = [(t, v) for t, v in zip(ch[y]['dates'], ch[y]['values']) if t <= d and v is not None]
                if ok:
                    last[y] = ok[-1][1]
        if len(last) == len(ys):
            days.append([d, last])
    print('recomputing', len(days), 'of', len(todo), 'days without the 4-method average')
    got, errs = run(days) if days else ({}, [])
    for d, v in (got.get('rebuilt') or {}).items():
        j['days'][d].update(with_fwd({'rebuilt': True, 'solar': v['solar'], 'wind': v['wind']}))
    for d, v in j['days'].items():
        if v.get('def') == 'blend4':
            continue
        for t in ('solar', 'wind'):
            headline(v.get(t))
        if all((v.get(t) or {}).get('blend4') is not None for t in ('solar', 'wind')):
            v['def'] = 'blend4'
    left = [d for d, v in j['days'].items() if v.get('def') != 'blend4']
    j['note'] = NOTE
    j['switch'] = datetime.now(ZoneInfo('Europe/Paris')).date().isoformat()
    with open(OUT, 'w') as f:
        json.dump(j, f, separators=(',', ':'))
    print('switched; days still on the old definition (no Cal settlement that day):', left[:10], len(left), '· JS errors:', len(errs))
    return 0


# ── each record on the forwards of its own date (5 Dec. 2026) ──
# From 2 to 21 Nov. 2026 the job stamped its record with the day it ran while the pricer read the Cal settlements of an
# earlier session (data/fr_market.json holds the previous session until the next morning): the record of 4 Nov. priced
# the close of 3 Nov. forwards_day() fixed the stamp on 21 Nov.; the records already written were recomputed on 5 Dec.
def sessions_of(chain, years):
    """the Cal settlements of `years` by session date, only the sessions where every one of them is quoted"""
    by = {y: {d: v for d, v in zip(chain[y]['dates'], chain[y]['values']) if v is not None} for y in years if y in chain}
    if len(by) < len(years):
        return [], {}
    return sorted(set.intersection(*[set(v) for v in by.values()])), by


def _solve3(a, b):
    """3 × 3 linear system, Gauss with partial pivoting (the checks need no numpy)"""
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for c in range(3):
        k = max(range(c, 3), key=lambda r: abs(m[r][c]))
        m[c], m[k] = m[k], m[c]
        if abs(m[c][c]) < 1e-12:
            return None
        for r in range(3):
            if r != c:
                f = m[r][c] / m[c][c]
                m[r] = [x - f * y for x, y in zip(m[r], m[c])]
    return [m[i][3] / m[i][i] for i in range(3)]


def stale_rows(bench, chain):
    """the records whose forwards are not those of their date: [(day, its session, the session it read)].
    The session of a day is the last one on or before it (a weekend prices Friday's close). A record that stores its
    forwards ('fwd', since 5 Dec. 2026) is compared Cal by Cal; an older one by its forward baseload 'ref' = Σ weight ×
    Cal, the weights (each year's production share, near constant) fitted on the records themselves, twice (the second
    fit without the records more than 0.1 EUR/MWh off). A record is stale when an earlier session fits it better than its
    own by more than 0.05 EUR/MWh (a snapshot taken during the session, as on 20 Nov., stays with its own date)."""
    out = {}
    for tenor in sorted({v.get('tenor', '') for v in bench['days'].values()}):
        ys = tenor.split('-')
        sess, by = sessions_of(chain, ys)
        if len(ys) != 3 or len(sess) < 6:
            continue
        rows = []
        for d, v in sorted(bench['days'].items()):
            past = [x for x in sess if x <= d]
            # a record dated after the chain's last session waits for it (the snapshot of fr_market.json may be newer)
            if v.get('tenor') == tenor and len(past) >= 6 and d <= sess[-1]:
                rows.append((d, v, past[-1], past[-6:-1]))

        def cal(s):
            return [by[y][s] for y in ys]
        for tech in ('solar', 'wind'):
            pts = [(cal(own), v[tech]['ref']) for d, v, own, _ in rows if 'fwd' not in v and (v.get(tech) or {}).get('ref') is not None]
            w = None
            for _ in range(2):
                if len(pts) < 6:
                    break
                w = _solve3([[sum(x[i] * x[j] for x, _ in pts) for j in range(3)] for i in range(3)], [sum(x[i] * r for x, r in pts) for i in range(3)])
                if not w:
                    break
                pts = [(x, r) for x, r in pts if abs(sum(a * b for a, b in zip(w, x)) - r) <= 0.1] or pts
            for d, v, own, before in rows:
                if 'fwd' in v:
                    f = [v['fwd'].get(y) for y in ys]
                    if None in f:
                        continue
                    err = lambda s: sum(abs(a - b) for a, b in zip(f, cal(s)))
                else:
                    r = (v.get(tech) or {}).get('ref')
                    if r is None or not w:
                        continue
                    err = lambda s: abs(sum(a * b for a, b in zip(w, cal(s))) - r)
                best = min(before, key=err)
                if err(own) > 0.05 and err(best) < err(own) and d not in out:
                    out[d] = (d, own, best)
    return sorted(out.values())


def fix_stale():
    """the stale records recomputed on the Cal settlements of their own session with the current model (flagged rebuilt,
    as every recomputed day); what they said before is kept in their 'fixed' field"""
    with open(OUT) as f:
        j = json.load(f)
    with open(os.path.join(ROOT, 'data', 'history', 'fr_market_calchain.json')) as f:
        ch = json.load(f)['FR']['years']
    bad = stale_rows(j, ch)
    if not bad:
        print('every record is on the forwards of its own date')
        return 0
    days = []
    for d, own, read in bad:
        ys = j['days'][d]['tenor'].split('-')
        by = sessions_of(ch, ys)[1]
        days.append([d, {y: by[y][own] for y in ys}])
        print(d, 'read the session of', read, '→ recomputed on that of', own, days[-1][1])
    got, errs = run(days)
    today = datetime.now(ZoneInfo('Europe/Paris')).date().isoformat()
    missing = []
    for d, own, read in bad:
        v = (got.get('rebuilt') or {}).get(d) or {}
        miss = [m for t in ('solar', 'wind') for m in [headline(v.get(t), t, d)] if m]
        if miss:
            missing += miss
            continue
        old = j['days'][d]
        was = {'on': today, 'read': read, 'session': own,
               'why': 'forwards of an earlier session (record stamped with the run day; stamp fixed on 21 Nov. 2026)',
               'solar': {k: old['solar'].get(k) for k in ('ppa', 'ref', 'lo', 'hi')}, 'wind': {k: old['wind'].get(k) for k in ('ppa', 'ref', 'lo', 'hi')}}
        j['days'][d] = with_fwd({'tenor': old['tenor'], 'rebuilt': True, 'def': 'blend4', 'solar': v['solar'], 'wind': v['wind'], 'fixed': was})
        print(d, 'solar', was['solar']['ppa'], '→', v['solar']['ppa'], '· wind', was['wind']['ppa'], '→', v['wind']['ppa'])
    with open(OUT, 'w') as f:
        json.dump(j, f, separators=(',', ':'))
    print('JS errors:', len(errs))
    for m in missing:
        print('::error::PPA benchmark record not recomputed:', m)
    return 1 if missing else 0


# ── Renewables › PPA benchmark: what the price becomes when one input moves (5 Dec. 2026) ──
# The pricer itself (PKPpa.compute, default settings) run again with ONE input changed: the Cal forwards, the tenor,
# the risk the buyer accepts, the imbalance cost, the GO value, the hedge ratio; and, for the page's bridge, the price
# of each window's first day recomputed with today's model on that day's Cal settlements. About 70 runs of 2–4 s each:
# too heavy for a reader's browser, so the job writes them once a day to data/history/ppa_sensitivity.json.
SENS = os.path.join(ROOT, 'data', 'history', 'ppa_sensitivity.json')
SENS_JS = """async list => {
    const S = PKPpa.state, out = {}, r = v => v == null || !isFinite(v) ? null : Math.round(v * 1000) / 1000;
    for (const [key, tech, over] of list) {
      const keep = {}; ['tech', ...Object.keys(over)].forEach(k => { keep[k] = S[k]; });
      S.tech = tech; Object.assign(S, over);
      let o = null; try { o = await PKPpa.compute(); } catch (e) { o = null; }
      Object.assign(S, keep);
      if (!o || o.ppaGen == null) { out[key + '|' + tech] = null; continue; }
      out[key + '|' + tech] = { ppa: r(o.ppaGen), fair: r(o.genFair), prem: r(o.premiumGen), refW: r(o.refW), go: r(o.goW), imb: r(o.imb), margin: r(o.margin),
        hedge: o.hedgeUsed, liq: r(o.liqRisk), lo: r(o.ppaGenLo), hi: r(o.ppaGenHi),
        years: (o.years || []).map((y, i) => ({ y: y.y, wt: r(y.wt), fwd: r(y.fwd), cap: r(o.gen && o.gen[i] && o.gen[i].capture), prof: r(o.gen && o.gen[i] && o.gen[i].prof) })) };
    }
    return out;
}"""
SENS_POINTS = {'fwd': [-20, -15, -10, -5, 5, 10, 15, 20], 'alpha': [10, 15, 20, 30, 35, 40], 'imb': [-2, -1, 1, 2], 'go': [-2, -1, 1, 2],
               'hedge': [0, 20, 40, 60, 80, 100]}
BRIDGE_WINDOWS = (('7', 7), ('30', 30), ('since', '2026-11-02'), ('365', 365))   # 'since': the first daily run of the generator


def sensitivities():
    """writes data/history/ppa_sensitivity.json (see SENS above) for the day of the forwards priced"""
    from datetime import date, timedelta
    with open(OUT) as f:
        bench = json.load(f)
    with open(os.path.join(ROOT, 'data', 'history', 'fr_market_calchain.json')) as f:
        ch = json.load(f)['FR']['years']
    techs = ('solar', 'wind')
    ks = sorted(bench['days'])
    day = forwards_day() or ks[-1]
    last = max(d for d in ks if d <= day)
    years = bench['days'][last]['tenor'].split('-')
    sess, by = sessions_of(ch, years)
    scen = [['base', t, {}] for t in techs]
    for t in techs:
        for k in SENS_POINTS['alpha']:
            scen.append([f'alpha{k}', t, {'alpha': k}])
        for k in SENS_POINTS['hedge']:
            scen.append([f'hedge{k}', t, {'hedgePct': k}])
        for k in range(1, 6):
            if int(years[0]) + k - 1 != int(years[-1]):
                scen.append([f'tenor{k}', t, {'tenorEnd': int(years[0]) + k - 1}])
    # the bridge: the first day of each window, today's model, that day's Cal settlements
    bridge = {}
    for key, w in BRIDGE_WINDOWS:
        d0 = [d for d in ks if d >= w][:1] if isinstance(w, str) else [d for d in ks if d <= (date.fromisoformat(last) - timedelta(days=w)).isoformat()][-1:]
        s0 = [x for x in sess if d0 and x <= d0[0]]
        if not s0:
            continue
        f0 = {y: by[y][s0[-1]] for y in years}
        bridge[key] = {'d0': d0[0], 'session': s0[-1], 'fwd': f0}
        for t in techs:
            scen.append([f'bridge{key}', t, {'fwd': f0}])
    # the moves around today's inputs need today's base: second call on the same page (the pricer's data loaded once)
    got, errs = run(sens=scen, sens2=lambda b0: [
        *([f'fwd{k}', t, {'fwd': {str(y['y']): round(y['fwd'] * (1 + k / 100), 4) for y in b0[t]['years']}}] for t in techs for k in SENS_POINTS['fwd']),
        *([f'imb{k}', t, {'imb': round(b0[t]['imb'] + k, 4)}] for t in techs for k in SENS_POINTS['imb']),
        *([f'go{k}', t, {'go': round(b0[t]['go'] + k, 4)}] for t in techs for k in SENS_POINTS['go'])])
    res = got.get('sens') or {}
    if any(res.get('base|' + t) is None for t in techs):
        print('::error::PPA sensitivity: no base price', errs[:3])
        return 1
    b0 = {t: res['base|' + t] for t in techs}

    def short(x):
        return None if x is None else {k: x.get(k) for k in ('ppa', 'refW', 'prem', 'fair', 'hedge', 'liq')}
    pts = {name: {str(k): {t: short(res.get(f'{name}{k}|{t}')) for t in techs} for k in ks_} for name, ks_ in SENS_POINTS.items()}
    pts['tenor'] = {str(int(years[0]) + k - 1): {t: short(res.get(f'tenor{k}|{t}')) for t in techs} for k in range(1, 6) if int(years[0]) + k - 1 != int(years[-1])}
    for key in bridge:
        for t in techs:
            bridge[key][t] = short(res.get(f'bridge{key}|{t}'))
    # the capture at the generator's quantiles (data/history/ppa_forecast.json › generator.band), the rest of the price
    # unchanged, as js/tool-ppa.js computes o.ppaGenLo / o.ppaGenHi (P10 / P90)
    with open(os.path.join(ROOT, 'data', 'history', 'ppa_forecast.json')) as f:
        band = json.load(f)['generator']['band']
    cap = {}
    for t in techs:
        B, b, q = band[t], b0[t], {}
        for k in ('p10', 'p25', 'p75', 'p90'):
            try:
                q[k] = round(b['ppa'] - b['fair'] + sum(y['wt'] * y['fwd'] * y['cap'] * B[str(y['y'])][k] / B[str(y['y'])]['p50'] for y in b['years']), 3)
            except (KeyError, TypeError, ZeroDivisionError):
                q[k] = None
        cap[t] = q
    out = {'updated': datetime.now(ZoneInfo('UTC')).strftime('%Y-%m-%dT%H:%M:%SZ'), 'day': last, 'tenor': '-'.join(years),
           'note': ('PowerKlock PPA benchmark, what the price becomes when one input moves: the site\'s pricer (PKPpa.compute, '
                    'default settings, scenario generator) run again with one input changed, EUR/MWh (scripts/ppa_daily.py --sens). '
                    'bridge: the first day of each window recomputed with the current model on its own Cal settlements.'),
           'base': b0, 'points': pts, 'capture': cap, 'bridge': bridge}
    with open(SENS, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    nulls = [k for k, v in res.items() if v is None]
    print('sensitivity written for', last, '· runs', len(res), '· without a price', nulls[:6], '· JS errors', len(errs))
    return 1 if nulls else 0


def main():
    rebuild = None
    if '--rebuild' in sys.argv:
        n = int(sys.argv[sys.argv.index('--rebuild') + 1])
        try:
            with open(OUT) as f:
                have = json.load(f).get('days', {})
        except (OSError, ValueError):
            have = {}
        have = {d for d, v in have.items() if not v.get('rebuilt')}
        tenor = [2027, 2028, 2029]
        last = max(have) if have else None
        if last:
            with open(OUT) as f:
                tenor = [int(y) for y in json.load(f)['days'][last]['tenor'].split('-')]
        rebuild = past_days(n, tenor, have)
        print('rebuilding', len(rebuild), 'days')
    if '--redefine' in sys.argv:
        return redefine()
    if '--recompute-all' in sys.argv:
        return recompute_all()
    if '--fix-forwards' in sys.argv:
        return fix_stale()
    if '--sens' in sys.argv:
        return sensitivities()
    got, errs = run(rebuild)
    day = forwards_day()
    if not day:
        day = datetime.now(ZoneInfo('Europe/Paris')).date().isoformat()
        print('::warning::data/fr_market.json gives no forward date: the record is stamped with the run date', day)
    # a technology without the generator's price is not published that day under another method: its record stays as it
    # was (a new day is written only when both technologies have their price, as the readers expect both), and the job
    # fails at the end so the e-mail on failure goes out
    missing = []
    ok = {}
    for k in ('solar', 'wind'):
        m = headline(got.get(k), k, day)
        ok[k] = m is None
        if m:
            missing.append(m)
    if not any(ok.values()):
        print('pricer gave no published price', {k: {x: (got.get(k) or {}).get(x) for x in ('int', 'blend4', 'build')} for k in ('solar', 'wind')}, errs[:3])
        for m in missing:
            print('::error::PPA benchmark not published:', m)
        return 1
    try:
        with open(OUT) as f:
            j = json.load(f)
    except (OSError, ValueError):
        j = {'days': {}}
    tenor = (got.get('solar') or {}).pop('tenor', '') or (got.get('wind') or {}).pop('tenor', '')
    (got.get('wind') or {}).pop('tenor', None)
    if all(ok.values()):
        j['days'][day] = with_fwd({'tenor': tenor, 'def': 'blend4', 'solar': got['solar'], 'wind': got['wind']})
    elif day in j['days']:
        # a run again on a day already published: only the technology that has its price is refreshed
        j['days'][day].update(with_fwd({k: got[k] for k in ok if ok[k]}))
    for d, v in (got.get('rebuilt') or {}).items():
        miss = [m for t in ('solar', 'wind') for m in [headline(v.get(t), t, d)] if m]
        if miss:
            missing += miss
        elif d != day:
            j['days'][d] = with_fwd({'tenor': tenor, 'rebuilt': True, 'def': 'blend4', 'solar': v['solar'], 'wind': v['wind']})
    j['days'] = dict(sorted(j['days'].items()))
    j['updated'] = datetime.now(ZoneInfo('UTC')).strftime('%Y-%m-%dT%H:%M:%SZ')
    j['note'] = NOTE
    with open(OUT, 'w') as f:
        json.dump(j, f, separators=(',', ':'))
    print(day, tenor, 'solar', (got.get('solar') or {}).get('ppa'), 'wind', (got.get('wind') or {}).get('ppa'), '· JS errors:', len(errs))
    for m in missing:
        print('::error::PPA benchmark not published:', m)
    return 1 if missing else 0


if __name__ == '__main__':
    sys.exit(main())
