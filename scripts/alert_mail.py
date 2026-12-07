#!/usr/bin/env python3
"""The alert e-mail and notification, laid out (mockups approved by the owner, 5 Dec. 2026).

scripts/alerts.py finds the alerts; this module turns each one into:
  - a card: the user's rule, what happened, the figure in large type, the gap to the threshold (the main
    information, in text, so it shows even with images blocked and in the inbox preview),
  - its context below: the recent history as a chart (PNG attached to the mail, cid:, nothing loaded from the
    web) and four figures, each with its unit,
  - a push title and body carrying the figure itself.
Dark mail in the logo's yellow; rises in red, falls in green, as on the site. In French, like the morning e-mail.

    python scripts/alert_mail.py   write a preview of each kind to /tmp/alert_mail_preview (nothing sent)
"""
import io
import json
import os
from datetime import date, datetime, timedelta
from html import escape as esc
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
SITE = 'https://powerklock.com/'
PARIS = ZoneInfo('Europe/Paris')

BG, CARD, BAR, MUTED, SOFT = '#0B0B0B', '#161616', '#2B2B2B', '#8A8A8A', '#CFCFCF'
ACCENT = '#FEFD93'          # the logo's yellow
UP, DOWN = '#FF8A80', '#7FD1B9'
MONO = "'JetBrains Mono',Menlo,Consolas,'Courier New',monospace"
SANS = 'Inter,-apple-system,Segoe UI,Roboto,Arial,sans-serif'

JOURS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.']
MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
ZONE_FR = {'FR': 'France', 'DE': 'Allemagne', 'BE': 'Belgique', 'NL': 'Pays-Bas', 'ES': 'Espagne', 'IT': 'Italie',
           'CH': 'Suisse', 'AT': 'Autriche', 'PT': 'Portugal', 'UK': 'Royaume-Uni', 'GB': 'Royaume-Uni', 'PL': 'Pologne'}
CAL_FR = {'FR': 'France', 'DE': 'Allemagne', 'NL': 'Pays-Bas', 'UK': 'Royaume-Uni'}


# ── formatting ──────────────────────────────────────────────────────────────────────────────────────────────
def num(v, dec=2, sign=False):
    """French number: comma, narrow no-break space for thousands, sign when asked"""
    s = f'{v:+,.{dec}f}' if sign else f'{v:,.{dec}f}'
    return s.replace(',', ' ').replace('.', ',').replace('-', '−')


def hours(h):
    return num(h, 2 if h % 1 and (h * 4) % 2 else (1 if h % 1 else 0))


def short_day(d):
    return f'{JOURS[d.weekday()]} {d.day} {MOIS[d.month - 1]}'


def when(d, today):
    if d == today:
        return "aujourd'hui"
    if d == today + timedelta(days=1):
        return 'demain'
    return 'le ' + short_day(d)


def when_day(d, today):
    """« demain, dim. 6 déc. », or only « le lun. 23 nov. » when the day is further"""
    w = when(d, today)
    return w if w.startswith('le ') else f'{w}, {short_day(d)}'


def _load(*p):
    try:
        with open(os.path.join(DATA, *p)) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _zone_day(d, z):
    return ((_load('history', 'daily', d.isoformat() + '.json') or {}).get('zones') or {}).get(z) or {}


def zone_history(z, end, n, field):
    """[(day, value)] of a zone's daily field (avg, negH, min) for the n days ending at `end`, missing days left out"""
    out = []
    for i in range(n - 1, -1, -1):
        d = end - timedelta(days=i)
        v = _zone_day(d, z).get(field)
        if v is not None:
            out.append((d, v))
    return out


def record_run(series, v, high):
    """how many points back the series last went beyond v (« plus haut depuis N »), None when never in the series"""
    for i, x in enumerate(reversed(series)):
        if (x >= v if high else x <= v):
            return i + 1
    return None


