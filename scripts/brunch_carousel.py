#!/usr/bin/env python3
"""The week's LinkedIn carousel (PDF, 1080 x 1350), in PowerKlock's poster style.

The owner, 19 Dec. 2026: one carousel a week, « en mode PowerBrunch », published by hand at the start of the week, in
the style of the three posters they showed (a giant figure or headline in the logo's face, one white sentence and one
yellow sentence, one chart drawn for the subject, a short legend bottom left, the logo bottom right, dark and yellow
backgrounds in turn); no advertising page at the end.

The figures are computed here from the site's data; the words come from data/newsletter_brief.json › carousel, written
on Monday with PowerBrunch (config/market_context_task.md):

  {"spot":    {"white": "sur le spot français en une semaine.", "yellow": "Samedi, le vent l'a fait tomber à 58 €/MWh."},
   "curve":   {"title": ["2027 baisse.", "2028 monte."], "sub": ["Le terme proche suit le gaz.", "Pas les années suivantes."]},
   "nuclear": {"white": "GW de nucléaire sous la prévision d'EDF.", "yellow": "Flamanville 1 repoussé au 31 décembre."},
   "europe":  true,
   "news":    [{"day": "2026-12-17", "big": "S06-S10", "text": "L'Assemblée adopte la résiliation des anciens contrats solaires."}, …],
   "ahead":   {"title": ["Noël : deux fois", "moins de vent."], "sub": "Et 2 °C sous les normales du 23 au 27 décembre.",
               "watch": [{"day": "2026-12-25", "text": "Gravelines 3 attendu de retour (910 MW)"}, …]}}

Pages, in this order (the owner, 19 Dec. 2026: the week's news were missing, original charts for other angles, then
« passé et projection »: what the coming week holds): spot, curve, nuclear, europe (France among five neighbours, the
week's average spot, computed), news (the week in up to four dated facts, on a strip of the seven days), ahead (wind
against its normal, last week observed and next week forecast, and up to three dated things to watch). `figures`
(three big figures) still works but `news` tells the same decisions better.

A page whose words are missing is left out. Nothing is sent or published: the PDF and one PNG per page are written to
out/carousel/ (not in the repository).

    python scripts/brunch_carousel.py                 # the week before today's Monday
    python scripts/brunch_carousel.py --monday 2026-12-21
"""
import argparse
import html
import json
import os
import sys
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
OUT = os.path.join(ROOT, 'out', 'carousel')
Y, BG, NAVY, FG, MU, RED = '#FFFD82', '#0A0E13', '#04162A', '#DCE3F0', '#B8C4D6', '#ED6965'
ORANGE = '#E9A23B'
W, H = 1080, 1350
DAYS = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim']
MONTHS = ['janv.', 'févr.', 'mars', 'avril', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
esc = html.escape


def load(*p):
    try:
        with open(os.path.join(*p)) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def n(v, d=0):
    return f'{v:.{d}f}'.replace('.', ',').replace('-', '−')


def day_avg(d):
    z = ((load(DATA, 'history', 'daily', f'{d}.json') or {}).get('zones') or {}).get('FR') or {}
    return z.get('avg')


def dm(d):
    d = date.fromisoformat(d) if isinstance(d, str) else d
    return f'{"1er" if d.day == 1 else d.day} {MONTHS[d.month - 1]}'


def symbol_and_logo():
    """file URLs of the logo (bottom right of every page)"""
    return 'file://' + os.path.join(ROOT, 'assets', 'logo-header-beta.png')


def spot_page(monday, words):
    """the week's spot: its change on the week before in giant type, the seven days as dots (one dot = 5 €/MWh), the
    cheapest day in yellow, a red rule at the level of the same weekday a week earlier"""
    d0 = monday - timedelta(days=7)
    cur = [day_avg(d0 + timedelta(days=k)) for k in range(7)]
    prev = [day_avg(d0 - timedelta(days=7 - k)) for k in range(7)]
    if any(v is None for v in cur + prev):
        return None
    pct = round((sum(cur) / sum(prev) - 1) * 100)
    r, step, colw, x0, gap, base = 11.5, 26.5, 4, 70, 30, 1090
    low = cur.index(min(cur))
    scale = max(1, max(cur + prev) / 5 / colw * step / 520)          # the tallest column stays in the frame
    unit = 5 * (2 if scale > 1 else 1) * (2 if scale > 2 else 1)
    out = ''
    for i, (v, pv) in enumerate(zip(cur, prev)):
        cnt = round(v / unit)
        cx0 = x0 + i * (colw * step + gap)
        col = Y if i == low else MU
        for k in range(cnt):
            out += f'<circle cx="{cx0 + (k % colw) * step + r:.1f}" cy="{base - (k // colw) * step:.1f}" r="{r}" fill="{col}"/>'
        rows = -(-cnt // colw)
        out += f'<text x="{cx0 + colw * step / 2 - 1:.1f}" y="{base - (rows - 1) * step - 26:.1f}" text-anchor="middle" font-size="40" font-weight="600" fill="{col}">{n(v)}</text>'
        out += f'<rect x="{cx0 - 4}" y="{base - (pv / unit / colw) * step + step / 2:.1f}" width="{colw * step + 4}" height="6" fill="{RED}"/>'
        out += f'<text x="{cx0 + colw * step / 2 - 1:.1f}" y="{base + 62}" text-anchor="middle" font-size="36" fill="{MU}">{DAYS[i]}</text>'
    sign = '−' if pct < 0 else '+'
    return (f'<section class="s"><div class="giant" style="font-size:380px;left:40px">{sign}{abs(pct)}&#8239;%</div>'
            f'<div class="t" style="top:380px">{esc(words.get("white") or "")}<em>{esc(words.get("yellow") or "")}</em></div>'
            f'<svg width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Outfit">{out}</svg>'
            f'<div class="cap">Un point = {unit} €/MWh, du {dm(d0)} au {dm(d0 + timedelta(days=6))}<br><i></i>niveau de la semaine d’avant</div>LOGO</section>')


def curve_page(monday, words):
    """Cal+1 and Cal+2 since the first close of the month, each as a share of that close, on the yellow background"""
    f = ((load(DATA, 'history', 'fr_market_calchain.json') or {}).get('FR') or {}).get('rolling') or {}
    last = (monday - timedelta(days=1)).isoformat()
    first = last[:8] + '01'

    def ser(k):
        s = f.get(k) or {}
        return [(d, v) for d, v in zip(s.get('dates') or [], s.get('values') or []) if first <= d <= last and v]
    c1, c2 = ser('Cal+1'), ser('Cal+2')
    if len(c1) < 3 or len(c2) < 3:
        return None
    i1, i2 = [v / c1[0][1] * 100 for _, v in c1], [v / c2[0][1] * 100 for _, v in c2]
    lo, hi = min(i1 + i2) - 1, max(i1 + i2) + 1
    X0, X1, Y0, Y1 = 70, 640, 600, 1010

    def pts(a):
        return [(X0 + i * (X1 - X0) / (len(a) - 1), Y1 - (v - lo) / (hi - lo) * (Y1 - Y0)) for i, v in enumerate(a)]
    p1, p2 = pts(i1), pts(i2)
    yb = Y1 - (100 - lo) / (hi - lo) * (Y1 - Y0)
    line = lambda p: ' '.join(f'{x:.1f},{y:.1f}' for x, y in p)  # noqa: E731
    y1c = int(c1[0][0][:4]) + 1
    lab = lambda p, name, close, idx, dy: (f'<text x="{p[-1][0] + 30:.1f}" y="{p[-1][1] + dy:.1f}" font-size="44" font-weight="700" fill="{NAVY}">{name}</text>'  # noqa: E731
                                           f'<text x="{p[-1][0] + 30:.1f}" y="{p[-1][1] + dy + 46:.1f}" font-size="38" fill="{NAVY}">{n(close)} €/MWh · {"+" if idx >= 100 else "−"}{n(abs(idx - 100))} %</text>')
    up = p2[-1][1] < p1[-1][1]                    # the higher line's label sits above its end, the lower one's below
    svg = (f'<svg width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Outfit">'
           f'<line x1="{X0}" y1="{yb:.1f}" x2="{X1 + 150}" y2="{yb:.1f}" stroke="{NAVY}" stroke-width="3" stroke-dasharray="4 10"/>'
           f'<text x="{X0}" y="{yb + 44:.1f}" font-size="30" fill="{NAVY}">niveau du {dm(c1[0][0])}</text>'
           f'<polyline points="{line(p2)}" fill="none" stroke="{RED}" stroke-width="14" stroke-linejoin="round" stroke-linecap="round"/>'
           f'<polyline points="{line(p1)}" fill="none" stroke="{NAVY}" stroke-width="14" stroke-linejoin="round" stroke-linecap="round"/>'
           f'<circle cx="{p2[-1][0]:.1f}" cy="{p2[-1][1]:.1f}" r="16" fill="{RED}"/><circle cx="{p1[-1][0]:.1f}" cy="{p1[-1][1]:.1f}" r="16" fill="{NAVY}"/>'
           + lab(p2, f'Cal {y1c + 1}', c2[-1][1], i2[-1], -6 if up else 2) + lab(p1, f'Cal {y1c}', c1[-1][1], i1[-1], 2 if up else -6)
           + f'<text x="{X0}" y="{Y1 + 70}" font-size="34" fill="{NAVY}">{dm(c1[0][0])}</text><text x="{X1}" y="{Y1 + 70}" font-size="34" fill="{NAVY}" text-anchor="end">{dm(c1[-1][0])}</text></svg>')
    title = '<br>'.join(esc(x) for x in words.get('title') or [])
    sub = '<br>'.join(esc(x) for x in words.get('sub') or [])
    return (f'<section class="s y"><div class="h">{title}</div><div class="sub" style="top:390px">{sub}</div>{svg}'
            f'<div class="foot"></div><div class="cap" style="color:{MU}">Contrats annuels d’électricité, France.<br>Clôtures EEX depuis le {dm(c1[0][0]).rstrip(".")}.</div>LOGO</section>')


def nuclear_page(monday, words):
    """nuclear availability against the operator's forecast: one dot per GW expected, the missing ones as empty rings"""
    c = ((load(DATA, 'history', 'commodities_series.json') or {}).get('series')) or {}
    day = (monday - timedelta(days=1)).isoformat()

    def last(k):
        p = [v for d, v in (c.get(k) or {}).get('points') or [] if d <= day and v is not None]
        return p[-1] / 1000 if p else None
    av, fc = last('fr_nuc_avail'), last('fr_nuc_avail_fc')
    if not av or not fc or fc <= av:
        return None
    tot = round(fc)
    have = tot - round(fc - av)                  # as many empty rings as the giant figure says
    r, st, per, x0, y0 = 31, 78, 12, 64, 740
    out = ''
    for k in range(tot):
        cx, cy = x0 + (k % per) * st + r, y0 + (k // per) * st
        out += (f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{MU}"/>' if k < have else
                f'<circle cx="{cx}" cy="{cy}" r="{r - 4}" fill="none" stroke="{Y}" stroke-width="8"/>')
    return (f'<section class="s"><div class="giant" style="font-size:400px">{n(fc - av, 1)}</div>'
            f'<div class="t" style="top:390px">{esc(words.get("white") or "")}<em>{esc(words.get("yellow") or "")}</em></div>'
            f'<svg width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Outfit">{out}</svg>'
            f'<div class="cap">Un point = 1 GW de nucléaire, au {dm(day)}<br>Cercles vides : attendus, indisponibles.</div>LOGO</section>')


def week_zones(monday):
    out = []
    for k in range(7):
        z = (load(DATA, 'history', 'daily', f'{monday - timedelta(days=7 - k)}.json') or {}).get('zones')
        if z:
            out.append(z)
    return out


EUROPE = [('ES', 'Espagne'), ('FR', 'France'), ('BE', 'Belgique'), ('DE_LU', 'Allemagne'), ('CH', 'Suisse'), ('IT_NORD', 'Italie')]


def europe_page(monday, words):
    """France among five neighbours: the week's average day-ahead price, cheapest first (bars, a coloured shadow)"""
    zs = week_zones(monday)
    av = {}
    for c, _ in EUROPE:
        v = [z[c]['avg'] for z in zs if (z.get(c) or {}).get('avg') is not None]
        if len(v) < 5:
            return None
        av[c] = sum(v) / len(v)
    order = sorted(EUROPE, key=lambda x: av[x[0]])
    top, x0, xmax, y0, step = max(av.values()), 62, 820, 400, 122
    if top <= 0:
        return None
    svg = ''
    for k, (c, nm) in enumerate(order):
        y, w, fr = y0 + k * step, max(230, (xmax - x0) * av[c] / top), c == 'FR'
        svg += (f'<rect x="{x0 + 10}" y="{y + 10}" width="{w:.0f}" height="78" rx="39" fill="{RED if fr else ORANGE}"/>'
                f'<rect x="{x0}" y="{y}" width="{w:.0f}" height="78" rx="39" fill="{NAVY}"/>'
                f'<text x="{x0 + 34}" y="{y + 52}" font-size="38" font-weight="{700 if fr else 500}" fill="{Y if fr else FG}">{nm}</text>'
                f'<text x="{x0 + w + 34:.0f}" y="{y + 56}" font-size="52" font-weight="700" fill="{NAVY}">{n(av[c])}</text>')
    rank = [c for c, _ in order].index('FR') + 1
    auto = ['La France,', 'la moins chère.' if rank == 1 else 'la plus chère.' if rank == 6 else f'{rank}ᵉ sur 6.']
    title = '<br>'.join(esc(x) for x in (words.get('title') if isinstance(words, dict) and words.get('title') else auto))
    w0 = monday - timedelta(days=7)
    return (f'<section class="s y"><div class="h" style="font-size:112px;top:60px">{title}</div>'
            f'<svg width="{W}" height="{H}" font-family="Outfit">{svg}</svg><div class="foot"></div>'
            f'<div class="cap" style="color:{MU}">Prix spot moyen, {dm(w0)} au {dm(w0 + timedelta(days=6))}<br>'
            f'En €/MWh, du moins cher au plus cher.</div>LOGO</section>')


def dated(items, key, lo, hi, most):
    out = []
    for it in items or []:
        try:
            d = date.fromisoformat(str(it.get('day')))
        except (ValueError, AttributeError):
            continue
        if lo <= d <= hi and it.get(key):
            out.append((d, it))
    return sorted(out, key=lambda x: x[0])[:most]


def news_page(monday, items):
    """the week in up to four dated facts: a strip of the seven days, then each fact with its day"""
    w0 = monday - timedelta(days=7)
    items = dated(items, 'big', w0, w0 + timedelta(days=6), 4)
    if not items:
        return None
    days = {(d - w0).days for d, _ in items}
    x0, x1, y = 92, 988, 372
    step = (x1 - x0) / 6
    svg = f'<line x1="{x0}" y1="{y}" x2="{x1}" y2="{y}" stroke="{FG}" stroke-width="3" opacity=".3"/>'
    for k in range(7):
        x = x0 + k * step
        if k in days:
            svg += (f'<circle cx="{x + 8:.0f}" cy="{y + 8}" r="34" fill="{RED}"/><circle cx="{x:.0f}" cy="{y}" r="34" fill="{Y}"/>'
                    f'<text x="{x:.0f}" y="{y + 12}" text-anchor="middle" font-size="34" font-weight="700" fill="{NAVY}">{(w0 + timedelta(days=k)).day}</text>')
        else:
            svg += f'<circle cx="{x:.0f}" cy="{y}" r="10" fill="{BG}" stroke="{FG}" stroke-width="3" opacity=".55"/>'
        svg += f'<text x="{x:.0f}" y="{y + 84}" text-anchor="middle" font-size="28" font-weight="500" fill="{MU}">{DAYS[k]}</text>'
    gap = (1190 - 500) / len(items)
    txt = ''.join(f'<div class="nw" style="top:{500 + k * gap:.0f}px"><i>{DAYS[d.weekday()]}. {d.day}</i><b>{esc(str(it["big"]))}</b>'
                  f'<span>{esc(str(it.get("text") or ""))}</span></div>' for k, (d, it) in enumerate(items))
    dates = {1: 'une date', 2: 'deux dates', 3: 'trois dates', 4: 'quatre dates'}[len(items)]
    return (f'<section class="s"><div class="h" style="font-size:112px;top:60px">La semaine<br>en {dates}.</div>'
            f'<svg width="{W}" height="{H}" font-family="Outfit">{svg}</svg>{txt}'
            f'<div class="cap">Du {dm(w0)} au {dm(w0 + timedelta(days=6))}</div>LOGO</section>')


def ahead_page(monday, words):
    """past and projection: wind against its normal, last week observed and the coming week forecast, then what to watch"""
    wo = load(DATA, 'weather_outlook.json') or {}
    w = (((wo.get('countries') or {}).get('FR') or {}).get('series') or {}).get('wind') or {}
    ix = {d: k for k, d in enumerate(w.get('days') or [])}
    w0, pts = monday - timedelta(days=7), []
    for k in range(14):
        d = w0 + timedelta(days=k)
        i = ix.get(str(d))
        v = None
        if i is not None and w['normal'][i]:
            v = w['actual'][i] if k < 7 and w.get('actual') and w['actual'][i] is not None else w['mean'][i]
        pts.append((d, None if v is None else v / w['normal'][i]))
    if sum(1 for _, r in pts[7:] if r is not None) < 5 or not words.get('title'):
        return None
    x0, x1, yb, hmax = 86, 994, 860, 330
    top = max(1.6, max(r for _, r in pts if r is not None))
    step, yn = (x1 - x0) / 13, yb - hmax / top
    svg = (f'<line x1="56" y1="{yn:.0f}" x2="1024" y2="{yn:.0f}" stroke="{MU}" stroke-width="3" stroke-dasharray="4 12" stroke-linecap="round"/>'
           f'<text x="1024" y="{yn - 16:.0f}" text-anchor="end" font-size="28" fill="{MU}">normale</text>')
    for k, (d, r) in enumerate(pts):
        x = x0 + k * step
        svg += f'<text x="{x:.0f}" y="{yb + 44}" text-anchor="middle" font-size="26" font-weight="500" fill="{FG if k >= 7 else MU}">{d.day}</text>'
        if r is None:
            continue
        h = max(34, hmax * r / top)
        if k >= 7:
            svg += f'<rect x="{x - 10:.0f}" y="{yb - h + 7:.0f}" width="34" height="{h:.0f}" rx="17" fill="{RED}"/>'
        svg += f'<rect x="{x - 17:.0f}" y="{yb - h:.0f}" width="34" height="{h:.0f}" rx="17" fill="{Y if k >= 7 else MU}" opacity="{1 if k >= 7 else .55}"/>'
    xm, yt = x0 + 6.5 * step, yb - hmax - 46
    svg += (f'<line x1="{xm:.0f}" y1="{yt - 24}" x2="{xm:.0f}" y2="{yb + 60}" stroke="{FG}" stroke-width="2" opacity=".5"/>'
            f'<text x="{xm - 18:.0f}" y="{yt}" text-anchor="end" font-size="30" font-weight="600" fill="{MU}">semaine passée</text>'
            f'<text x="{xm + 18:.0f}" y="{yt}" font-size="30" font-weight="600" fill="{Y}">prévision</text>')
    watch = dated(words.get('watch'), 'text', monday, monday + timedelta(days=21), 3)
    lst = ''.join(f'<div class="wt" style="top:{960 + k * 62}px"><i>{DAYS[d.weekday()]}. {d.day}</i>{esc(str(it["text"]))}</div>'
                  for k, (d, it) in enumerate(watch))
    sub = f'<div class="sub" style="top:308px;font-size:40px;color:{Y}">{esc(str(words["sub"]))}</div>' if words.get('sub') else ''
    run = dm(str(wo.get('updated') or '')[:10]) if wo.get('updated') else ''
    return (f'<section class="s"><div class="h" style="font-size:104px;top:60px">{"<br>".join(esc(x) for x in words["title"])}</div>{sub}'
            f'<svg width="{W}" height="{H}" font-family="Outfit">{svg}</svg>{lst}'
            f'<div class="cap">Production éolienne, France, par jour.<br>Prévision du {run}</div>LOGO</section>')


def figures_page(items):
    items = [x for x in items or [] if isinstance(x, dict) and x.get('big') and x.get('text')][:3]
    if not items:
        return None
    out = ''.join(f'<div class="big3" style="top:{70 + k * 410}px"><b>{esc(x["big"])}</b><span>{esc(x["text"])}</span></div>' for k, x in enumerate(items))
    return f'<section class="s">{out}<div class="cap">Les décisions de la semaine.</div>LOGO</section>'


CSS = f'''@font-face{{font-family:Outfit;src:url(file://{os.path.join(ROOT, "assets", "fonts", "Outfit.ttf")})}}
*{{box-sizing:border-box;margin:0;padding:0}}body{{background:#555;font-family:Outfit,sans-serif}}
.s{{width:{W}px;height:{H}px;position:relative;overflow:hidden;page-break-after:always;background:{BG};color:{FG}}}
.s.y{{background:{Y};color:{NAVY}}}.s svg{{position:absolute;left:0;top:0}}
.giant{{position:absolute;left:54px;top:-30px;font-size:430px;font-weight:700;letter-spacing:-.045em;line-height:1;color:{Y};white-space:nowrap}}
.t{{position:absolute;left:62px;right:62px;font-size:56px;font-weight:500;line-height:1.24}}.t em{{font-style:normal;color:{Y};display:block}}
.h{{position:absolute;left:62px;right:50px;top:64px;font-size:150px;font-weight:700;line-height:.98;letter-spacing:-.035em}}
.sub{{position:absolute;left:64px;right:62px;font-size:50px;font-weight:500}}
.cap{{position:absolute;left:62px;bottom:62px;font-size:34px;line-height:1.5;color:{MU};max-width:640px}}
.cap i{{display:inline-block;width:40px;height:6px;background:{RED};vertical-align:middle;margin-right:14px}}
.lg{{position:absolute;right:62px;bottom:62px;height:46px}}
.foot{{position:absolute;left:0;right:0;bottom:0;height:190px;background:{NAVY}}}
.nw{{position:absolute;left:62px;right:56px}}
.nw i{{position:absolute;left:0;top:0;height:76px;line-height:76px;padding-top:14px;font-style:normal;font-size:34px;font-weight:600;width:118px;text-align:right;color:{MU}}}
.nw b{{display:block;margin-left:140px;font-size:76px;font-weight:700;letter-spacing:-.03em;line-height:1;color:{Y}}}
.nw span{{display:block;margin-left:140px;font-size:32px;font-weight:500;line-height:1.22;margin-top:4px}}
.wt{{position:absolute;left:62px;right:56px;font-size:36px;font-weight:500;white-space:nowrap;overflow:hidden}}
.wt i{{display:inline-block;width:150px;font-style:normal;font-weight:700;color:{Y}}}
.big3{{position:absolute;left:62px;right:62px}}
.big3 b{{display:block;font-size:170px;font-weight:700;letter-spacing:-.04em;line-height:1;color:{Y}}}
.big3 span{{display:block;font-size:44px;font-weight:500;line-height:1.25;margin-top:6px}}'''


def build(monday, words):
    pages = [spot_page(monday, words.get('spot') or {}) if words.get('spot') else None,
             curve_page(monday, words.get('curve') or {}) if words.get('curve') else None,
             nuclear_page(monday, words.get('nuclear') or {}) if words.get('nuclear') else None,
             europe_page(monday, words.get('europe')) if words.get('europe') else None,
             news_page(monday, words.get('news')),
             ahead_page(monday, words.get('ahead') or {}) if words.get('ahead') else None,
             figures_page(words.get('figures'))]
    pages = [p for p in pages if p]
    logo = f'<img class="lg" src="{symbol_and_logo()}" alt="PowerKlock">'
    return len(pages), ('<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>' + CSS + '</style></head><body>'
                        + ''.join(pages).replace('LOGO', logo) + '</body></html>')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--monday', help='the Monday the carousel is published (default: this week\'s Monday, Paris)')
    a = ap.parse_args()
    today = datetime.now(ZoneInfo('Europe/Paris')).date()
    monday = date.fromisoformat(a.monday) if a.monday else today - timedelta(days=today.weekday())
    words = (load(DATA, 'newsletter_brief.json') or {}).get('carousel') or {}
    count, doc = build(monday, words)
    if not count:
        print('no page: data/newsletter_brief.json has no « carousel » words, or the week\'s data are missing')
        return 1
    os.makedirs(OUT, exist_ok=True)
    src = os.path.join(OUT, f'carousel-{monday}.html')
    with open(src, 'w') as f:
        f.write(doc)
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        p = b.new_page(viewport={'width': W, 'height': H})
        p.goto('file://' + src)
        p.wait_for_timeout(700)
        for i, e in enumerate(p.query_selector_all('section.s'), 1):
            e.screenshot(path=os.path.join(OUT, f'carousel-{monday}-{i}.png'))
        pdf = os.path.join(OUT, f'powerbrunch-carousel-{monday}.pdf')
        p.pdf(path=pdf, width=f'{W}px', height=f'{H}px', print_background=True, margin={'top': '0', 'bottom': '0', 'left': '0', 'right': '0'})
        b.close()
    print(f'{count} page(s) → {pdf}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
