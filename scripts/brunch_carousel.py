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
   "figures": [{"big": "14 Md€", "text": "…"}, {"big": "90 $", "text": "…"}, {"big": "S06-S10", "text": "…"}]}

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
.big3{{position:absolute;left:62px;right:62px}}
.big3 b{{display:block;font-size:170px;font-weight:700;letter-spacing:-.04em;line-height:1;color:{Y}}}
.big3 span{{display:block;font-size:44px;font-weight:500;line-height:1.25;margin-top:6px}}'''


def build(monday, words):
    pages = [spot_page(monday, words.get('spot') or {}) if words.get('spot') else None,
             curve_page(monday, words.get('curve') or {}) if words.get('curve') else None,
             nuclear_page(monday, words.get('nuclear') or {}) if words.get('nuclear') else None,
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