def cal_series(chain, country, n):
    """(dates, values) of the rolling Cal+n of a country, gaps removed (the same reading as scripts/alerts.py)"""
    s = ((chain.get(country) or {}).get('rolling') or {}).get(f'Cal+{n}') or {}
    pts = [(d, v) for d, v in zip(s.get('dates') or [], s.get('values') or []) if v is not None]
    return [d for d, _ in pts], [v for _, v in pts]


def run_text(run, unit):
    """« depuis N jours » only when it means something: the day before was already beyond, not a record"""
    if run is None:
        return "plus d'un an"
    return f'{run} {unit}' if run > 2 else None


# ── chart ───────────────────────────────────────────────────────────────────────────────────────────────────
def chart_png(values, labels, threshold=None, unit='€/MWh', direction='up', kind='bar'):
    """the context chart as PNG bytes (1120 × 390 px, shown 560 px wide)"""
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    hl = ACCENT if direction == 'up' else DOWN
    fig = plt.figure(figsize=(5.6, 1.95), dpi=200)
    fig.patch.set_facecolor(BG)
    ax = fig.add_axes([0.01, 0.14, 0.98, 0.84])
    ax.set_facecolor(BG)
    n = len(values)
    x = list(range(n))
    font = 'DejaVu Sans Mono'
    if kind == 'line':
        ax.plot(x[:-1], values[:-1], color='#777777', linewidth=1.6)
        ax.plot(x[-2:], values[-2:], color=hl, linewidth=2.4)
        ax.scatter([x[-1]], [values[-1]], color=hl, s=28, zorder=3)
        vals = values + ([threshold] if threshold is not None else [])
        lo, hi = min(vals), max(vals)
        pad = (hi - lo) * 0.18 or 1
        ax.set_ylim(lo - pad, hi + pad)
    else:
        ax.bar(x, values, width=0.82, color=[BAR] * (n - 1) + [hl], zorder=2)
        lo = min(0, min(values), threshold if threshold is not None else 0)
        hi = max(0, max(values), threshold if threshold is not None else 0)
        pad = (hi - lo) * 0.10 or 1
        ax.set_ylim(lo - (pad if lo < 0 else 0), hi + pad)
        ax.axhline(0, color='#2A2A2A', linewidth=1, zorder=1)
    if threshold is not None:
        ax.axhline(threshold, color=MUTED, linewidth=1, linestyle=(0, (4, 4)), zorder=4)
        ax.text(-0.4, threshold, f' seuil {num(threshold, 2 if abs(threshold) < 10 and threshold % 1 else 0)} {unit} ',
                color=SOFT, fontsize=6.5, fontfamily=font, va='bottom', ha='left', zorder=5,
                bbox=dict(facecolor=BG, edgecolor='none', pad=1.5))
    ax.set_xlim(-0.6, n - 0.4)
    for s in ax.spines.values():
        s.set_visible(False)
    ax.set_xticks([])
    ax.set_yticks([])
    fig.text(0.01, 0.02, labels[0], color='#666666', fontsize=6.5, fontfamily=font, ha='left')
    fig.text(0.99, 0.02, labels[1], color='#666666', fontsize=6.5, fontfamily=font, ha='right')
    buf = io.BytesIO()
    fig.savefig(buf, format='png', facecolor=BG, dpi=200)
    plt.close(fig)
    return buf.getvalue()


# ── one alert → its content ─────────────────────────────────────────────────────────────────────────────────
def arrow(v):
    return '▲' if v > 0 else ('▼' if v < 0 else '=')


def tone(v):
    return UP if v > 0 else (DOWN if v < 0 else None)


def describe(r, d, z, today):
    """the card of one alert: dict(tag, rule, headline, value, unit, dir, gap, ctx, chart, kpis, cta, push_title,
    push_body); None when its data is missing (the plain text line is then used)"""
    k, thr, p = r['kind'], r.get('threshold'), r.get('params') or {}
    w = when(d, today)
    if k in ('base_above', 'base_below'):
        hist = zone_history(z, d, 14, 'avg')
        if not hist or hist[-1][0] != d:
            return None
        v = hist[-1][1]
        up = k == 'base_above'
        longer = [x for _, x in zone_history(z, d - timedelta(days=1), 365, 'avg')]
        run = record_run(longer, v, up)
        prev = hist[-2][1] if len(hist) > 1 and hist[-2][0] == d - timedelta(days=1) else None
        wk = [x for dd, x in hist if d - timedelta(days=7) <= dd < d]
        m30 = [x for _, x in zone_history(z, d, 30, 'avg')]
        rt = run_text(run, 'jours')
        avg30 = sum(m30) / len(m30) if m30 else None
        kp = [('vs veille', f'{arrow(v - prev)} {num(v - prev, 1, True)} €/MWh', tone(v - prev)) if prev is not None else ('vs veille', 'n.d.', None),
              ('vs moy. 7 j', f'{arrow(v - sum(wk) / len(wk))} {num((v / (sum(wk) / len(wk)) - 1) * 100, 0, True)} %', tone(v - sum(wk) / len(wk)))
              if wk and sum(wk) else ('vs moy. 7 j', 'n.d.', None),
              ((('Plus haut' if up else 'Plus bas') + ' depuis', rt, None) if rt else ('Moy. 30 j', f'{num(avg30)} €/MWh' if avg30 is not None else 'n.d.', None)),
              (('Jours > seuil' if up else 'Jours < seuil') + ' (30 j)', str(sum(1 for x in m30 if (x > thr if up else x < thr))), None)]
        zn = ZONE_FR.get(z, z)
        return dict(tag='PRIX DA', rule=f'Baseload {z} {">" if up else "<"} {num(thr, 0 if thr % 1 == 0 else 2)} €/MWh',
                    headline=f'Seuil {"dépassé" if up else "franchi à la baisse"} {when_day(d, today)}', value=num(v), unit='€/MWh',
                    dir='up' if up else 'down', gap=f'{num(abs(v - thr))} €/MWh {"au-dessus" if up else "au-dessous"} du seuil',
                    ctx=f'BASELOAD {zn.upper()} (€/MWh), 14 DERNIERS JOURS',
                    chart=dict(values=[x for _, x in hist], labels=(short_day(hist[0][0]).upper(), w.removeprefix('le ').upper()), threshold=thr, unit='€/MWh',
                               direction='up' if up else 'down'),
                    alt=f'Baseload {zn} sur 14 jours : {num(min(x for _, x in hist), 0)} à {num(max(x for _, x in hist), 0)} €/MWh, {w} {num(v)} €/MWh',
                    kpis=kp, cta=('Voir les prix', SITE),
                    push_title=f'{z} {w} · {num(v)} €/MWh {"▲" if up else "▼"}',
                    push_body=f'Seuil {num(thr, 0 if thr % 1 == 0 else 2)} €/MWh {"dépassé" if up else "franchi"} de {num(abs(v - thr), 1)} €/MWh'
                              + (f' · {num(v - prev, 1, True)} €/MWh vs veille' if prev is not None else '')
                              + (f' · plus {"haut" if up else "bas"} depuis {rt}' if rt else ''))
    if k == 'neg_price':
        day = _zone_day(d, z)
        h, mn = day.get('negH'), day.get('min')
        if h is None:
            return None
        hist = zone_history(z, d, 14, 'negH')
        month = [x for dd, x in zone_history(z, d, d.day, 'negH')]
        ly = d.replace(year=d.year - 1)
        ly_month = [x for _, x in zone_history(z, ly, ly.day, 'negH')]
        prev = _zone_day(d - timedelta(days=1), z).get('negH')
        thr = r.get('min_hours') or 0.25
        zn = ZONE_FR.get(z, z)
        hh = day.get('hourly') or []
        neg = [i for i, x in enumerate(hh) if x is not None and x < 0]
        per = len(hh) / 24 if hh else 1
        hm = lambda q: f'{int(q / per):02d}h{int(q / per % 1 * 60):02d}'  # noqa: E731
        span = f'entre {hm(neg[0])} et {hm(neg[-1] + 1)}' if neg else ''
        return dict(tag='PRIX NÉGATIFS', rule=f'{z} : au moins {hours(thr)} h à prix négatif',
                    headline=f'Prix négatifs {when_day(d, today)}', value=hours(h), unit='h sous 0 €/MWh', dir='down',
                    gap=span,
                    ctx=f'HEURES À PRIX NÉGATIF, {zn.upper()} (h/jour), 14 DERNIERS JOURS',
                    chart=dict(values=[x for _, x in hist], labels=(short_day(hist[0][0]).upper(), w.removeprefix('le ').upper()), threshold=thr, unit='h',
                               direction='down'),
                    alt=f'Heures à prix négatif en {zn} sur 14 jours, {w} {hours(h)} h',
                    kpis=[('Prix le plus bas', f'{num(mn)} €/MWh' if mn is not None else 'n.d.', None),
                          ('vs veille', f'{arrow(h - prev)} {hours(abs(h - prev))} h' if prev is not None else 'n.d.', None),
                          (f'Cumul {MOIS[d.month - 1]} {d.year}', f'{hours(sum(month))} h', None),
                          (f'Cumul {MOIS[d.month - 1]} {d.year - 1} (même date)', f'{hours(sum(ly_month))} h', None)],
                    cta=('Voir les prix négatifs', SITE),
                    push_title=f'{z} {w} · {hours(h)} h à prix négatif ▼',
                    push_body=' · '.join(x for x in (span[:1].upper() + span[1:], f'mini {num(mn)} €/MWh' if mn is not None else '',
                                                     f'cumul {MOIS[d.month - 1]} {hours(sum(month))} h') if x))
    if k == 'pp':
        pp = (_load('rte_pp.json') or {}).get('days') or {}
        season = date(d.year if d.month >= 11 else d.year - 1, 11, 1)
        n = sum(1 for x, e in pp.items() if season.isoformat() <= x <= d.isoformat() and (e.get('pp') or e.get('pp1') or e.get('pp2')))
        return dict(tag='JOUR PP', rule='Jour PP signalé par RTE (France)', headline=f'Jour PP {when_day(d, today)}',
                    value='PP', unit='signal RTE de pointe', dir=None, gap=f'{n}ᵉ jour PP de l\'hiver' if n else '',
                    ctx=None, chart=None, alt='', kpis=[('Jours PP cet hiver', f'{n} jours', None),
                                                         ('Depuis le', f'1 nov. {season.year}', None)],
                    cta=('Voir le calendrier PP', SITE),
                    push_title=f'Jour PP {when_day(d, today)}', push_body=f'Signal RTE de pointe · {n}ᵉ jour PP de l\'hiver')
    if k in ('cal_move', 'cal_above', 'cal_below'):
        c, n = p.get('country') or ((r.get('zones') or ['FR'])[0]), int(p.get('cal') or 1)
        ds, vs = cal_series(_load('history', 'fr_market_calchain.json') or {}, c, n)
        if len(vs) < 2:
            return None
        cur = '£' if c == 'UK' else '€'
        u = f'{cur}/MWh'
        v, last = vs[-1], date.fromisoformat(ds[-1])
        name = f'Cal+{n} {CAL_FR.get(c, c)} ({last.year + n})'

        def back(days):
            i = [j for j, x in enumerate(ds) if x <= (last - timedelta(days=days)).isoformat()]
            return vs[i[-1]] if i else None
        d1, d7, d30 = vs[-2], back(7), back(30)
        mv = lambda a: (f'{arrow(v - a)} {num(v - a, 2, True)} {u}', tone(v - a)) if a is not None else ('n.d.', None)  # noqa: E731
        up_run, dn_run = record_run(vs[:-1], v, True), record_run(vs[:-1], v, False)
        rt_up, rt_dn = run_text(up_run, 'séances'), run_text(dn_run, 'séances')
        rec = ('Plus haut depuis', rt_up) if rt_up and (up_run or 10**6) >= (dn_run or 10**6) else (('Plus bas depuis', rt_dn) if rt_dn else ('Séances suivies', str(len(vs))))
        if k == 'cal_move':
            ref = d7 if p.get('period') == '1w' else d1
            mvv = v - ref
            span = 'sur une semaine' if p.get('period') == '1w' else 'sur la séance'
            th = f'{num(thr, 1)} %' if p.get('unit') == 'pct' else f'{num(thr, 2)} {u}'
            rule, head = f'{name} : variation ≥ {th} {span}', f'{name} en forte {"hausse" if mvv > 0 else "baisse"} {span}'
            gap, dirn, thv = f'{num(mvv, 2, True)} {u} ({num(mvv / ref * 100, 1, True)} %) {span}', 'up' if mvv > 0 else 'down', None
        else:
            up = k == 'cal_above'
            rule = f'{name} {">" if up else "<"} {num(thr, 2)} {u}'
            head = f'{name} {"au-dessus" if up else "au-dessous"} du seuil'
            gap, dirn, thv = f'{num(abs(v - thr))} {u} {"au-dessus" if up else "au-dessous"} du seuil', 'up' if up else 'down', thr
        tail = vs[-30:]
        return dict(tag='FORWARDS CAL', rule=rule, headline=head, value=num(v), unit=u, dir=dirn, gap=gap,
                    ctx=f'{name.upper()} ({u}), {len(tail)} DERNIÈRES SÉANCES',
                    chart=dict(values=tail, labels=(short_day(date.fromisoformat(ds[-len(tail)])).upper(), short_day(last).upper()),
                               threshold=thv, unit=u, direction=dirn, kind='line'),
                    alt=f'{name} sur {len(tail)} séances, dernier prix {num(v)} {u}',
                    kpis=[('vs séance préc.',) + mv(d1), ('vs 1 semaine',) + mv(d7), ('vs 1 mois',) + mv(d30), rec + (None,)],
                    cta=('Voir les forwards', SITE),
                    push_title=f'{name} · {num(v)} {u} {"▲" if dirn == "up" else "▼"}',
                    push_body=gap if k == 'cal_move' and p.get('period') != '1w' else f'{gap} · {num(v - d1, 2, True)} {u} sur la séance')
    if k == 'ppa_move':
        b = (_load('history', 'ppa_benchmark.json') or {}).get('days') or {}
        ks = sorted(b)
        if not ks:
            return None
        last = ks[-1]
        prev = [x for x in ks if x <= (date.fromisoformat(last) - timedelta(days=7)).isoformat()]
        if not prev:
            return None
        best = None
        for t, nm in (('solar', 'solaire'), ('wind', 'éolien')):
            a, c = (b[prev[-1]].get(t) or {}).get('ppa'), (b[last].get(t) or {}).get('ppa')
            if a is not None and c is not None and (best is None or abs(c - a) > abs(best[2] - best[1])):
                best = (t, a, c, nm)
        if not best:
            return None
        t, a, c, nm = best
        mvv = c - a
        tail = [(x, (b[x].get(t) or {}).get('ppa')) for x in ks[-60:]]
        tail = [(x, y) for x, y in tail if y is not None]
        cur = b[last].get(t) or {}
        return dict(tag='BENCHMARK PPA', rule=f'Benchmark PPA : variation ≥ {num(thr, 2)} €/MWh sur 7 jours',
                    headline=f'Benchmark PPA {nm} en {"hausse" if mvv > 0 else "baisse"} sur 7 jours', value=num(c), unit='€/MWh',
                    dir='up' if mvv > 0 else 'down', gap=f'{num(mvv, 2, True)} €/MWh sur 7 jours (depuis {num(a)} €/MWh)',
                    ctx=f'BENCHMARK PPA {nm.upper()} (€/MWh), {len(tail)} DERNIERS CALCULS',
                    chart=dict(values=[y for _, y in tail], labels=(short_day(date.fromisoformat(tail[0][0])).upper(), short_day(date.fromisoformat(last)).upper()),
                               threshold=None, unit='€/MWh', direction='up' if mvv > 0 else 'down', kind='line'),
                    alt=f'Benchmark PPA {nm} sur {len(tail)} calculs, dernier {num(c)} €/MWh',
                    kpis=[('Variation 7 j', f'{arrow(mvv)} {num(mvv, 2, True)} €/MWh', tone(mvv)),
                          ('Fourchette', f'{num(cur["lo"])} à {num(cur["hi"])} €/MWh' if cur.get('lo') is not None and cur.get('hi') is not None else 'n.d.', None),
                          ('Taux de capture', f'{num(cur["pct"], 0)} %' if cur.get('pct') is not None else 'n.d.', None),
                          ('Échéances', str(b[last].get('tenor') or 'n.d.').replace('-', ', '), None)],
                    cta=('Voir le benchmark PPA', SITE),
                    push_title=f'PPA {nm} · {num(c)} €/MWh {"▲" if mvv > 0 else "▼"}',
                    push_body=f'{num(mvv, 2, True)} €/MWh sur 7 jours (depuis {num(a)} €/MWh)')
    if k == 'corr_break':
        w_ = _load('corr_watch.json') or {}
        pair = next((x for x in w_.get('pairs') or [] if x['a'] + '/' + x['b'] == z), None)
        if not pair:
            return None
        nice = lambda s: s.replace('cal:', 'Cal ').replace('c:', '').replace(':', ' ').upper()  # noqa: E731
        nm = f'{nice(pair["a"])} / {nice(pair["b"])}'
        dl = pair['delta']
        return dict(tag='CORRÉLATION', rule=f'Rupture de corrélation : écart ≥ {num(thr if thr is not None else 0.3, 2)}',
                    headline=f'{nm} : corrélation {"qui se resserre" if dl > 0 else "qui décroche"}', value=num(pair['c60'], 2, True),
                    unit='corrélation sur 60 jours', dir='up' if dl > 0 else 'down', gap=f'{num(dl, 2, True)} vs la corrélation sur un an',
                    ctx=None, chart=None, alt='',
                    kpis=[('Sur 60 jours', num(pair['c60'], 2, True), None), ('Sur un an', num(pair['c365'], 2, True), None),
                          ('Écart', f'{arrow(dl)} {num(dl, 2, True)}', tone(dl)), ('Séances (60 j)', str(pair.get('n60') or 'n.d.'), None)],
                    cta=('Voir le comparateur', SITE),
                    push_title=f'Corrélation {nm} · {num(pair["c60"], 2, True)}', push_body=f'{num(dl, 2, True)} vs un an ({num(pair["c365"], 2, True)})')
    return None


# ── the e-mail ──────────────────────────────────────────────────────────────────────────────────────────────
def card_html(c, cid):
    col = {'up': UP, 'down': DOWN}.get(c['dir'], SOFT)
    arr = {'up': '▲ ', 'down': '▼ '}.get(c['dir'], '')
    kp = [c['kpis'][i:i + 2] for i in range(0, len(c['kpis']), 2)]
    cell = lambda x, left: (f'<td width="50%" style="padding:0 {0 if not left else 5}px 10px {5 if not left else 0}px;vertical-align:top">'  # noqa: E731
                            f'<div style="background:{CARD};border-radius:8px;padding:10px 12px">'
                            f'<div style="color:{MUTED};font-family:{SANS};font-size:12px">{esc(x[0])}</div>'
                            f'<div style="color:{x[2] or "#E6E6E6"};font-family:{MONO};font-size:16px;font-weight:700">{esc(x[1])}</div></div></td>')
    rows = ''.join('<tr>' + cell(r_[0], True) + (cell(r_[1], False) if len(r_) > 1 else '<td></td>') + '</tr>' for r_ in kp)
    chart = ''
    if c.get('chart') and cid:
        chart = (f'<tr><td style="padding:26px 0 10px;color:{MUTED};font-family:{SANS};font-size:12px;letter-spacing:.8px">CONTEXTE · {esc(c["ctx"])}</td></tr>'
                 f'<tr><td><img src="cid:{cid}" width="560" alt="{esc(c["alt"])}" style="display:block;width:100%;max-width:560px;height:auto;border:0;color:{MUTED};font-family:{MONO};font-size:12px"></td></tr>')
    return (f'<tr><td style="border:2px solid {ACCENT};border-radius:14px;padding:20px 22px;background:{BG}">'
            f'<span style="display:inline-block;background:#222222;color:{SOFT};font-family:{MONO};font-size:12px;padding:5px 9px;border-radius:6px">Ton alerte : {esc(c["rule"])}</span>'
            f'<div style="color:#FFFFFF;font-family:{SANS};font-size:22px;font-weight:600;line-height:1.3;margin:14px 0 4px">{esc(c["headline"])}</div>'
            f'<div style="margin:4px 0"><span style="color:{ACCENT};font-family:{MONO};font-size:48px;font-weight:700;letter-spacing:-1px;line-height:1.15">{esc(c["value"])}</span>'
            f'<span style="color:#FFFFFF;font-family:{SANS};font-size:16px;padding-left:8px">{esc(c["unit"])}</span></div>'
            + (f'<div style="color:{col};font-family:{MONO};font-size:15px;font-weight:700">{arr}{esc(c["gap"])}</div>' if c.get('gap') else '')
            + '</td></tr>' + chart
            + f'<tr><td style="padding-top:16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">{rows}</table></td></tr>')


def build(items, today, logo_cid='pk-logo.png'):
    """items: [(card dict or None, plain text line)] → (subject, text, html, [(cid, png bytes)])"""
    imgs, blocks = [], []
    for i, (c, line) in enumerate(items):
        if c is None:   # data missing: the plain sentence, in the same frame
            blocks.append(f'<tr><td style="border:2px solid {ACCENT};border-radius:14px;padding:18px 22px;color:#FFFFFF;font-family:{SANS};font-size:16px">{esc(line)}</td></tr>')
        else:
            cid = None
            if c.get('chart'):
                try:
                    imgs.append((f'pk-chart-{i + 1}-{today:%Y%m%d}.png', chart_png(**c['chart'])))
                    cid = imgs[-1][0]
                except Exception as e:   # no chart: the card still says it all
                    print('  ! chart failed:', str(e)[:120])
            blocks.append(card_html(c, cid))
        if i < len(items) - 1:
            blocks.append('<tr><td style="padding:16px 0"><div style="border-top:1px solid #2A2A2A;font-size:0;line-height:0">&nbsp;</div></td></tr>')
    first = items[0][0]
    if len(items) == 1 and first:
        subject = f'⚡ {first["push_title"]}'
    else:
        subject = f'⚡ {len(items)} alertes Power.Klock : ' + ' · '.join((c or {}).get('push_title', l)[:40] for c, l in items[:2])
    tag = f'{len(items)} ALERTES' if len(items) > 1 else ('ALERTE · ' + first['tag'] if first else 'ALERTE')
    pre = (first or {}).get('push_body', items[0][1]) if len(items) == 1 else ' · '.join((c or {}).get('push_title', l)[:50] for c, l in items[:3])
    cta = first['cta'] if len(items) == 1 and first else ('Voir mes alertes', SITE + '?app=1#app/alerts')
    html = (f'<div style="display:none;max-height:0;overflow:hidden">{esc(pre)}</div>'
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:{BG}"><tr><td align="center" style="padding:24px 12px;background:{BG}">'
            f'<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:{BG}">'
            f'<tr><td style="padding:0 0 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>'
            # the lightning mark, then the name written as in the logo: « Power » in white, « .Klock » bold in the yellow (owner, 7 Dec. 2026)
            f'<td style="vertical-align:middle"><img src="cid:{logo_cid}" width="32" height="32" alt="" style="display:inline-block;vertical-align:middle;border-radius:8px;border:0">'
            f'<span translate="no" style="vertical-align:middle;padding-left:10px;font-family:{SANS};font-size:19px;letter-spacing:.2px;color:#FFFFFF;font-weight:400">Power'
            f'<span style="color:{ACCENT};font-weight:700">.Klock</span></span></td>'
            f'<td align="right" style="vertical-align:middle;color:{MUTED};font-family:{MONO};font-size:12px;letter-spacing:.5px">{esc(tag)}</td></tr></table></td></tr>'
            + ''.join(blocks)
            + f'<tr><td style="padding-top:12px"><a href="{cta[1]}" style="display:block;background:{ACCENT};color:{BG};text-align:center;border-radius:9px;padding:13px;font-family:{SANS};font-size:15px;font-weight:600;text-decoration:none">{esc(cta[0])} →</a></td></tr>'
            f'<tr><td align="center" style="padding-top:14px;color:#555555;font-family:{SANS};font-size:12px">'
            f'<a href="{SITE}?app=1#app/alerts" style="color:#555555;text-decoration:none">Gérer mes alertes</a> · '
            f'<a href="{SITE}?app=1#app/alerts" style="color:#555555;text-decoration:none">Se désabonner</a></td></tr>'
            '</table></td></tr></table>')
    text = '\n\n'.join((f'{c["headline"]}\n{c["value"]} {c["unit"]}' + (f'\n{ {"up": "▲ ", "down": "▼ "}.get(c["dir"], "")}{c["gap"]}' if c.get('gap') else '')
                        + ''.join(f'\n· {a} : {b}' for a, b, _ in c['kpis'])) if c else line for c, line in items)
    text += f'\n\nPower.Klock · {SITE}\nGérer mes alertes : {SITE}?app=1#app/alerts\n'
    return subject[:150], text, page(html), imgs


def page(html):
    """the full document, kept dark in the mail clients that recolour (the morning e-mail's helpers)"""
    try:
        from morning_mail import dark_css, keep_dark, outlook
        html = outlook(keep_dark(html))
        css = dark_css(html)
    except Exception:
        css = ''
    return ('<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">'
            f'<style>:root{{color-scheme:dark;supported-color-schemes:dark}}</style>{css}</head>'
            f'<body style="margin:0;padding:0;background:{BG}">{html}</body></html>')


def logo_png():
    with open(os.path.join(ROOT, 'assets', 'icon-192.png'), 'rb') as f:
        return f.read()


def push_payload(items):
    """the notification of a member's new alerts: the figure in the title"""
    c0, l0 = items[0]
    if len(items) == 1:
        return (c0 or {}).get('push_title') or 'Power.Klock · alerte', (c0 or {}).get('push_body') or l0
    more = len(items) - 1
    return (f'{(c0 or {}).get("push_title") or "Power.Klock"} · +{more} alerte{"s" if more > 1 else ""}',
            ' · '.join((c or {}).get('push_title', l)[:60] for c, l in items[1:4]))


if __name__ == '__main__':   # a preview from the repository's data, nothing sent
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    t = datetime.now(PARIS).date()
    last = max(date.fromisoformat(x[:10]) for x in os.listdir(os.path.join(DATA, 'history', 'daily')) if x[:4].isdigit())
    demo = [({'kind': 'base_above', 'threshold': 100, 'params': {}}, last, 'FR'),
            ({'kind': 'neg_price', 'min_hours': 0.25, 'params': {}}, last, 'DE'),
            ({'kind': 'cal_move', 'threshold': 1, 'params': {'country': 'FR', 'cal': 1, 'period': '1d'}}, last, 'FR Cal+1'),
            ({'kind': 'ppa_move', 'threshold': 1, 'params': {}}, last, 'FR'),
            ({'kind': 'pp', 'params': {}}, last, 'FR')]
    out = os.environ.get('ALERT_PREVIEW_DIR') or '/tmp/alert_mail_preview'
    os.makedirs(out, exist_ok=True)
    for r, d, z in demo:
        c = describe(r, d, z, t)
        if not c:
            print(r['kind'], ': no data')
            continue
        s, txt, h, ims = build([(c, '')], t)
        for cid, png in [('pk-logo.png', logo_png())] + ims:
            with open(os.path.join(out, cid), 'wb') as f:
                f.write(png)
        with open(os.path.join(out, r['kind'] + '.html'), 'w') as f:
            f.write(h)
        print(r['kind'], '·', s, '·', push_payload([(c, '')]))
