#!/usr/bin/env python3
"""The morning e-mail: Today's quick look in an inbox, every weekday.

France spot today and tomorrow (or the PowerKlock forecast until the auction), the key prices with their
move on the day (Cal+1 France, TTF, EUA, Brent), the PPA benchmark, the hours at 0 € or below expected
tomorrow, three market-moving headlines, and a link to the site. Everything comes from the repository's
data files: no call to any service except the mail server.

Environment (GitHub secrets)
  SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, ALERT_FROM   the same mail server as the alerts
  MORNING_TO        no longer used: only the readers who asked for it in the site get the newsletter
  MORNING_DRY_RUN=1 print the mail, send nothing

    python scripts/morning_mail.py
"""
import json
import re
import os
import smtplib
import sys
from datetime import date, datetime, timedelta
from email.message import EmailMessage
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, 'data')
SITE = 'https://powerklock.com/'
PARIS = ZoneInfo('Europe/Paris')
DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']
MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
MSHORT = ['janv.', 'févr.', 'mars', 'avril', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']


def load(*p):
    try:
        with open(os.path.join(D, *p)) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def n(v, d=1):
    return '–' if v is None else f'{v:,.{d}f}'.replace(',', ' ').replace('.', ',')


def s(v, d=1):
    return '–' if v is None else ('+' if v >= 0 else '−') + n(abs(v), d)


def frday(d):
    return f'{DAYS[d.weekday()]} {d.day} {MONTHS[d.month - 1]}'


def spot(d):
    j = load('history', 'daily', d.isoformat() + '.json')
    z = ((j or {}).get('zones') or {}).get('FR') or {}
    h = z.get('hourly')
    if not isinstance(h, list) or not h:
        return None
    v = [x for x in h if x is not None]
    k = max(1, len(h) // 24)
    hourly = [sum(x for x in h[i * k:(i + 1) * k] if x is not None) / max(1, len([x for x in h[i * k:(i + 1) * k] if x is not None])) for i in range(24)]
    # the published daily average, never the mean of the series (CLAUDE.md › Data): a 25-hour day keeps 96 quarter-hours,
    # so their mean is not the day's price (25 Oct. 2026: 26.32 against 25.34 published)
    avg = z.get('avg')
    return {'base': avg if isinstance(avg, (int, float)) else sum(v) / len(v), 'peak': sum(hourly[8:20]) / 12, 'min': min(v), 'max': max(v), 'neg': sum(1 for x in hourly if x <= 0)}


def last_two(points):
    p = [x for x in points if x[1] is not None]
    return (p[-1], p[-2]) if len(p) >= 2 else (None, None)


def build():
    today = datetime.now(PARIS).date()
    rows, lines = [], []
    t, tm = spot(today), spot(today + timedelta(days=1))
    if t:
        rows.append(('Spot France aujourd’hui', f'{n(t["base"])} €/MWh', f'pointe {n(t["peak"])} · min {n(t["min"])} · max {n(t["max"])}' + (f' · {t["neg"]} h à 0 € ou moins' if t['neg'] else '')))
    if tm:
        rows.append(('Spot France demain', f'{n(tm["base"])} €/MWh', (s(tm['base'] - t['base']) + ' € vs aujourd’hui') if t else ''))
    else:   # no forecast figure: only published prices are announced
        rows.append(('Spot France demain', 'publié vers 13 h', ''))
    ch = load('history', 'fr_market_calchain.json') or {}
    y1 = str(today.year + 1)
    cy = ((ch.get('FR') or {}).get('years') or {}).get(y1)
    if cy:
        a, b = last_two(list(zip(cy['dates'], cy['values'])))
        if a:
            rows.append((f'Cal {y1[2:]} France', f'{n(a[1])} €/MWh', f'{s(a[1] - b[1])} € sur la séance'))
    cs = (load('history', 'commodities_series.json') or {}).get('series') or {}
    for k, name, u in (('ttf', 'Gaz TTF', '€/MWh'), ('eua', 'CO₂ EUA', '€/t'), ('brent', 'Brent', '$/b')):
        if k in cs:
            a, b = last_two(cs[k]['points'])
            if a:
                rows.append((name, f'{n(a[1])} {u}', f'{s((a[1] / b[1] - 1) * 100)} %'))
    bm = (load('history', 'ppa_benchmark.json') or {}).get('days') or {}
    if bm:
        ks = sorted(bm)
        last, prev = bm[ks[-1]], bm[[k for k in ks if k <= (date.fromisoformat(ks[-1]) - timedelta(days=7)).isoformat()][-1]] if len(ks) > 5 else None
        for tch, name in (('solar', 'PPA solaire'), ('wind', 'PPA éolien')):
            if last.get(tch):
                rows.append((name + ' (benchmark)', f'{n(last[tch]["ppa"], 2)} €/MWh', (s(last[tch]['ppa'] - prev[tch]['ppa'], 2) + ' € sur 7 jours') if prev and prev.get(tch) else ''))
    # the day's essentials from scripts/news_digest.py (on Monday, the week before); else the three most relevant articles
    dg = load('news_digest.json') or {}
    ed = dg.get('weekly') if today.weekday() == 0 and (dg.get('weekly') or {}).get('week') == (today - timedelta(days=today.weekday())).isoformat() else None
    heading = 'La semaine en 5 sujets' if ed else 'L’essentiel'
    ed = ed or (dg.get('daily') if (dg.get('daily') or {}).get('date') == today.isoformat() else None)
    if ed:
        for x in ed.get('items') or []:
            lines.append((x.get('text') or x.get('title') or '', x.get('link') or SITE, ' · '.join((x.get('sources') or [])[:2])))
        for p in ed.get('posts') or []:
            lines.append(('LinkedIn · ' + (p.get('author') or '') + (' : ' + p['note'] if p.get('note') else ''), p.get('url') or SITE, 'post'))
    else:
        heading = 'Dans l’actualité'
        news = sorted([i for i in ((load('news.json') or {}).get('items') or []) if (i.get('impact') or 0) >= 3 and not i.get('noai')], key=lambda i: -(i.get('impact') or 0))[:3]
        for i in news:
            lines.append((i.get('title') or '', i.get('link') or SITE, i.get('source') or ''))
    return today, rows, lines, heading


def render(today, rows, lines, heading='Dans l’actualité'):
    subject = f'PowerKlock · {frday(today)}' + (f' · spot {rows[0][1]}' if rows else '')
    text = '\n'.join(f'{a} : {b}  {c}' for a, b, c in rows) + '\n\n' + '\n'.join(f'• {t} ({src}) {u}' for t, u, src in lines) + f'\n\n{SITE}#today\n'
    tr = ''.join(f'<tr><td style="padding:7px 10px;color:#5F738A">{a}</td><td style="padding:7px 10px;font-weight:700;color:#13202E;white-space:nowrap">{b}</td>'
                 f'<td style="padding:7px 10px;color:#5F738A;font-size:13px">{c}</td></tr>' for a, b, c in rows)
    li = ''.join(f'<li style="margin:0 0 6px"><a href="{u}" style="color:#0E9E7E;text-decoration:none">{t}</a> <span style="color:#8DA3BA;font-size:12px">{src}</span></li>' for t, u, src in lines)
    html = (f'<div style="font-family:Inter,Arial,sans-serif;max-width:640px;margin:0 auto;color:#13202E">'
            f'<p style="font-size:20px;font-weight:700;margin:0 0 2px">Power<span style="color:#0E9E7E">.Klock</span></p>'
            f'<p style="color:#5F738A;margin:0 0 14px">Le point du matin · {frday(today)}</p>'
            f'<table style="border-collapse:collapse;width:100%;font-size:14px;border-top:1px solid #E6ECF2">{tr}</table>'
            + (f'<p style="font-weight:600;margin:18px 0 6px">{heading}</p><ul style="padding-left:18px;margin:0">{li}</ul>' if li else '')
            + f'<p style="margin:20px 0 0"><a href="{SITE}#today" style="background:#0E9E7E;color:#fff;padding:9px 16px;border-radius:8px;text-decoration:none;font-weight:600">Ouvrir Aujourd’hui</a></p>'
            f'<p style="color:#8DA3BA;font-size:11px;margin:18px 0 0">Sources : ENTSO-E, RTE, données de marché, PowerKlock. Prix forward = dernière cotation.</p></div>')
    return subject, text, html


# a figure and its unit stay on one line (the owner's phone, 7 Dec. 2026: « 628 » at the end of a line, « €/MWh » on the
# next; « 3 » and « °C » split the same way): a non-breaking space between them, and before « : » as French has it
UNIT_NB = re.compile(r'(\d) (?=€|\$|%|°C|GW|MW|TWh|GWh|h\b|pts?\b|points?\b)')


def esc(t):
    t = UNIT_NB.sub('\\1\u00a0', str(t or ''))
    return t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


# 7 O'Klock Tuesday to Friday at 7:00; PowerBrunch on Monday at 8:00 instead, on the week before
TITLE = {False: '7 O’Klock', True: 'PowerBrunch'}
SUB = {False: 'l’essentiel de l’énergie à 7 h', True: 'La semaine servie à point : ce qu’il fallait retenir, à lire au calme'}
SEC = {'markets': 'Marchés en 30 secondes', 'digest': 'L’essentiel', 'top': 'Les articles principaux', 'stories': 'Les sujets du jour', 'official': 'Textes officiels', 'cons': 'Consultations : à vos réponses',
       'pubs': 'Publications et rapports', 'agenda': 'Agenda', 'post': 'À lire : le post de la semaine'}


def tailor(E, pids, interests, france, n):
    """a reader's own stories, chosen among every profile's (each already written by the AI) by the subjects they ticked
    (public.news_profile.interests, the owner's choice of 24 Nov. 2026: interests, not profiles): +3 per ticked subject,
    the profile's own rank as a tie-break, +2 for France when they asked France first (−1.5 elsewhere); n stories, each once.
    pids (the older profile choice) only breaks ties now."""
    pool, seen = [], set()
    for p in list(pids) + [p for p in E['profiles'] if p not in pids]:
        for k, st in enumerate(E['profiles'][p].get('stories') or []):
            if st['link'] in seen:
                continue
            seen.add(st['link'])
            tags = set(st.get('tags') or [])
            sc = 3 * len(tags & set(interests)) - 0.3 * k + (0.5 if p in pids else 0)
            if france:
                sc += 2 if 'fr' in tags else -1.5
            if st['link'] == E.get('pinned'):
                sc += 100       # the admin's pinned story leads every edition
            pool.append((sc, dict(st, short=E['profiles'][p]['short'][0])))
    return [st for _, st in sorted(pool, key=lambda x: -x[0])[:n]]


# the subject of an article, shown in a pill at its right: the most specific of its categories (scripts/fetch_news.py)
THEMES = [('support', 'Soutien EnR', '#FBF3DC', '#7A5B00'), ('renewables', 'Renouvelables', '#E3F4EC', '#0B6B4F'), ('gas', 'Gaz', '#FCEFE0', '#9A5B12'), ('carbon', 'Carbone', '#ECEFF3', '#3F5468'),
          ('deal', 'Transactions', '#EEE9F8', '#5B3FA0'), ('build', 'Projets', '#E6F0FA', '#1F5C99'), ('regulation', 'Régulation', '#FDECEC', '#A23B36'),
          ('markets', 'Marchés', '#E6F0FA', '#1F5C99'), ('power', 'Électricité', '#E8F6F3', '#0B7A62'), ('geopolitics', 'Géopolitique', '#F3EEE6', '#6B5530')]
CONS_T = {'cee': 'Efficacité énergétique', 'tariffs': 'Tarifs', 'grid': 'Réseau', 'market': 'Marché', 'renewables': 'Renouvelables', 'gas': 'Gaz', 'other': 'Autre'}


def pill(label, bg='#ECEFF3', fg='#3F5468'):
    return (f'<span style="font-family:Inter,Arial,sans-serif;display:inline-block;font-size:11px;font-weight:600;line-height:1;'
            f'padding:4px 8px;border-radius:999px;background:{bg};color:{fg};white-space:nowrap">{esc(label)}</span>') if label else ''


def theme_pill(tags, official=False):
    tags = tags or []
    if official:    # a text: its energy, else regulation (« financement » in a decree is not a deal)
        tags = [t for t in tags if t in ('renewables', 'gas', 'carbon')] or ['regulation']
    for k, lab, bg, fg in THEMES:
        if k in tags:
            return pill(lab, bg, fg)
    return ''


def render_letter(today, E, pid, mine=None, exclude=(), interests=(), france=False):
    """The newsletter (scripts/news_letter.py) for one or several reading profiles, as an e-mail: inline styles and
    tables, which every mail client shows the same way. Rising prices in red, falling in green, as on the site.
    Several profiles: the stories of each, once each, in the order of the first profile's sections."""
    pids = [p for p in ([pid] if isinstance(pid, str) else pid) if p in E['profiles']] or [next(iter(E['profiles']))]
    ed = dict(E['profiles'][pids[0]])
    wk = bool(E.get('weekly'))
    stories, seen = [], set()
    for p in pids:
        for st in E['profiles'][p].get('stories') or []:
            if st['link'] not in seen:
                seen.add(st['link'])
                stories.append(dict(st, short=E['profiles'][p]['short'][0]))
    ed['stories'] = stories
    # every edition chooses among every profile's stories: the reader's ticked subjects and France first rank them, and an
    # edition without either (the general one, the site's Newsletter tab) still gets 10, not one profile's 2 or 3
    # (the owner, 25 Nov. 2026: « deux articles c'est trop peu »)
    ed['stories'] = tailor(E, pids, interests, france, 14 if E.get('weekly') else 10)
    seen = {st['link'] for st in ed['stories']}
    if interests or len(pids) > 1:
        ed['name'] = ['Vos sujets', 'Your subjects']
    # an article shown once: the main articles leave out the stories and the essentials already in the e-mail
    shown = seen | {x.get('link') for x in ((E.get('digest') or {}).get('items') or [])}
    E = dict(E, top=[o for o in E.get('top') or [] if o['link'] not in shown])
    # a reader's words to leave out (public.news_profile.exclude): stories and articles that contain one are dropped
    if exclude:
        rx = re.compile('|'.join(r'\b' + re.escape(w) + r'\b' for w in exclude), re.I)
        keep = lambda o: not rx.search(o.get('title') or '')  # noqa: E731
        ed['stories'] = [st for st in ed.get('stories') or [] if keep(st)]
        E = dict(E, top=[o for o in E.get('top') or [] if keep(o)], pubs=[o for o in E.get('pubs') or [] if keep(o)])
    return journal(today, E, ed, wk, mine)


# theme of a story: its most specific category, as a coloured word above the title
TH = [('support', 'Soutien EnR', '#7A5B00'), ('renewables', 'Renouvelables', '#0B6B4F'), ('gas', 'Gaz', '#9A5B12'), ('carbon', 'Carbone', '#3F5468'), ('deal', 'Transactions', '#5B3FA0'),
      ('build', 'Projets', '#1F5C99'), ('regulation', 'Régulation', '#B8322D'), ('markets', 'Marchés', '#1F5C99'), ('power', 'Électricité', '#0B7A62'),
      ('geopolitics', 'Géopolitique', '#6B5530')]


def theme_of(tags):
    for k, lab, col in TH:
        if k in (tags or []):
            return lab, col
    return '', '#6B6B6B'


WEATHER_ICON = {'sun': 'icon_sun.png', 'cloud': 'icon_cloud.png', 'storm': 'icon_storm.png'}


# the newsletter on the site's dark background (the owner's choice, 24 Nov. 2026): the light palette of journal() mapped
# to the site's colours, the price tiles one step lighter than the page
DARK = [('background:#0a0e13;border-radius:10px', 'background:#151c24;border:1px solid #243447;border-radius:10px'),
        ('background:#F1F1EF', 'background:#05080b;color:#E8EEF4'), ('background:#FFFFFF', 'background:#0a0e13;color:#E8EEF4'),
        ('color:#121212', 'color:#E8EEF4'), ('color:#383838', 'color:#C9D5E0'), ('color:#6B6B6B', 'color:#9FB0C0'),
        ('color:#8A8A8A', 'color:#7A93AB'), ('#0B7A62', '#14D3A9'), ('#B8322D', '#ED6965'), ('#1F5C99', '#6CB4F5'),
        ('#EBEBEB', '#1e2d3d'), ('#F2F2F2', '#1a2532'), ('#F7F7F5', '#151c24')]


GENERIC = re.compile(r"(?i)^\s*(l.|un |une |des |les |le |la )?(impacts?|int[ée]r[êe]ts?|enjeux?|opportunit[ée]s?|cons[ée]quences?|effets?|nouvel(le)?s?|"
                     r"analyser|[ée]tudier|pr[ée]voir|surveiller|suivre|[àa] suivre|anticiper|v[ée]rifier|implications?|potentiel)\b")

def dark(html):
    for a, b in DARK:
        html = html.replace(a, b)
    # mail clients do not pass the text colour into tables: give every cell the light default, its own colour still wins
    return html.replace('<td style="', '<td style="color:#E8EEF4;').replace('<td>', '<td style="color:#E8EEF4">')


BG = re.compile(r'<(td|table)\b((?:(?!bgcolor)[^>])*?)style="([^"]*?)background:(#[0-9A-Fa-f]{6})')


def outlook(html):
    """Outlook (and a mail forwarded from Gmail to Outlook) keeps a cell's colour only from the old bgcolor attribute:
    every cell or table with a background in its style gets the same colour as bgcolor"""
    return BG.sub(lambda m: f'<{m[1]} bgcolor="{m[4]}"{m[2]}style="{m[3]}background:{m[4]}', html)


KEEP_TAG = re.compile(r'<(\w+)([^<>]*?)\sstyle="([^"]*)"')


def keep_dark(html):
    """the dark band and its tiles kept in their colours by the mail clients that recolour a mail in dark mode (the owner,
    4 Dec. 2026: the band and the tiles came out light grey-blue with dark text): every element of a dark block that has
    its own text or background colour gets a class naming that colour (pkc… text, pkb… background); dark_css() gives
    the colour back with !important where Outlook.com, the new Outlook and the Outlook apps recolour (they mark what they
    changed with data-ogsc / data-ogsb) and where a client applies prefers-color-scheme: dark (Apple Mail, Outlook iOS,
    Android and Mac). Only the dark blocks: the white body follows the reader's dark mode as before"""
    def tag(m):
        c = re.findall(r'(?:^|;)\s*color:\s*#([0-9A-Fa-f]{6})', m[3])
        b = re.findall(r'(?:^|;)\s*background:\s*#([0-9A-Fa-f]{6})', m[3])
        # the tiles' bar and the band's rule: border-left / border-bottom (pkl…, pku…)
        e = [('pk' + 'lu'[k] + x.lower()) for k, side in enumerate(('left', 'bottom')) for x in re.findall(rf'border-{side}:\s*\d+px solid #([0-9A-Fa-f]{{6}})', m[3])[-1:]]
        cls = ' '.join((['pkc' + c[-1].lower()] if c else []) + (['pkb' + b[-1].lower()] if b else []) + e)
        if not cls:
            return m[0]
        attrs = m[2].replace('class="', f'class="{cls} ', 1) if 'class="' in m[2] else f'{m[2]} class="{cls}"'
        return f'<{m[1]}{attrs} style="{m[3]}"'
    return KEEP_TAG.sub(tag, html)


def dark_css(html):
    """the rules that give keep_dark()'s colours back, each kind in a <style> of its own: a client that does not know a
    selector (Gmail and [data-ogsc]) may drop the whole block, never the others"""
    cs = sorted(set(re.findall(r'\bpkc([0-9a-f]{6})\b', html)))
    bs = sorted(set(re.findall(r'\bpkb([0-9a-f]{6})\b', html)))
    ls = sorted(set(re.findall(r'\bpk([lu][0-9a-f]{6})\b', html)))
    if not cs and not bs:
        return ''
    col = lambda sel: ''.join(sel(f'.pkc{x}') + f'{{color:#{x}!important}}' for x in cs)  # noqa: E731
    # the background colour alone: a background-image (PowerBrunch's band gradient, light_only's) stays as written
    bg = lambda sel: ''.join(sel(f'.pkb{x}') + f'{{background-color:#{x}!important}}' for x in bs)  # noqa: E731
    bd = lambda sel: ''.join(sel(f'.pk{x}') + f'{{border-{"left" if x[0] == "l" else "bottom"}-color:#{x[1:]}!important}}' for x in ls)  # noqa: E731
    og = lambda a: lambda k: f'[data-og{a}] {k},{k}[data-og{a}]'  # noqa: E731
    return (f'<style>@media (prefers-color-scheme:dark){{{col(lambda k: k)}{bg(lambda k: k)}{bd(lambda k: k)}}}</style>'
            f'<style>{col(og("sc"))}{bg(og("sb"))}{bd(og("sb"))}</style>')


def src_line(h):
    """the outlet of a story, and when several outlets report the same news (fetch_news.py › cluster_stories) the count and
    the others, plainly (the owner, 4 Dec. 2026: « très clair qu'il y a plusieurs articles sur le sujet »)"""
    src = list(dict.fromkeys(h.get('sources') or []))
    if len(src) < 2:
        return esc(src[0]) if src else ''
    return (f'{esc(src[0])} · <b style="color:#0B7A62">{len(src)} articles sur cette information</b> : aussi chez '
            + esc(', '.join(src[1:4])) + (f' et {len(src) - 4} autres' if len(src) > 4 else ''))


def tile_label(t):
    """a tile's label on one line in every mail client (the owner, 25 Nov. 2026: tiles of unequal sizes): short words,
    the same meaning (« Spot France aujourd'hui » → « Spot France », « Garanties d'origine 2027 » → « GO 2027 »)"""
    # « Cal 27 France » → « Cal 27 FR »: cut to « Cal 27 Fra… » on a phone (7 Dec. 2026)
    # « aujourd'hui » is left out: the tile's « vs veille » line says it is today's price (27 Nov.: cut on a phone)
    for a, b in ((" aujourd'hui", ""), (" aujourd’hui", ""), ("Garanties d'origine", "GO"), ("Garanties d’origine", "GO"),
                 ("Pointe − base", "Pointe−base"), ("Cal 27 France", "Cal 27 FR"), ("Cal 28 France", "Cal 28 FR")):
        t = t.replace(a, b)
    return t[:22]


def winter_block(E, f):
    """« Les repères de l'hiver » under the brief (the owner, 15 Dec. 2026: « ligne mais pas tuiles », « plus dense pour
    les traits », « un truc qui marche bien sur portable »): one line per figure (name at left, value and its point of
    comparison at right), a thick bar under it, its fill the current level and a white mark the reference (the
    operator's forecast, last year, the average, the normal); the bar red when the figure pushes prices up, green when
    it eases them, grey when neutral. A long comparison (Norway with Gassco's outages) goes under the value on a phone
    rather than widening the mail. Figures without a gauge (the gas plant cost) are one sentence under the bars.
    Computed by scripts/news_letter.py › winter_marks; absent when the edition has none."""
    W = [w for w in E.get('winter') or [] if w.get('line')]
    S = [w['sentence'] for w in E.get('winter') or [] if w.get('sentence')]
    if not W and not S:
        return ''
    col = {'up': '#ED6965', 'down': '#14D3A9'}

    def bar(l, c):
        mx = l.get('max') or 100
        a, r = max(0, min(100, l['val'] / mx * 100)), max(0, min(100, l['ref'] / mx * 100))
        a, r = min(a, 99), min(r, 99)     # room for the mark and the last cell, which takes what is left
        cell = lambda w, bg, last=False: '' if w <= 0.2 and not last else (f'<td{"" if last else f' width="{w:.1f}%"'} bgcolor="{bg}" style="height:12px;padding:0;background:{bg};'  # noqa: E731
                                                                         f'font-size:0;line-height:0">&nbsp;</td>')
        # the white mark is a cell of its own, white twice over: its background and its two side borders. A mail client
        # in dark mode recolours backgrounds and leaves borders: when it turns everything over (Gmail on iPhone) the
        # track goes light and the mark's centre dark; when it darkens only what is light (Gmail on Android) the centre
        # goes dark on the dark track and the white borders remain. A single white border, as before 18 Dec. 2026, ended
        # up white on a track turned light. (#ffffff in small letters: dark() turns « background:#FFFFFF », the articles'
        # white, into the band's colour)
        mark = ('<td width="2" bgcolor="#ffffff" style="width:2px;height:12px;padding:0;background:#ffffff;border-left:1px solid #ffffff;border-right:1px solid #ffffff;'
                'font-size:0;line-height:0">&nbsp;</td>')
        s_ = (cell(a, c) + cell(r - a, '#26313C') + mark + cell(0, '#26313C', True)) if r >= a else (cell(r, c) + mark + cell(a - r, c) + cell(0, '#26313C', True))
        return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;table-layout:fixed;margin:3px 0 2px"><tr>{s_}</tr></table>'
    rows = ''.join(
        f'<tr><td style="padding:5px 0 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>'
        f'<td style="{f};font-size:13px;line-height:17px;color:#C9D5E0">{esc(w["label"])}</td>'
        f'<td align="right" style="{f};font-size:13px;line-height:17px"><b style="color:#FFFFFF;white-space:nowrap">{esc(w["line"]["value"])}</b>'
        f' <span style="color:#8FA1B3;font-size:11.5px;white-space:nowrap">· {esc(w["line"]["cmp"])}</span></td></tr></table>'
        + bar(w['line'], col.get(w.get('tone'), '#8FA1B3')) + '</td></tr>' for w in W)
    return (f'<p style="{f};margin:18px 0 4px;font-size:11px;font-weight:700;letter-spacing:1px;color:#14D3A9;text-transform:uppercase">Les repères de l’hiver</p>'
            + (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">{rows}</table>' if rows else '')
            + ''.join(f'<p style="{f};margin:6px 0 0;font-size:13px;line-height:1.5;color:#C9D5E0">{esc(x)}</p>' for x in S)
            + f'<p style="{f};font-size:11px;color:#8A8A8A;margin:3px 0 0">Trait blanc : repère. Rouge : pousse les prix à la hausse, vert : à la baisse. '
            f'ENTSO-E, GIE AGSI+, ENTSOG TP (transparency.entsog.eu), Gassco (umm.gassco.no), EDF, ICE, Open-Meteo.</p>')


def journal(today, E, ed, wk, mine):
    """7 O'Klock and PowerBrunch « façon journal » (approved 19 Nov. 2026), a black band at the top and the stories on white (24 Nov.), the price tiles, the lead
    story with its chart, the figure of the day (or the week's chart on Monday), the other stories, in brief, the days
    ahead. Images are attached to the mail (cid:), so they show without loading anything from the web."""
    f = 'font-family:Inter,Arial,Helvetica,sans-serif'
    serif = "font-family:Georgia,'Times New Roman',serif"
    mono = 'font-family:Menlo,Consolas,monospace'
    kick = lambda t, col='#6B6B6B': f'<p style="{f};font-size:11px;font-weight:700;letter-spacing:1px;color:{col};margin:0 0 6px;text-transform:uppercase">{t}</p>'  # noqa: E731
    row = lambda inner, bg='#FFFFFF': f'<tr><td style="padding:18px 22px;border-bottom:1px solid #EBEBEB;background:{bg}">{inner}</td></tr>'  # noqa: E731
    a = lambda u, t, st='': f'<a href="{esc(u)}" style="color:#121212;text-decoration:none;{st}">{esc(t)}</a>'  # noqa: E731
    green = 'color:#0B7A62'
    short = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
    jours = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.']
    ddm = lambda d: f'{int(str(d)[8:10])} {short[int(str(d)[5:7]) - 1]}'  # noqa: E731
    imgs = []

    def img(rel, alt, width=636):
        name = os.path.basename(rel)
        imgs.append(rel)
        return f'<img src="cid:{esc(name)}" alt="{esc(alt)}" width="{width}" style="display:block;width:100%;max-width:{width}px;height:auto;border:0">'

    # ── header: brand, date, headline, brief, tiles ──
    cells = []
    for r in E.get('markets') or []:
        c = r.get('chg') or 0
        up = (c < 0) if r.get('hours') else (c > 0)
        col = '#9FB0C0' if not c else '#ED6965' if up else '#14D3A9'
        if r.get('hours'):
            ch = '' if r.get('chg') is None else 'stable' if not c else ('▲ +' if c > 0 else '▼ −') + n(abs(c), 0) + ' h'
        elif r.get('show') == 'abs':
            ch = '' if r.get('chg') is None else ('▲ +' if c > 0 else '▼ −') + n(abs(c), 1) + ' €'
        else:
            ch = '' if r.get('pct') is None else ('▲ +' if c > 0 else '▼ −' if c < 0 else '') + n(abs(r['pct']), 1) + ' %'
        val = n(r['value'], 0 if r.get('hours') and float(r['value']).is_integer() else 1 if r.get('hours') else 2) + (' h' if r.get('hours') else '')
        # against what (the owner, 26 Nov. 2026: « augmentation : dire vs quoi »): the day before for the day's prices, the
        # previous session for the forwards and gas, the previous quote for the guarantees of origin, the week on Monday
        lab0 = r['label'][0]
        # short enough to stay on one line in a phone's tile (the owner, 27 Nov. 2026)
        # the two dates compared, « 24/11 vs 17/11 » (the owner, 27 Nov. 2026): today's spot, yesterday's close and last
        # week's GO quote are not of the same day
        dm = lambda d: f'{d[8:10]}/{d[5:7]}'  # noqa: E731
        # under the name, what the figure is (« livraison 18/12 » for the day's prices, « clôture 17/12 » for forwards,
        # gas and guarantees of origin); beside the change, the date compared alone (the owner, 18 Dec. 2026, mock-up A)
        spotlike = bool(r.get('hours') or re.search(r"aujourd|Spot|Pointe", lab0))
        kind = '' if wk or not r.get('d') else ('livraison ' if spotlike else 'clôture ') + dm(r['d'])
        vs = ('sur 7 j' if wk else f'vs {dm(r["ref_d"])}' if r.get('d') and r.get('ref_d') else
              'vs veille' if r.get('hours') or re.search(r"aujourd|Spot|Pointe", lab0) else 'vs cotation' if re.search(r"Garanties|GO ", lab0) else 'vs séance')
        # the unit, the change and « vs … » each on a line of its own in every tile (the owner, 27 Nov. 2026: on a phone
        # the change sat beside the unit in some tiles and under it in others, and « vs cotation préc. », kept on one
        # line, pushed the last tile out of the band)
        sub = esc(r['sub'][0]) if r.get('sub') else '' if r.get('hours') else esc(r['unit'])
        # Outlook (Word) ignores display:block, padding and background on a link: the tile is a cell of its own, its
        # background given twice (bgcolor for Outlook, style for the others), each line its own link
        href = f'{SITE}#{esc(r.get("page") or "today")}'
        # the tiles as cards (the owner, 4 Dec. 2026, mock-up B): a bar on the left in the colour of the change (red up,
        # green down, grey stable), the figure in a plain bold face with its unit beside it, the change in a pill and the
        # dates compared on the same line; the old monospace figures and five lines read as a technical dashboard.
        # Without the <style> (Gmail for other accounts' addresses) the unit and the dates wrap under the figure and the
        # pill instead of running into the next tile: each piece unbreakable, the lines free to wrap; Outlook (Word)
        # pads no span, so the pill gets a space on each side there
        pill_bg = '#1e2d3d' if not c else '#3A1D20' if up else '#0E3A31'
        unit = f' <span class="tunit" style="{f};font-size:12px;line-height:16px;font-weight:400;color:#9FB0C0;white-space:nowrap">{sub}</span>' if sub else ''
        cells.append(f'<td width="33%" style="padding:4px;vertical-align:top"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;table-layout:fixed"><tr>'
                     f'<td class="tcard" height="92" bgcolor="#121a23" style="background:#121a23;border-left:3px solid {col};border-radius:4px;padding:9px 8px 9px 11px;vertical-align:top">'
                     f'<div style="{f};font-size:12px;line-height:16px;color:#9FB0C0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><a href="{href}" style="color:#9FB0C0;text-decoration:none">{esc(tile_label(r["label"][0]))}</a></div>'
                     + (f'<div style="{f};font-size:10.5px;line-height:14px;color:#7A93AB;white-space:nowrap">{kind}</div>' if kind else '')
                     +                      f'<div style="{f};font-size:22px;line-height:28px;font-weight:700;color:#FFFFFF;margin:2px 0 3px;font-variant-numeric:tabular-nums"><a href="{href}" style="color:#FFFFFF;text-decoration:none;white-space:nowrap">{val.removesuffix(" h") if r.get("hours") else val}</a>{unit if not r.get("hours") else f' <span class="tunit" style="{f};font-size:12px;line-height:16px;font-weight:400;color:#9FB0C0;white-space:nowrap">h</span>'}</div>'
                     + (f'<div style="{f};font-size:11.5px;line-height:18px"><span style="background:{pill_bg};color:{col};font-weight:600;padding:1px 6px;border-radius:9px;white-space:nowrap"><!--[if mso]>&nbsp;<![endif]-->{"● " + ch if ch == "stable" else ch}<!--[if mso]>&nbsp;<![endif]--></span> <span class="tvs" style="color:#7A93AB;white-space:nowrap">{vs}</span></div>' if ch else '')
                     + '</td></tr></table></td>')
    tiles = ''.join('<tr>' + ''.join(cells[i:i + 3]) + '<td></td>' * (3 - len(cells[i:i + 3])) + '</tr>' for i in range(0, len(cells), 3))
    srcs = ', '.join(sorted({r.get('src') for r in E.get('markets') or [] if r.get('src')}))
    brief_sep = f'</p><p style="{f};margin:10px 0 0;font-size:15.5px;line-height:1.6;color:#121212">'   # the brief's second paragraph
    kk = lambda t, top=18: f'<p style="{f};margin:{top}px 0 6px;font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:700;{green}">{t}</p>'  # noqa: E731
    # the top (the owner, 18 Dec. 2026): a thin line with the edition's logo and the date, then « Le point du matin »
    # in the brand's yellow, the day's headline in the articles' serif and the brief, above the prices (the reading
    # before the figures); the three blocks under the same kind of heading. Without a headline (weekly, or a brief
    # the morning task did not write) the text follows the heading directly
    ttl = E.get('brief_title') if E.get('brief') else None
    # no price weather at the top any more (the owner, 18 Dec. 2026: « pas convaincu de l'ajout dans le mail »): the
    # Spot France tile gives the day's move just below
    head = (f'<tr><td style="padding:18px 22px 16px;background:#0a0e13;border-radius:12px 12px 0 0;border-bottom:2px solid #F5E663">'
            # the edition's own logo (the owner, 18 Dec. 2026: « je veux que ce soit l'image de marque », L5b): « 7 O'Klock »
            # in the wordmark's face, PowerKlock's clock in place of the O (assets/logo-7oklock.png), the date beside it;
            # PowerBrunch keeps PowerKlock's logo and its name until it has its own
            f'<table role="presentation" width="100%" style="border-collapse:collapse;border-bottom:1px solid #1E2A36"><tr><td style="vertical-align:middle;padding-bottom:12px"><a href="{SITE}" style="color:#FFFFFF;text-decoration:none">'
            + (img("../assets/logo-header-beta.png", "PowerKlock", 118).replace("display:block;width:100%;max-width:118px", "display:inline-block;width:118px;vertical-align:middle;color:#FFFFFF;font-weight:700") if wk else
               img("../assets/logo-7oklock.png", "7 O’Klock · PowerKlock", 104).replace("display:block;width:100%;max-width:104px", "display:inline-block;width:104px;vertical-align:middle;color:#FFFFFF;font-weight:700;font-size:20px"))
            + f'</a></td><td style="{f};font-size:12px;color:#6B6B6B;text-align:right;vertical-align:middle;white-space:nowrap;padding-bottom:12px">{"<b style=" + chr(34) + "color:#121212" + chr(34) + ">" + TITLE[wk] + "</b> · " if wk else ""}{DAYS[today.weekday()][:3]}. {today.day} {MSHORT[today.month - 1]}</td></tr></table>'
            + (f'<p style="{f};margin:18px 0 0;font-size:11px;letter-spacing:1px;text-transform:uppercase;font-weight:700;color:#F5E663">{"La semaine" if wk else "Le point du matin"}</p>'
               + (f'<p class="fs26" style="{serif};margin:6px 0 12px;font-size:26px;line-height:1.2;font-weight:700;color:#121212">{esc(ttl)}</p>' if ttl else '<div style="height:6px;line-height:6px;font-size:6px">&nbsp;</div>')
               + f'<p style="{f};margin:0;font-size:15.5px;line-height:1.6;color:#121212">{brief_sep.join(re.sub(r"^([A-ZÀ-Ü][^:.]{1,28}) :", r"<b>\1 :</b>", esc(x)) for x in re.split(r"\n\s*\n", E["brief"]))} <a href="{SITE}#today" style="{green};font-size:13.5px;white-space:nowrap">Le détail par marché →</a></p>'
               + (f'<p style="{f};margin:6px 0 0;font-size:12.5px;color:#6B6B6B">À lire : ' + ' · '.join(f'<a href="{esc(x["link"])}" style="color:#6B6B6B">{esc(x["source"])}</a>' for x in E.get('brief_links') or []) + '</p>' if E.get('brief_links') else '')
               if E.get('brief') else '')
            + kk('Les prix de la semaine' if wk else 'Les prix du jour').replace('0 6px', '0 2px')
            + f'<table role="presentation" width="100%" style="border-collapse:collapse;table-layout:fixed">{tiles}</table>'
            + f'<p style="{f};font-size:11px;color:#8A8A8A;margin:6px 0 0">Sources : {esc(srcs)}. {"Variation sur la semaine. " if wk else ""}Chaque tuile ouvre sa page sur le site.</p>'
            + winter_block(E, f)
            + '</td></tr>')
    body = []
    # ── PowerBrunch: the week's chart first ──
    wc = None   # no chart any more (the owner's choice, 23 Nov. 2026)
    if wk and wc:
        pct = wc.get('pct')
        ttl = f'Spot France : {"−" if (pct or 0) < 0 else "+"}{abs(pct or 0):.0f} % sur la semaine' + (f', {len(wc["marks"])} événement{"s" if len(wc["marks"]) > 1 else ""} repéré{"s" if len(wc["marks"]) > 1 else ""}' if wc.get('marks') else '')
        legend = ''.join(f'<p style="{f};margin:4px 0 0;font-size:14px"><b style="display:inline-block;width:18px;height:18px;line-height:18px;border-radius:9px;background:#B8322D;color:#fff;text-align:center;font-size:11px">{m["n"]}</b> <b>{jours[date.fromisoformat(m["date"]).weekday()]} {ddm(m["date"])}</b> · {esc(m["title"])}</p>' for m in wc.get('marks') or [])
        body.append(row(kick('Le graphique de la semaine') + f'<p style="{f};margin:0 0 10px;font-size:18px;font-weight:600;color:#121212">{esc(ttl)}</p>' + img(wc['img'], ttl) + legend +
                        f'<p style="{f};margin:8px 0 0;font-size:12.5px;color:#6B6B6B">Moyennes journalières publiées, jours de livraison (ENTSO-E).' + (" Les repères situent les événements de la semaine ; ils n'expliquent pas à eux seuls le prix." if wc.get('marks') else '') + f' <a href="{SITE}#markets/spot" style="{green}">Voir sur PowerKlock</a></p>'))
    # ── the lead story with its chart ──
    def free(h):   # a paid outlet's story: the same at outlets free to read
        return (f'<p style="{f};margin:4px 0 0;font-size:12.5px;color:#6B6B6B">Aussi en accès libre : ' +
                ' · '.join(f'<a href="{esc(o["link"])}" style="{green}">{esc(o["source"])}</a>' for o in h["free"]) + '</p>') if h.get('free') else ''

    def keep(h):     # « À retenir »: the story's summary, then its concrete fact when it adds one
        w, y = (h.get('what') or '').strip(), (h.get('for_you') or '').strip()
        if h.get('section'):
            return w        # chosen by Claude: the short description alone (no « Impact » line: the owner, 25 Nov. 2026)
        if GENERIC.search(y) or len(y.split()) < 4 or y.lower()[:40] in w.lower():
            y = ''     # a generic line (« Intérêt pour les PPA ») adds nothing
        return (w + ((' ' if w[-1:] in '.!?…' else '. ') + y if y else '')) if w else y

    def report(h):   # a major publication: the report itself, on the publisher's site
        return (f'<p style="{f};margin:4px 0 0;font-size:12.5px;color:#6B6B6B">Le rapport : <a href="{esc(h["report_link"])}" style="{green};font-weight:600">'
                f'{esc(h.get("report_name") or "sur le site de l’éditeur")} ↗</a></p>') if h.get('report_link') else ''
    st = list(ed.get('stories') or [])
    if wk:     # PowerBrunch has its own layout (the owner's mockup v4, 25 Nov. 2026)
        return brunch(today, E, st, mine, keep, report, free, img, imgs)
    if st:
        h = st[0]
        lab, col = theme_of(h.get('tags'))
        ch = None   # no chart any more (the owner's choice, 23 Nov. 2026)
        chart = (f'<div style="margin:12px 0;padding:10px;border:1px solid #EBEBEB;border-radius:10px"><p style="{f};margin:0 0 6px;font-size:12.5px;font-weight:600;color:#383838">{esc(ch["title"])}</p>{img(ch["img"], ch["title"])}'
                 f'<p style="{f};margin:6px 0 0;font-size:11.5px;color:#6B6B6B">Source : {esc(ch["src"])} · <a href="{SITE}#{esc(ch["page"])}" style="{green}">voir sur PowerKlock</a></p></div>') if ch else ''
        # as Veille › Top stories on the site (a large title, the kicker in the subject's colour) on a pale green band, « À
        # retenir » in a white framed box (the owner, 25 Nov. 2026)
        body.append(row(kick(('Le sujet de la semaine' if wk else 'À la une') + (f' · {lab}' if lab else ''), col or '#0B7A62') +
                        f'<p style="{serif};margin:0 0 10px;font-size:32px;line-height:1.16;font-weight:700">{a(h["link"], h["title"])}</p>' +
                        chart + (f'<table role="presentation" width="100%" style="border-collapse:collapse;margin:{12 if chart else 6}px 0 0"><tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;border-left:4px solid #0B7A62;border-radius:0 8px 8px 0;padding:12px 14px"><p style="{f};margin:0;font-size:16.5px;line-height:1.55;color:#121212"><b style="{green}">À retenir.</b> {esc(keep(h))}</p></td></tr></table>' if keep(h) else '') +
                        f'<p style="{f};margin:10px 0 0;font-size:12.5px;color:#6B6B6B">{src_line(h)} · <a href="{esc(h["link"])}" style="{green};font-weight:600">Lire l\'article</a></p>' + report(h) + free(h), '#EEF7F3'))
    # ── the figure of the day ──
    fig = E.get('figure')
    if fig and not wk:
        body.append(row(f'<table role="presentation" style="border-collapse:collapse"><tr><td style="{mono};font-size:34px;font-weight:700;color:{"#0B7A62" if fig["dir"] == "dn" else "#B8322D"};padding-right:16px;white-space:nowrap;vertical-align:middle">{esc(fig["value"])}</td>'
                        f'<td style="vertical-align:middle">{kick("Le chiffre du jour")}<p style="{f};margin:0;font-size:15px;line-height:1.45">{esc(fig["text"])}</p></td></tr></table>'))
    # ── the other stories ──
    # the other stories by section (the owner, 25 Nov. 2026), the sections in the order of the reader's subjects (the
    # stories come sorted by them): a section heading, then its articles
    SEC = {'regulation': 'Régulation et appels d’offres', 'markets': 'Marchés, gaz et géopolitique', 'nuclear_grid': 'Nucléaire et réseau',
           'deals': 'Transactions et contrats', 'projects': 'Projets et nouvelles capacités', 'supply': 'Fourniture et consommation'}
    def sec_of(h):
        if h.get('section') in SEC:
            return h['section']
        t = set(h.get('tags') or [])
        return ('regulation' if t & {'regulation', 'support', 'official'} else 'deals' if 'deal' in t else 'projects' if t & {'build', 'renewables'}
                else 'markets' if t & {'gas', 'markets', 'geopolitics', 'carbon'} else 'supply')
    order = []
    for h in st[1:]:
        if sec_of(h) not in order:
            order.append(sec_of(h))
    rest = [h for k in order for h in st[1:] if sec_of(h) == k]
    # « Au Parlement » (the owner, 9 Dec. 2026): the adopted amendments on energy the morning task chose
    # (newsletter_brief.json › parliament, scripts/news_letter.py › claude_parliament), after the regulation articles, or
    # after the other stories when there is none; no block without them
    parl = [p_ for p_ in E.get('parliament') or [] if p_.get('link') and p_.get('what')][:3]
    parl_tag = lambda p_: ' · '.join(x for x in (p_.get('chamber'), (p_.get('status') or '').lower(), p_.get('num')) if x)  # noqa: E731
    parl_row = row(kick('Au Parlement') + ''.join(
        f'<p style="{f};margin:0;padding:8px 0;border-bottom:1px solid #F2F2F2;font-size:15px;line-height:1.45">'
        f'<span style="font-size:12px;font-weight:700;letter-spacing:.3px;color:#0B7A62;white-space:nowrap">{esc(parl_tag(p_))}</span><br>'
        f'{esc(p_["what"])} <a href="{esc(p_["link"])}" style="{green};font-size:13px;white-space:nowrap">L’amendement →</a></p>' for p_ in parl)) if parl else ''
    last_reg = max((j for j, h in enumerate(rest) if sec_of(h) == 'regulation'), default=None)
    for j, h in enumerate(rest):
        # the section's name once, as the site's headings (small capitals, a thin rule), and one subject pill by the outlet
        # instead of a second coloured label above the title (the owner, 25 Nov. 2026: two labels read badly)
        sec_head = (f'<p style="{f};margin:{0 if j == 0 else 6}px 0 12px;padding-bottom:6px;border-bottom:1px solid #D9D9D9;font-size:12px;font-weight:700;letter-spacing:1.2px;'
                    f'text-transform:uppercase;color:#383838">{SEC[sec_of(h)]}</p>') if j == 0 or sec_of(rest[j - 1]) != sec_of(h) else ''
        body.append(row(sec_head +
                        f'<p style="{serif};margin:0 0 6px;font-size:19px;line-height:1.28;font-weight:700">{a(h["link"], h["title"])}</p>' +
                        (f'<p style="{f};margin:0 0 8px;font-size:15px;line-height:1.5;color:#383838"><b style="{green}">À retenir.</b> {esc(keep(h))}</p>' if keep(h) else '') +
                        f'<p style="{f};margin:0;font-size:12.5px;color:#6B6B6B">{theme_pill(h.get("tags"))}{" " if theme_pill(h.get("tags")) else ""}{src_line(h)}</p>' + report(h) + free(h)))
        if j == last_reg and parl_row:
            body.append(parl_row)
    if parl_row and last_reg is None:
        body.append(parl_row)
    # ── your keywords ──
    if mine:
        body.append(row(kick('Vos mots-clés') + ''.join(f'<p style="{f};margin:0;padding:7px 0;border-bottom:1px solid #F2F2F2;font-size:14.5px;line-height:1.4">{a(o["link"], o["title"])} <span style="color:#6B6B6B;font-size:12px">· {esc(o["source"])}</span></p>' for o in mine)))
    # ── in brief ──
    shown = {h['link'] for h in st}
    brief = [o for o in E.get('top') or [] if o['link'] not in shown][:6 if wk else 4]
    if brief:
        def bl(o):
            lab, col = theme_of(o.get('tags'))
            return f'<p style="{f};margin:0;padding:8px 0;border-bottom:1px solid #F2F2F2;font-size:15px;line-height:1.4">' + (f'<b style="color:{col}">{lab} ·</b> ' if lab else '') + a(o['link'], o['title']) + f' <span style="color:#8A8A8A;font-size:12px">{esc(o["source"])}</span></p>'
        body.append(row(kick('La semaine en bref' if wk else 'En bref') + ''.join(bl(o) for o in brief)))
    # ── the days ahead ──
    wa = E.get('week_ahead') or []
    if wa:
        def wl(x):
            dd = date.fromisoformat(x['date'])
            left = (dd - today).days
            colr = '#B8322D' if x['kind'] == 'cons' and left <= 2 else '#0B7A62' if x['kind'] == 'event' else '#121212'
            label = ('Fin de consultation : ' if x['kind'] == 'cons' else '') + x['title']
            t_ = a(x['link'], label) if x.get('link') else esc(label)
            why = f'<br><span style="font-size:13px;color:#6B6B6B">{esc(x["text"])}</span>' if x.get('text') else ''   # what it means, for a reader who does not follow it
            return f'<tr><td style="{f};padding:5px 12px 5px 0;font-size:14px;font-weight:700;color:{colr};white-space:nowrap;vertical-align:top">{jours[dd.weekday()]} {dd.day}</td><td style="{f};padding:5px 0;font-size:14.5px;line-height:1.4">{t_}{why}</td></tr>'
        body.append(row(kick('La semaine qui vient' if wk else 'Cette semaine') + '<table role="presentation" style="border-collapse:collapse">' + ''.join(wl(x) for x in wa) + '</table>', '#F7F7F5'))
    # ── PowerBrunch: this day in past years ──
    od = E.get('on_this_day')
    if wk and od and od.get('past'):
        seq = ' · '.join(f'{x["year"]} : <b>{n(x["value"], 0)} €</b>' for x in sorted(od['past'], key=lambda x: x['year']))
        now_ = f' · cette année : <b>{n(od["today"], 0)} €</b>' if od.get('today') is not None else ''
        body.append(row(kick('Ce jour-là') + f'<p style="{f};margin:0;font-size:15px;line-height:1.5">Le spot France le {today.day} {MONTHS[today.month - 1]}, année après année : {seq}{now_} (€/MWh, moyenne du jour).</p>'))
    foot = (f'<tr><td style="padding:16px 22px 22px;background:#FFFFFF"><p style="{f};font-size:12px;color:#6B6B6B;line-height:1.6;margin:0;text-align:center">'
            f'Sujets choisis pour votre profil · résumés écrits automatiquement à partir des titres et extraits.<br>'
            f'<a href="{SITE}#intel/news" style="{green}">Voir en ligne</a> · <a href="{SITE}#intel/news" style="{green}">Changer de profil</a> · <a href="{SITE}#intel/news" style="{green}">Se désabonner</a></p></td></tr>')
    # tables only for the frame (Outlook drops a div's background and max-width): the grey page, then the 680 px column,
    # held at 680 in Outlook by its own table (the comments are invisible elsewhere)
    html = outlook('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F1EF;border-collapse:collapse"><tr><td align="center" style="padding:16px 6px">'
                   '<!--[if mso]><table role="presentation" width="680" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->'
                   '<table role="presentation" width="100%" align="center" cellpadding="0" cellspacing="0" style="max-width:680px;margin:0 auto;border-collapse:collapse;table-layout:fixed;word-wrap:break-word;overflow-wrap:anywhere;background:#FFFFFF;border-radius:12px">'
                   + keep_dark(dark(head)) + ''.join(body) + foot + '</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table>')
    text = f'{TITLE[wk]} · {frday(today)}\n\n' + '\n'.join(f'{r["label"][0]} : {n(r["value"])} {r["unit"]}' for r in E.get('markets') or []) + '\n\n' + \
        '\n'.join(f'• {h["title"]}\n  {h.get("what") or ""}\n  {h["link"]}' for h in st) + \
        ''.join(f'\n\nAu Parlement · {parl_tag(p_)}\n  {p_["what"]}\n  {p_["link"]}' for p_ in parl) + f'\n\n{SITE}#intel/news\n'
    subject = f'{TITLE[wk]} · {frday(today)}' if not wk else f'PowerBrunch · la semaine du {frday(today - timedelta(days=7))}'
    return subject, text, html + ''.join(f'<!--img:{x}-->' for x in dict.fromkeys(imgs))


# ── PowerBrunch, the Monday edition (the owner's mockup v4, 25 Nov. 2026): a dark band in the site's colours, the week
# in one sentence, the three things to remember, the figure of the week, the week in figures, the week ahead, then one
# block per theme, the analysis first and its articles below ──
BRUNCH_SEC = [('prices', 'Prix et forwards'), ('gas', 'Gaz et géopolitique'), ('regulation', 'Régulation et appels d’offres'),
              ('nuclear_grid', 'Nucléaire et réseau'), ('deals', 'Transactions et contrats'), ('projects', 'Projets et nouvelles capacités'),
              ('supply', 'Fourniture et consommation')]
# the brief's topics (« Prix : … ») go to the theme whose words they use
BRUNCH_TOPIC = [('gas', r'gaz|ttf|peg|gnl|g[ée]opoli|p[ée]trole|brent|carbone|co2|eua'), ('nuclear_grid', r'nucl[ée]|edf|r[ée]seau|rte|hydro'),
                ('regulation', r'r[ée]gul|cre|appel|arr[êe]t[ée]|d[ée]cret|bruxelles|soutien|loi'), ('deals', r'ppa|contrat|transaction'),
                ('supply', r'fourni|tarif|consomm|client'), ('projects', r'projet|capacit|stockage|batter'), ('prices', r'.')]


def brunch_sec(h):
    """an article's theme in PowerBrunch: the newsletter's sections, markets split into prices and gas/geopolitics"""
    t = set(h.get('tags') or [])
    sec = h.get('section')
    if sec == 'markets':
        return 'gas' if t & {'gas', 'geopolitics', 'carbon'} else 'prices'
    if sec in ('regulation', 'nuclear_grid', 'deals', 'projects', 'supply'):
        return sec
    # no section from Claude: the most specific subject first (a PPA is a deal before it is a market story)
    return ('regulation' if t & {'regulation', 'support', 'official'} else 'deals' if 'deal' in t else 'projects' if t & {'build', 'renewables'}
            else 'gas' if t & {'gas', 'geopolitics', 'carbon'} else 'prices' if t & {'markets', 'power'} else 'supply')


def spot_weeks(today):
    """the French spot's average over the last full week (Monday to Sunday before today) and the week before, published
    daily averages (data/history/summary_fr.json › avg), or None"""
    try:
        rows = {r['d']: r['avg'] for r in load('history', 'summary_fr.json')['zones']['FR'] if r.get('avg') is not None}
    except (TypeError, KeyError):
        return None
    end = today - timedelta(days=today.weekday() + 1)      # last Sunday
    wk = lambda e: [rows[str(e - timedelta(days=k))] for k in range(7) if str(e - timedelta(days=k)) in rows]  # noqa: E731
    a, b = wk(end), wk(end - timedelta(days=7))
    if len(a) < 5 or len(b) < 5:
        return None
    return sum(a) / len(a), sum(b) / len(b), end


def brunch_fig(v, unit):
    """a PowerBrunch figure rounded for reading (the owner, 7 Dec. 2026: « pas trop de décimales »): prices of 100 or more
    without decimals, below that one decimal; percentages one decimal; hours whole"""
    if v is None:
        return '–'
    if unit == 'h':
        return n(v, 0)
    if unit == '%':
        return n(v, 1)
    return n(v, 0 if abs(v) >= 100 else 1)


def brunch_tone(r):
    """the colour of a week's change, as js/kpi-tone.js on the site: rise red, fall green, grey when steady (under 0.5 %,
    or under 0.1 point for a level in %) or without a comparison; (text, pill background, ▲/▼ text)"""
    pct, c = r.get('pct'), r.get('chg')
    if pct is None and c is None:
        return '#6B6B6B', '#EEEEEC', ''
    steady = abs(pct) < 0.5 if pct is not None else abs(c) < 0.1
    up = (c if c is not None else pct) > 0
    t = (n(abs(pct), 1) + ' %') if pct is not None else (n(abs(c), 1) + ' pt')
    if steady:
        return '#6B6B6B', '#EEEEEC', '● stable'
    return ('#B8322D', '#FBEDEC', '▲ +' + t) if up else ('#0B7A62', '#E5F3EE', '▼ −' + t)


BF = 'font-family:Inter,Arial,Helvetica,sans-serif'
BNUM = BF + ';font-variant-numeric:tabular-nums'


def brunch_card(label, val, unit, col, pbg, t, vs, bar, per=2):
    """one light card of PowerBrunch (the key figures, the price build, the dossier's figures): the label, the figure in
    bold with its unit beside it, the change in a pill and what it compares, a bar on the left in the colour of the change"""
    pill_ = (f'<span style="background:{pbg};color:{col};font-weight:600;padding:2px 7px;border-radius:9px;white-space:nowrap"><!--[if mso]>&nbsp;<![endif]-->{t}<!--[if mso]>&nbsp;<![endif]--></span> ' if t else '')
    return (f'<td class="stk" width="{100 // per}%" style="padding:4px;vertical-align:top"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;table-layout:fixed"><tr>'
            f'<td height="74" bgcolor="#F7F7F5" style="background:#F7F7F5;border-left:3px solid {bar};border-radius:4px;padding:10px 12px;vertical-align:top">'
            f'<div style="{BF};font-size:12px;line-height:16px;color:#6B6B6B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">{esc(label)}</div>'
            f'<div style="{BNUM};font-size:20px;line-height:26px;font-weight:700;color:#121212;margin:3px 0 4px;white-space:nowrap">{esc(val)}'
            + (f' <span style="{BF};font-size:12px;font-weight:400;color:#6B6B6B">{esc(unit)}</span>' if unit else '') + '</div>'
            + (f'<div style="{BNUM};font-size:11.5px;line-height:18px">{pill_}<span style="color:#8A8A8A">{esc(vs)}</span></div>' if pill_ or vs else '')
            + '</td></tr></table></td>')


def brunch_grid(cells, per=2):
    if not cells:
        return ''
    trs = ''.join('<tr>' + ''.join(cells[i:i + per]) + f'<td class="stk" width="{100 // per}%"></td>' * (per - len(cells[i:i + per])) + '</tr>' for i in range(0, len(cells), per))
    return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;table-layout:fixed;margin:6px 0 0">{trs}</table>'


def brunch_chart(ch, img, width=636):
    """a chart at full width with its one-line caption: what it shows, the source, the link to its page"""
    page = ch.get('page') or 'today'
    return (f'<a href="{SITE}#{esc(page)}" style="text-decoration:none">{img(ch["img"], ch["title"], width)}</a>'
            f'<p style="{BF};margin:6px 0 14px;font-size:11.5px;line-height:1.4;color:#8A8A8A">{esc(ch["title"])} · {esc(ch["src"])} · <a href="{SITE}#{esc(page)}" style="color:#0B7A62">voir sur le site</a></p>')


def brunch_dossier(ds, img):
    """« Le dossier du mois » (the owner, 7 Dec. 2026: « une analyse avancée sur un sujet du mois »), as PowerBrunch shows
    it and as its preview (--dossier) shows it, the same function: a light card with a blue bar, the question and the
    answer in a lead, the key figures as cards, the analysis with its charts at full width, what to read, the sources.
    ds: data/dossiers/<date>.json with its charts drawn and its links found (scripts/news_charts.py › dossier_assets)"""
    par = lambda t: f'<p style="{BF};margin:0 0 12px;font-size:15px;line-height:1.6;color:#2A2A2A">{esc(t)}</p>'  # noqa: E731
    figs = brunch_grid([brunch_card(x.get('label') or '', x.get('value') or '', '', '#6B6B6B', '#EEEEEC', '', x.get('note') or '', '#1F5C99') for x in ds.get('figures') or []])
    links = ''.join(f'<li style="{BF};font-size:13.5px;line-height:1.5;color:#383838;margin:0 0 6px"><a href="{esc(x["link"])}" style="color:#121212;text-decoration:none;font-weight:600">{esc(x["title"])}</a>'
                    f' <span style="color:#8A8A8A;font-size:12px">· {esc(x.get("source") or "")}</span></li>' for x in ds.get('links') or [] if isinstance(x, dict))
    paras_, charts = ds.get('text') or [], [c for c in ds.get('charts') or [] if isinstance(c, dict) and c.get('img')]
    # the charts among the paragraphs: the first after the second paragraph, the next after the fourth, the rest at the end
    txt = ''.join(par(x) + (brunch_chart(charts[k // 2 - 1], img, 596) if k % 2 == 0 and 0 < k // 2 <= len(charts) else '') for k, x in enumerate(paras_, 1))
    txt += ''.join(brunch_chart(c, img, 596) for c in charts[len(paras_) // 2:])
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td bgcolor="#F8FAFC" style="background:#F8FAFC;border-left:4px solid #1F5C99;border-radius:0 10px 10px 0;padding:18px 18px 14px">'
            f'<p style="{BF};font-size:11px;font-weight:700;letter-spacing:1px;color:#1F5C99;margin:0 0 8px;text-transform:uppercase">{esc(ds.get("kicker") or "Le dossier du mois")}</p>'
            f'<p style="{BF};margin:0 0 10px;font-size:22px;line-height:1.28;font-weight:700;letter-spacing:-0.3px;color:#121212">{esc(ds["title"])}</p>'
            + (f'<p style="{BF};margin:0 0 12px;font-size:16px;line-height:1.55;font-weight:500;color:#121212">{esc(ds["lead"])}</p>' if ds.get('lead') else '')
            + (figs + '<div style="height:14px;line-height:14px;font-size:0">&nbsp;</div>' if figs else '') + txt
            + (f'<p style="{BF};margin:6px 0 6px;font-size:13px;font-weight:700;color:#121212">À lire</p><ul style="margin:0 0 8px;padding-left:18px">{links}</ul>' if links else '')
            + (f'<p style="{BF};font-size:11.5px;line-height:1.45;color:#8A8A8A;margin:6px 0 0">Sources : {esc(ds["sources"])}</p>' if ds.get('sources') else '')
            + '</td></tr></table>')


def brunch_v2(today, E, img, imgs):
    """PowerBrunch v2 (the owner's mockup, 27 Nov. 2026): the week's market analysis like the desks' notes, written by the
    morning task (newsletter_week.json › brunch), its charts from the catalogue, the week's figures computed by
    scripts/news_letter.py › week_figures. Natural professional French; prices in €/MWh.
    One sans-serif face for the text and the figures, the figures in tabular digits (the owner, 7 Dec. 2026: « harmonisation
    des typos »: Georgia titles and monospace figures beside Inter); the serif is kept for the PowerBrunch wordmark only,
    as 7 O'Klock's title"""
    B = E['brunch']
    f = 'font-family:Inter,Arial,Helvetica,sans-serif'
    num_f = f + ';font-variant-numeric:tabular-nums'
    serif = "font-family:Georgia,'Times New Roman',serif"
    green = '#0B7A62'
    kick = lambda t: f'<p style="{f};font-size:11px;font-weight:700;letter-spacing:1px;color:#383838;margin:0 0 10px;padding-bottom:6px;border-bottom:1px solid #D9D9D9;text-transform:uppercase">{esc(t)}</p>'  # noqa: E731
    row = lambda inner, bg='#FFFFFF', pad='22px 22px', bd='border-bottom:1px solid #EBEBEB;': f'<tr><td style="padding:{pad};{bd}background:{bg}">{inner}</td></tr>'  # noqa: E731
    par = lambda t: f'<p style="{f};margin:0 0 12px;font-size:15px;line-height:1.55;color:#2A2A2A">{esc(t)}</p>'  # noqa: E731
    # section titles smaller than before (the owner, 7 Dec. 2026: « titre plus petit »), in the text's face
    h3 = lambda t: f'<p style="{f};margin:0 0 10px;font-size:19px;line-height:1.3;font-weight:700;letter-spacing:-0.2px;color:#121212">{esc(t)}</p>' if t else ''  # noqa: E731
    FG = B.get('figures') or {}
    R = {r['key']: r for r in FG.get('rows') or []}
    try:
        s1, e1 = date.fromisoformat(FG['from']), date.fromisoformat(FG['to'])
    except (KeyError, ValueError):
        e1 = today - timedelta(days=today.weekday() + 1)
        s1 = e1 - timedelta(days=6)
    span = f'du {s1.day}{"" if s1.month == e1.month else " " + MONTHS[s1.month - 1]} au {e1.day} {MONTHS[e1.month - 1]}'
    fig = brunch_fig

    def chg(r):
        col, _, t = brunch_tone(r)
        return f'<span style="color:{col};white-space:nowrap">{t.replace("▲ ", "").replace("▼ ", "").replace("● ", "")}</span>' if t else ''
    # the key figures under each section, computed (never the model's)
    KF = {'power': ['spot_fr', 'peak_fr', 'neg_fr', 'spot_de'], 'forwards_gas': ['cal1', 'cal2', 'ttf', 'agsi'], 'co2_oil': ['eua', 'brent']}

    def keyfigs(key):
        """the section's key figures as light cards, two per row, one under the other on a phone (the owner, 7 Dec. 2026:
        the label, figure and change in three grey bands read as broken): as 7 O'Klock's cards, a bar on the left in the
        colour of the change, the figure in bold with its unit beside it, the change in a pill with what it compares"""
        cells = []
        for k in KF.get(key) or []:
            r = R.get(k)
            if not r:
                continue
            col, pbg, t = brunch_tone(r)
            bar = col if t and t != '● stable' else '#BDBDBD'
            vs = 'vs semaine préc.' if t else 'moyenne de la semaine' if r['unit'] != 'h' else 'sur la semaine'
            cells.append(card(r['label'], fig(r['value'], r['unit']), r['unit'], col, pbg, t, vs, bar))
        return grid(cells)

    card, grid = brunch_card, brunch_grid

    def tone_abs(c, unit, d=0, steady=0.5):
        """the colour and pill of a change given in its own unit (a premium, a spread): rise red, fall green"""
        if c is None:
            return '#6B6B6B', '#EEEEEC', ''
        if abs(c) < steady:
            return '#6B6B6B', '#EEEEEC', '● stable'
        return ('#B8322D', '#FBEDEC', f'▲ +{n(abs(c), d)} {unit}') if c > 0 else ('#0B7A62', '#E5F3EE', f'▼ −{n(abs(c), d)} {unit}')
    sg = lambda v, d=1: '–' if v is None else ('+' if v > 0 else '−' if v < 0 else '') + n(abs(v), d)  # noqa: E731
    sgr = lambda v: sg(v, 0 if v is not None and abs(v) >= 10 else 1)  # noqa: E731   a gap rounded as the figures
    FD = B.get('fundamentals') or {}
    small = lambda t, m='8px 0 0': f'<p style="{f};font-size:11.5px;line-height:1.45;color:#8A8A8A;margin:{m}">{t}</p>'  # noqa: E731

    def price_build(sec):
        """« Ce qui a fait le prix » (the owner, 7 Dec. 2026: « trop superficiel »): the French balance in GW against the
        week before, the gas plant's cost against the spot and the premium between them, the FR–DE spread, then the
        task's text; every figure computed by scripts/news_letter.py › week_fundamentals"""
        bal, gp, sp, pr, fd = FD.get('balance') or [], FD.get('gas_plant') or {}, FD.get('spot') or {}, FD.get('premium') or {}, FD.get('fr_de') or {}
        if not bal and not sec:
            return ''
        inner = kick((sec or {}).get('kicker') or 'Ce qui a fait le prix') + h3((sec or {}).get('title'))
        if gp.get('cost') is not None and sp.get('value') is not None:
            cells = []
            c, c0 = gp['cost'], gp.get('cost_prev')
            cells.append(card('Coût d’une centrale gaz', fig(c, '€/MWh'), '€/MWh', *tone_abs(None if c0 is None else c - c0, '€/MWh'), f'préc. : {fig(c0, "€/MWh")}' if c0 is not None else '', tone_abs(None if c0 is None else c - c0, '')[0], per=3))
            s0 = sp.get('prev')
            cells.append(card('Spot France, moyenne', fig(sp['value'], '€/MWh'), '€/MWh', *tone_abs(None if s0 is None else sp['value'] - s0, '€/MWh'), f'préc. : {fig(s0, "€/MWh")}' if s0 is not None else '', tone_abs(None if s0 is None else sp['value'] - s0, '')[0], per=3))
            if pr.get('value') is not None:
                p0 = pr.get('prev')
                cells.append(card('Prime de rareté', sg(pr['value'], 0), '€/MWh', *tone_abs(None if p0 is None else pr['value'] - p0, '€/MWh'), f'préc. : {sg(p0, 0)}' if p0 is not None else '', tone_abs(None if p0 is None else pr['value'] - p0, '')[0], per=3))
            inner += grid(cells, 3)
            inner += small(f'Centrale gaz de 49,13 % de rendement émettant 0,411 tCO₂/MWh : TTF ÷ 0,4913 + 0,411 × EUA, aux clôtures du {int(FD["to"][8:10])} {MOIS_C[int(FD["to"][5:7]) - 1]} '
                           f'(TTF {fig(gp.get("ttf"), "€/MWh")} €/MWh, EUA {fig(gp.get("eua"), "€/t")} €/t). Prime : spot moyen de la semaine moins ce coût.', '6px 0 14px')
        if bal:
            def tbl(xs):
                return ('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;table-layout:fixed">'
                        + ''.join(f'<tr><td style="{f};padding:6px 0;border-bottom:1px solid #F0F0EE;font-size:13.5px;line-height:1.3;color:#383838">{esc(x["label"])}</td>'
                                  f'<td width="22%" style="{num_f};padding:6px 0 6px 6px;border-bottom:1px solid #F0F0EE;font-size:13.5px;font-weight:600;color:#121212;text-align:right;white-space:nowrap">{sg(x["value"]) if x["key"] == "exchanges" else n(x["value"], 1)}</td>'
                                  f'<td width="22%" style="{num_f};padding:6px 0 6px 6px;border-bottom:1px solid #F0F0EE;font-size:12.5px;color:#6B6B6B;text-align:right;white-space:nowrap">{sg(x.get("chg"))}</td></tr>' for x in xs)
                        + '</table>')
            h = (len(bal) + 1) // 2
            inner += (f'<p style="{f};margin:0 0 4px;font-size:13px;font-weight:700;color:#121212">Bilan France <span style="font-weight:400;color:#6B6B6B">· GW, moyenne de la semaine · écart avec la semaine précédente</span></p>'
                      f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;table-layout:fixed"><tr>'
                      f'<td class="stk" width="48%" style="vertical-align:top">{tbl(bal[:h])}</td><td class="stkgap" width="4%" style="font-size:0;line-height:0">&nbsp;</td>'
                      f'<td class="stk" width="48%" style="vertical-align:top">{tbl(bal[h:])}</td></tr></table>')
        if fd.get('spread') is not None:
            inner += (f'<p style="{f};margin:10px 0 14px;font-size:14px;line-height:1.5;color:#383838"><b style="color:#121212">France − Allemagne :</b> '
                      f'{esc(sgr(fd["spread"]))} €/MWh en moyenne (semaine précédente : {esc(sgr(fd.get("prev")))} €/MWh) · mêmes prix '
                      f'{esc(n(fd.get("coupled_h") or 0, 0))} h sur 168 ({esc(n(fd.get("coupled_h_prev") or 0, 0))} h la semaine précédente)</p>')
        inner += ''.join(par(x) for x in (sec or {}).get('text') or [])
        return inner + small(esc(FD.get('src') or ''), '4px 0 0')

    def curve_line():
        """the curve's reading under the forwards (computed): next month and the year ahead against the gas plant's cost
        and the week's spot"""
        cv = FD.get('curve') or {}
        if cv.get('m1') is None or cv.get('m1_minus_cost') is None:
            return ''
        word = lambda v, a, b: f'{n(abs(v), 0)} €/MWh {a if v >= 0 else b}'  # noqa: E731
        m = cv['m1_month']
        t = (f'{MONTHS[int(m[5:7]) - 1].capitalize()} {m[:4]} cote {fig(cv["m1"], "€/MWh")} €/MWh, {word(cv["m1_minus_cost"], "au-dessus", "en dessous")} du coût d’une centrale gaz'
             + (f' et {word(-cv["spot_minus_m1"], "au-dessus", "en dessous")} du spot de la semaine' if cv.get('spot_minus_m1') is not None else '') + '.')
        if cv.get('cal1') is not None and cv.get('cal1_minus_cost') is not None:
            t += f' Le Cal {str(cv["cal1_year"])[2:]} cote {fig(cv["cal1"], "€/MWh")} €/MWh, {word(cv["cal1_minus_cost"], "au-dessus", "en dessous")} de ce coût.'
        return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:2px 0 8px"><tr><td bgcolor="#F7F7F5" style="background:#F7F7F5;border-left:3px solid #1F5C99;border-radius:0 6px 6px 0;padding:10px 14px">'
                f'<p style="{f};margin:0;font-size:14px;line-height:1.5;color:#383838"><b style="color:#121212">Lecture de la courbe.</b> {esc(t)}</p></td></tr></table>')
    # no price weather beside the title any more (the owner, 18 Dec. 2026: it repeats the Spot France tile)
    wx = ''
    head = (f'<tr><td bgcolor="#0a0e13" style="padding:18px 22px 16px;background:#0a0e13;background-image:linear-gradient(135deg,#0a0e13 55%,#0d3b32);border-radius:12px 12px 0 0;border-bottom:3px solid #14D3A9">'
            f'<p style="{f};margin:0;font-size:13px;color:#9FB0C0"><a href="{SITE}" style="color:#FFFFFF;text-decoration:none">{img("../assets/logo-header-beta.png", "PowerKlock", 130).replace("display:block;width:100%;max-width:130px", "display:inline-block;width:130px;vertical-align:middle;color:#FFFFFF;font-weight:700")}</a>'
            f'<span style="vertical-align:middle;margin-left:8px">· {frday(today)}</span></p>'
            f'<table role="presentation" width="100%" style="border-collapse:collapse;margin:12px 0 0"><tr><td style="vertical-align:bottom">'
            f'<p style="{serif};margin:0;font-size:34px;line-height:1.1;font-weight:700;color:#FFFFFF;white-space:nowrap">Power<span style="color:#14D3A9">Brunch</span></p>'
            f'<p style="{f};margin:4px 0 0;font-size:13.5px;color:#9FB0C0">L’analyse de marché de la semaine · {span}</p></td>{wx}</tr></table></td></tr>')
    def lead_p(x):
        m = re.match(r'^\s*À retenir\s*[:.]\s*(.+)$', x, re.S)
        if not m:
            return par(x)
        return (f'<table role="presentation" width="100%" style="border-collapse:collapse;margin:4px 0 0"><tr><td bgcolor="#F2F8F6" style="background:#F2F8F6;border-left:3px solid {green};border-radius:0 8px 8px 0;padding:12px 14px">'
                f'<p style="{f};margin:0;font-size:15px;line-height:1.55;color:#2A2A2A"><b style="color:#121212">À retenir.</b> {esc(m[1][0].upper() + m[1][1:])}</p></td></tr></table>')
    body = [row(f'<p style="{f};font-size:11px;font-weight:700;letter-spacing:1px;color:{green};margin:0 0 8px;text-transform:uppercase">Notre lecture de la semaine</p>'
                f'<p style="{f};margin:0 0 14px;font-size:22px;line-height:1.28;font-weight:700;letter-spacing:-0.3px;color:#121212">{esc(B["title"])}</p>' + ''.join(lead_p(x) for x in B['lead']))]
    # ── the figure of the week (the owner, 27 Nov. 2026: « le chiffre de la semaine a disparu »): the week's largest move
    #    among the spot, the Cal, gas, carbon and oil, computed by the site, on the dark tile; said as one would say it
    #    (the owner, 7 Dec. 2026: « texte un peu étonnant »), the figures rounded ──
    SAY = {'spot_fr': lambda v, p, r: f'Le spot français a fait {v} €/MWh en moyenne cette semaine, contre {p} €/MWh la semaine précédente.',
           'cal1': lambda v, p, r: f'Le {r["label"]} a fini la semaine à {v} €/MWh, contre {p} €/MWh une semaine plus tôt.',
           'ttf': lambda v, p, r: f'Le gaz TTF a fini la semaine à {v} €/MWh, contre {p} €/MWh une semaine plus tôt.',
           'eua': lambda v, p, r: f'Le quota de CO₂ a fini la semaine à {v} €/t, contre {p} €/t une semaine plus tôt.',
           'brent': lambda v, p, r: f'Le Brent a fini la semaine à {v} $/b, contre {p} $/b une semaine plus tôt.'}
    cand = [R[k] for k in SAY if R.get(k) and R[k].get('pct') is not None and R[k].get('prev') is not None]
    if cand:
        r = max(cand, key=lambda x: abs(x['pct']))
        up = r['pct'] > 0
        col = '#ED6965' if up else '#14D3A9'
        say = SAY[r['key']](fig(r['value'], r['unit']), fig(r['prev'], r['unit']), r)
        # no rule under the tile: the tile ends the block (the owner, 7 Dec. 2026: a stray line under it)
        body.append(row(keep_dark(f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td bgcolor="#0a0e13" style="background:#0a0e13;border-radius:10px;padding:16px 18px">'
                        f'<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td style="{num_f};font-size:38px;line-height:44px;font-weight:700;color:{col};padding-right:16px;white-space:nowrap;vertical-align:middle">{"+" if up else "−"}{abs(r["pct"]):.0f} %</td>'
                        f'<td style="{f};font-size:15px;line-height:1.5;color:#E8EEF4;vertical-align:middle"><b style="color:#FFFFFF">Le chiffre de la semaine.</b> {esc(say)}</td></tr></table></td></tr></table>'),
                        pad='4px 22px 22px'))
    chart = lambda ch, width=636: brunch_chart(ch, img, width)  # noqa: E731
    secs = B.get('sections') or []
    pb = next((x for x in secs if x.get('key') == 'price_build'), None)
    # « Ce qui a fait le prix » first after the lead, the figure of the week under it, then the month's dossier (the
    # owner, 7 Dec. 2026)
    pbh = price_build(pb)
    if pbh:
        body.insert(1, row(pbh))
    if (B.get('dossier') or {}).get('title'):
        body.append(row(brunch_dossier(B['dossier'], img)))
    for sec in secs:
        if sec is pb:
            continue
        inner = kick(sec.get('kicker') or '') + h3(sec.get('title'))
        if sec.get('chart'):
            inner += chart(sec['chart'])
        inner += ''.join(par(x) for x in sec['text']) + (curve_line() if sec.get('key') == 'forwards_gas' else '') + keyfigs(sec.get('key'))
        body.append(row(inner))
    # ── decision marks: where the contracts stand in their three-month range (computed), what would move prices (written) ──
    mk, RG = B.get('marks'), FG.get('ranges') or []
    if mk or RG or B.get("scenarios"):
        bars = ''
        for g in RG:
            pos = int(round(max(1, min(98, g['pos']))))
            # the owner, 29 Nov. 2026: « je comprends pas ce que représente la barre noire »: the track is the three-month
            # range from its low (left, green) to its high (right, red); the black mark is the last close (not the average),
            # and the line above says where it stands in words. Every width in % of the same 100 % table as the labels
            # under it (the owner, 7 Dec. 2026: a fixed 4 px mark pushed the TTF bar past the column in his mail client)
            # the three cells repeat their colour as a gradient: a mail client in dark mode leaves a background-image alone,
            # so the bar stays as drawn, like a chart (darkened, the pastel track swallowed the black mark; 18 Dec. 2026)
            bars += (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:8px 0 2px"><tr><td style="{f};font-size:14px;font-weight:600;color:#121212">{esc(g["label"])}</td>'
                     f'<td style="{num_f};font-size:14px;font-weight:700;color:#121212;text-align:right;white-space:nowrap">{fig(g["last"], "€/MWh")} <span style="font-weight:400;font-size:12px;color:#6B6B6B">€/MWh</span></td></tr></table>'
                     f'<p style="{f};margin:0 0 6px;font-size:12px;color:#6B6B6B">Dernier cours : à {g["pos"]:.0f} % de sa fourchette de trois mois</p>'
                     f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;table-layout:fixed"><tr>'
                     f'<td width="{pos}%" height="10" bgcolor="#DDEFE9" style="background:#DDEFE9;background-image:linear-gradient(#DDEFE9,#DDEFE9);font-size:0;line-height:0">&nbsp;</td>'
                     f'<td width="1%" height="10" bgcolor="#121212" style="background:#121212;background-image:linear-gradient(#121212,#121212);font-size:0;line-height:0">&nbsp;</td>'
                     f'<td width="{99 - pos}%" height="10" bgcolor="#F6D9D7" style="background:#F6D9D7;background-image:linear-gradient(#F6D9D7,#F6D9D7);font-size:0;line-height:0">&nbsp;</td></tr></table>'
                     f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;table-layout:fixed;margin:4px 0 14px"><tr>'
                     f'<td width="33%" style="{num_f};font-size:11.5px;color:#8A8A8A">plus bas : {fig(g["min"], "€/MWh")}</td>'
                     f'<td width="34%" style="{num_f};font-size:11.5px;color:#8A8A8A;text-align:center">moyenne : {fig(g["avg"], "€/MWh")}</td>'
                     f'<td width="33%" style="{num_f};font-size:11.5px;color:#8A8A8A;text-align:right">plus haut : {fig(g["max"], "€/MWh")}</td></tr></table>')
        ago = ' · '.join(f'{esc(g["label"])} il y a un an : {fig(g["year_ago"], "€/MWh")} €/MWh' for g in RG if g.get('year_ago') is not None)
        sc = ''
        if mk and (mk.get('up') or mk.get('down')):
            # the owner, 29 Nov. 2026: « aligne la hauteur des blocs »: the background sits on the cells of one row (a table
            # row gives its cells the same height in every mail client), with a spacer cell between them
            cell = lambda t, x, bg, bd: f'<td class="stk" width="49%" valign="top" bgcolor="{bg}" style="vertical-align:top;background:{bg};border-top:3px solid {bd};border-radius:8px;padding:12px 14px;{f};font-size:14.5px;line-height:1.55;color:#383838"><b style="display:block;color:#121212;margin-bottom:4px">{t}</b>{esc(x)}</td>'  # noqa: E731
            both = [c for c in ((cell('À la hausse', mk['up'], '#FBEFEE', '#B8322D') if mk.get('up') else ''), (cell('À la baisse', mk['down'], '#EEF7F4', green) if mk.get('down') else '')) if c]
            sc = (f'<p style="{f};margin:14px 0 8px;font-size:15px;font-weight:700;color:#121212">Ce qui ferait bouger les prix</p><table role="presentation" width="100%" style="border-collapse:separate;border-spacing:0;table-layout:fixed"><tr>'
                  + '<td class="stkgap" width="2%" style="font-size:0;line-height:0">&nbsp;</td>'.join(both) + '</tr></table>')
        # « Scénarios pour la semaine » (the owner, 7 Dec. 2026): each with its order of magnitude, the arithmetic given below
        scn = B.get('scenarios') or []
        if scn:
            sens = FD.get('sens') or {}
            sc += (f'<p style="{f};margin:16px 0 8px;font-size:15px;font-weight:700;color:#121212">Scénarios pour la semaine</p>'
                   + ''.join(f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 8px"><tr><td bgcolor="#F7F7F5" style="background:#F7F7F5;border-left:3px solid #1F5C99;border-radius:0 6px 6px 0;padding:10px 14px">'
                             f'<p style="{f};margin:0;font-size:14.5px;line-height:1.55;color:#383838"><b style="color:#121212">{esc(x.get("label") or "")}.</b> {esc(x["text"])}</p></td></tr></table>' for x in scn)
                   + (small(f'Ordres de grandeur : +10 €/MWh sur le TTF font +{n(sens["ttf_10"], 0)} €/MWh sur le coût d’une centrale gaz ; +10 €/t de CO₂ font +{n(sens["eua_10"], 1)} €/MWh.', '2px 0 0') if sens.get('ttf_10') else ''))
        body.append(row(kick('Repères pour décider') + h3((mk or {}).get('title')) + bars + ''.join(par(x) for x in (mk or {}).get('text') or []) + sc
                        + f'<p style="{f};font-size:11.5px;line-height:1.45;color:#8A8A8A;margin:10px 0 0">Barres : fourchette des clôtures des trois derniers mois, du plus bas à gauche au plus haut à droite (EEX, ICE) ; le trait noir marque le dernier cours, pas la moyenne' + (f' · {ago}' if ago else '') + '.</p>'))
    dk = B.get('desks')
    if dk:
        lean = {'up': '#B8322D', 'down': green, 'flat': '#BDBDBD'}
        th = ''.join(f'<table role="presentation" width="100%" style="border-collapse:collapse;margin:0 0 12px"><tr><td style="border-left:3px solid {lean.get(x.get("lean"), "#D9D9D9")};padding:2px 0 2px 12px">'
                     f'<p style="{f};margin:0;font-size:15px;line-height:1.55;color:#383838">'
                     + (f'<a href="{esc(x["link"])}" style="color:#121212;font-weight:700;text-decoration:none">{esc(x["desk"])}</a>' if x.get('link') else f'<b style="color:#121212">{esc(x["desk"])}</b>')
                     + (f' <span style="font-size:12px;color:#8A8A8A">· {int(x["date"][8:10])} {MOIS_C[int(x["date"][5:7]) - 1]}</span>' if x.get('date') else '')
                     + f'<br>{esc(x["text"])}</p></td></tr></table>' for x in dk['theses'])
        body.append(row(kick('Ce que disent les desks') + h3(dk.get('title')) + th
                        + (f'<p style="{f};margin:8px 0 0;font-size:15px;line-height:1.55;color:#2A2A2A"><b style="color:#121212">Notre lecture :</b> {esc(dk["reading"])}</p>' if dk.get('reading') else '')
                        + f'<p style="{f};font-size:11.5px;color:#8A8A8A;margin:10px 0 0">Source : analyses publiques des desks · synthèse PowerKlock. Trait rouge : hausse attendue ; vert : baisse.</p>'))
    you = B.get('you')
    if you:
        cell = lambda t, x: f'<td width="50%" style="vertical-align:top;padding:4px"><div style="background:#F7F7F5;border-radius:8px;padding:12px 14px;{f};font-size:15px;line-height:1.55;color:#383838"><b style="display:block;color:#121212;margin-bottom:4px">{t}</b>{esc(x)}</div></td>'  # noqa: E731
        body.append(row(kick('Ce que ça veut dire pour vous') + '<table role="presentation" width="100%" style="border-collapse:collapse;table-layout:fixed"><tr>'
                        + (cell('Acheteurs', you['buyers']) if you.get('buyers') else '') + (cell('Producteurs', you['producers']) if you.get('producers') else '') + '</tr></table>'))
    # the lists aired out (the owner, 7 Dec. 2026: « un peu dense entre bullet points »)
    li = lambda xs: '<ul style="margin:0;padding-left:20px">' + ''.join(f'<li style="{f};font-size:15px;line-height:1.55;color:#383838;margin:0 0 10px;padding-left:2px">' + (f'<b style="color:#121212">{esc(x["label"])} :</b> ' if x.get('label') else '') + f'{esc(x["text"])}</li>' for x in xs) + '</ul>'  # noqa: E731
    if B.get('watch'):
        body.append(row(kick('À surveiller cette semaine') + li(B['watch'])))
    rows = [r for r in FG.get('rows') or [] if r.get('prev') is not None]
    if rows:
        # one face with tabular digits, every figure column right-aligned and of the same width, the unit beside each
        # market's name (the owner, 7 Dec. 2026: monospace figures and a misaligned Var. column)
        td = f'{num_f};padding:8px 0 8px 8px;border-bottom:1px solid #F0F0EE;font-size:14px;text-align:right;white-space:nowrap'
        trs = ''.join(f'<tr><td style="{f};padding:8px 8px 8px 0;border-bottom:1px solid #F0F0EE;font-size:14px;line-height:1.35;color:#121212">{esc(r["label"])} <span style="font-size:11.5px;color:#8A8A8A;white-space:nowrap">{esc(r["unit"])}</span></td>'
                      f'<td style="{td};color:#121212;font-weight:600">{fig(r["value"], r["unit"])}</td>'
                      f'<td style="{td};color:#6B6B6B">{fig(r["prev"], r["unit"])}</td>'
                      f'<td style="{td}">{chg(r)}</td></tr>' for r in rows)
        th_ = lambda t, a='right', wd='': f'<td{wd} style="{f};font-size:11px;font-weight:600;letter-spacing:0.3px;color:#8A8A8A;text-align:{a};padding:0 0 6px {"0" if a == "left" else "8px"};border-bottom:1px solid #D9D9D9">{t}</td>'  # noqa: E731
        body.append(row(kick('Les chiffres de la semaine') + f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;table-layout:fixed"><tr>{th_("Marché", "left", "")}'
                        f'{th_("Semaine", "right", " width=\"20%\"")}{th_("Préc.", "right", " width=\"18%\"")}{th_("Var.", "right", " width=\"20%\"")}</tr>{trs}</table>'
                        + f'<p style="{f};font-size:11.5px;line-height:1.45;color:#8A8A8A;margin:8px 0 0">ENTSO-E, EEX, ICE, GIE · spot : moyenne des 7 jours ; terme et combustibles : dernière clôture de chaque semaine.</p>'))
    if B.get('facts'):
        body.append(row(kick('Les faits de la semaine') + li(B['facts']) + f'<p style="{f};margin:6px 0 0;font-size:14px;line-height:1.5;color:#383838">Les articles de la semaine sont dans <b>7 O’Klock</b>, ce matin à 7 h.</p>'))
    desks = ', '.join(x['desk'] for x in (dk or {}).get('theses') or [])
    foot = (f'<tr><td style="padding:18px 22px 22px;background:#FFFFFF"><p style="{f};font-size:12px;color:#6B6B6B;line-height:1.6;margin:0;text-align:center">'
            f'Analyse PowerKlock à partir de ses données (ENTSO-E, EEX, ICE, RTE, GIE)' + (f' et des notes de marché de {esc(desks)}' if desks else '') + '.<br>'
            f'<a href="{SITE}#intel/news" style="color:{green}">Voir en ligne</a> · <a href="{SITE}#intel/news" style="color:{green}">Mes préférences</a> · <a href="{SITE}#intel/news" style="color:{green}">Se désabonner</a></p></td></tr>')
    html = outlook('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F1EF;border-collapse:collapse"><tr><td align="center" style="padding:16px 6px">'
                   '<!--[if mso]><table role="presentation" width="680" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->'
                   '<table role="presentation" width="100%" align="center" cellpadding="0" cellspacing="0" style="max-width:680px;margin:0 auto;border-collapse:collapse;table-layout:fixed;word-wrap:break-word;overflow-wrap:anywhere;background:#FFFFFF;border-radius:12px">'
                   + keep_dark(head) + ''.join(body) + foot + '</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table>')
    text = f'PowerBrunch · {span}\n\n{B["title"]}\n\n' + '\n\n'.join(B['lead']) + '\n\n' + '\n\n'.join(
        (sec.get('title') or '') + '\n' + '\n'.join(sec['text']) for sec in B.get('sections') or []) + f'\n\n{SITE}#intel/news\n'
    return f'PowerBrunch · {B["title"]}', text, html + ''.join(f'<!--img:{x}-->' for x in dict.fromkeys(imgs))


def brunch(today, E, st, mine, keep, report, free, img, imgs):
    if E.get('brunch'):          # the v2 analysis when the morning task wrote it; the v1 layout below otherwise
        return brunch_v2(today, E, img, imgs)
    f = 'font-family:Inter,Arial,Helvetica,sans-serif'
    serif = "font-family:Georgia,'Times New Roman',serif"
    mono = 'font-family:Menlo,Consolas,monospace'
    green = '#0B7A62'
    jours = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.']
    kick = lambda t: f'<p style="{f};font-size:11px;font-weight:700;letter-spacing:1px;color:#383838;margin:0 0 10px;padding-bottom:6px;border-bottom:1px solid #D9D9D9;text-transform:uppercase">{t}</p>'  # noqa: E731
    row = lambda inner, bg='#FFFFFF': f'<tr><td style="padding:18px 22px;border-bottom:1px solid #EBEBEB;background:{bg}">{inner}</td></tr>'  # noqa: E731
    a = lambda u, t: f'<a href="{esc(u)}" style="color:#121212;text-decoration:none">{esc(t)}</a>'  # noqa: E731
    sw = spot_weeks(today)
    end = sw[2] if sw else today - timedelta(days=today.weekday() + 1)
    start = end - timedelta(days=6)
    span = f'semaine du {start.day}{"" if start.month == end.month else " " + MONTHS[start.month - 1]} au {end.day} {MONTHS[end.month - 1]}'
    # ── the dark band: brand, date, title in two colours ──
    head = (f'<tr><td bgcolor="#0a0e13" style="padding:18px 22px 16px;background:#0a0e13;background-image:linear-gradient(135deg,#0a0e13 55%,#0d3b32);border-radius:12px 12px 0 0;border-bottom:3px solid #14D3A9">'
            f'<p style="{f};margin:0;font-size:13px;color:#9FB0C0"><a href="{SITE}" style="color:#FFFFFF;text-decoration:none">{img("../assets/logo-header-beta.png", "PowerKlock", 130).replace("display:block;width:100%;max-width:130px", "display:inline-block;width:130px;vertical-align:middle;color:#FFFFFF;font-weight:700")}</a>'
            f'<span style="vertical-align:middle;margin-left:8px">· {frday(today)}</span></p>'
            f'<p style="{serif};margin:12px 0 0;font-size:34px;line-height:1.1;font-weight:700;color:#FFFFFF">Power<span style="color:#14D3A9">Brunch</span></p>'
            f'<p style="{f};margin:4px 0 0;font-size:13.5px;color:#9FB0C0">La semaine servie à point · {span}</p></td></tr>')
    body = []
    # the brief's paragraphs « Topic : text » (scripts/news_letter.py › claude_brief, weekly)
    paras = []
    for x in re.split(r'\n\s*\n', E.get('brief') or ''):
        m = re.match(r'^([A-ZÀ-Ü][^:.]{1,40}) : (.+)$', x.strip(), re.S)
        paras.append((m[1], m[2].strip()) if m else ('', x.strip()))
    paras = [p_ for p_ in paras if p_[1]]
    first = lambda t: (re.match(r'(.+?[.!?])(\s|$)', t) or [None, t])[1]  # noqa: E731
    # ── the week in one sentence: Claude's (newsletter_brief.json › week_title, week_text), else the spot's week ──
    wl = E.get('week_line') or {}
    if not wl.get('title') and sw:
        pct = (sw[0] / sw[1] - 1) * 100
        wl = {'title': f'Le spot France {"recule" if pct < 0 else "monte"} de {abs(pct):.0f} % sur la semaine',
              'text': first(paras[0][1]) if paras else f'{n(sw[1], 0)} € la semaine d’avant, {n(sw[0], 0)} € en moyenne cette semaine.'}
    if wl.get('title'):
        body.append(row(f'<p style="{f};font-size:11px;font-weight:700;letter-spacing:1px;color:{green};margin:0 0 6px;text-transform:uppercase">La semaine en une phrase</p>'
                        f'<p style="{serif};margin:0;font-size:26px;line-height:1.2;font-weight:700;color:#121212">{esc(wl["title"])}</p>'
                        + (f'<p style="{f};margin:8px 0 0;font-size:15.5px;line-height:1.55;color:#383838">{esc(wl["text"])}</p>' if wl.get('text') else '')))
    # ── the three things to remember: Claude's (week_keys), else the first sentence of the brief's first topics ──
    keys = [k for k in E.get('week_keys') or [] if k.get('text')][:3] or [{'bold': t, 'text': first(x)} for t, x in paras[:3]]
    if keys:
        li = ''.join(f'<tr><td style="{serif};font-size:26px;font-weight:700;color:{green};padding:4px 14px 8px 0;vertical-align:top;width:20px">{k_ + 1}</td>'
                     f'<td style="{f};font-size:15px;line-height:1.5;color:#383838;padding:6px 0 8px">' + (f'<b style="color:#121212">{esc(k["bold"])}</b> : ' if k.get('bold') else '') + f'{esc(k["text"])}</td></tr>'
                     for k_, k in enumerate(keys))
        body.append(row(kick('Les 3 choses à retenir') + f'<table role="presentation" style="border-collapse:collapse">{li}</table>'))
    # ── the figure of the week (the spot's weekly average), on the dark tile ──
    if sw:
        pct = (sw[0] / sw[1] - 1) * 100
        col = '#ED6965' if pct > 0 else '#14D3A9'
        body.append(row(keep_dark(f'<table role="presentation" width="100%" style="border-collapse:collapse"><tr><td bgcolor="#0a0e13" style="background:#0a0e13;border-radius:10px;padding:16px 18px">'
                        f'<table role="presentation" style="border-collapse:collapse"><tr><td style="{mono};font-size:36px;font-weight:700;color:{col};padding-right:18px;white-space:nowrap;vertical-align:middle">{"+" if pct > 0 else "−"}{abs(pct):.0f} %</td>'
                        f'<td style="{f};font-size:14.5px;line-height:1.5;color:#E8EEF4;vertical-align:middle"><b>Le chiffre de la semaine.</b> La {"hausse" if pct > 0 else "baisse"} du spot France sur la semaine, de {n(sw[1], 0)} € à {n(sw[0], 0)} € en moyenne.</td></tr></table></td></tr></table>')))
    # ── the week in figures (the edition's tiles: the change is over the week) ──
    mk = E.get('markets') or []
    if mk:
        def chg(r):
            c = r.get('chg') or 0
            up = (c < 0) if r.get('hours') else (c > 0)
            colr = '#6B6B6B' if not c else '#B8322D' if up else green
            if r.get('hours'):
                t = 'stable' if not c else ('▲ +' if c > 0 else '▼ −') + n(abs(c), 0) + ' h'
            elif r.get('show') == 'abs' or r.get('pct') is None:
                t = ('▲ +' if c > 0 else '▼ −' if c < 0 else '') + n(abs(c), 1) + ' €'
            else:
                t = ('▲ +' if c > 0 else '▼ −' if c < 0 else '') + n(abs(r['pct']), 1) + ' %'
            return f'<span style="color:{colr}">{t}</span>'
        trs = ''.join(f'<tr><td style="{f};padding:7px 8px 7px 0;border-bottom:1px solid #F2F2F2;font-size:14px;color:#121212"><a href="{SITE}#{esc(r.get("page") or "today")}" style="color:#121212;text-decoration:none">{esc(r["label"][0])}</a></td>'
                      f'<td style="{mono};padding:7px 8px;border-bottom:1px solid #F2F2F2;font-size:13.5px;text-align:right;white-space:nowrap">{n(r["value"], 0 if r.get("hours") else 2)} {esc(r.get("unit") or ("h" if r.get("hours") else ""))}</td>'
                      f'<td style="{mono};padding:7px 0 7px 8px;border-bottom:1px solid #F2F2F2;font-size:13px;text-align:right;white-space:nowrap">{chg(r)}</td></tr>' for r in mk)
        srcs = ', '.join(sorted({r.get('src') for r in mk if r.get('src')}))
        body.append(row(kick('La semaine en chiffres') + f'<table role="presentation" width="100%" style="border-collapse:collapse"><tr><td style="{f};font-size:11px;color:#8A8A8A;padding-bottom:4px">Marché</td><td style="{f};font-size:11px;color:#8A8A8A;text-align:right;padding-bottom:4px">Valeur</td><td style="{f};font-size:11px;color:#8A8A8A;text-align:right;padding-bottom:4px">Sur la semaine</td></tr>{trs}</table>'
                        f'<p style="{f};font-size:11px;color:#8A8A8A;margin:6px 0 0">Sources : {esc(srcs)}. Chaque ligne ouvre sa page sur le site.</p>'))
    # ── the week ahead ──
    wa = [x for x in E.get('week_ahead') or [] if x.get('date', '') >= str(today)]   # what is still ahead on the day it is read
    if wa:
        def wl_(x):
            dd = date.fromisoformat(x['date'])
            label = ('Fin de consultation : ' if x['kind'] == 'cons' else '') + x['title']
            return (f'<tr><td style="{f};padding:6px 12px 6px 0;border-bottom:1px solid #F2F2F2;font-size:14px;font-weight:700;color:#B8322D;white-space:nowrap;vertical-align:top">{jours[dd.weekday()]} {dd.day}</td>'
                    f'<td style="{f};padding:6px 0;border-bottom:1px solid #F2F2F2;font-size:14.5px;line-height:1.4">{a(x["link"], label) if x.get("link") else esc(label)}'
                    + (f'<br><span style="font-size:13px;color:#6B6B6B">{esc(x["text"])}</span>' if x.get('text') else '') + '</td></tr>')
        body.append(row(kick('La semaine à venir') + '<table role="presentation" width="100%" style="border-collapse:collapse">' + ''.join(wl_(x) for x in wa) + '</table>'))
    # ── one block per theme: the brief's analysis, then its articles ──
    ana = {}
    for t, x in paras:
        for k, rx in BRUNCH_TOPIC:
            if re.search(rx, t, re.I):
                ana.setdefault(k, []).append(x)
                break
    arts = {}
    for h in st:
        arts.setdefault(brunch_sec(h), []).append(h)
    for k, name in BRUNCH_SEC:
        if not ana.get(k) and not arts.get(k):
            continue
        inner = kick(name) + ''.join(f'<p style="{f};margin:0 0 12px;font-size:15.5px;line-height:1.6;color:#121212">{esc(x)}</p>' for x in ana.get(k) or [])
        for h in arts.get(k) or []:
            kp = keep(h)
            inner += (f'<div style="margin:6px 0 14px"><p style="{serif};margin:0 0 6px;font-size:19px;line-height:1.28;font-weight:700">{a(h["link"], h["title"])}</p>'
                      + (f'<p style="{f};margin:0 0 6px;font-size:15px;line-height:1.5;color:#383838"><b style="color:{green}">À retenir.</b> {esc(kp)}</p>' if kp else '')
                      + f'<p style="{f};margin:0;font-size:12.5px;color:#6B6B6B">{theme_pill(h.get("tags"))}{" " if theme_pill(h.get("tags")) else ""}{src_line(h)}</p>' + report(h) + free(h) + '</div>')
        body.append(row(inner))
    if mine:
        body.append(row(kick('Vos mots-clés') + ''.join(f'<p style="{f};margin:0;padding:7px 0;border-bottom:1px solid #F2F2F2;font-size:14.5px;line-height:1.4">{a(o["link"], o["title"])} <span style="color:#6B6B6B;font-size:12px">· {esc(o["source"])}</span></p>' for o in mine)))
    # ── in brief ──
    shown = {h['link'] for h in st}
    br = [o for o in E.get('top') or [] if o['link'] not in shown][:6]
    if br:
        body.append(row(kick('La semaine en bref') + ''.join(f'<p style="{f};margin:0;padding:8px 0;border-bottom:1px solid #F2F2F2;font-size:15px;line-height:1.4">{theme_pill(o.get("tags"))} {a(o["link"], o["title"])} <span style="color:#8A8A8A;font-size:12px">{esc(o["source"])}</span></p>' for o in br)))
    foot = (f'<tr><td style="padding:16px 22px 22px;background:#FFFFFF"><p style="{f};font-size:12px;color:#6B6B6B;line-height:1.6;margin:0;text-align:center">'
            f'Sujets choisis pour vous · résumés écrits à partir des titres et extraits publics.<br>'
            f'<a href="{SITE}#intel/news" style="color:{green}">Voir en ligne</a> · <a href="{SITE}#intel/news" style="color:{green}">Changer mes sujets</a> · <a href="{SITE}#intel/news" style="color:{green}">Se désabonner</a></p></td></tr>')
    html = outlook('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F1EF;border-collapse:collapse"><tr><td align="center" style="padding:16px 6px">'
                   '<!--[if mso]><table role="presentation" width="680" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->'
                   '<table role="presentation" width="100%" align="center" cellpadding="0" cellspacing="0" style="max-width:680px;margin:0 auto;border-collapse:collapse;table-layout:fixed;word-wrap:break-word;overflow-wrap:anywhere;background:#FFFFFF;border-radius:12px">'
                   + keep_dark(head) + ''.join(body) + foot + '</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table>')
    text = f'PowerBrunch · {span}\n\n' + (f'{wl.get("title")}\n{wl.get("text") or ""}\n\n' if wl.get('title') else '') + \
        '\n'.join(f'• {h["title"]}\n  {h.get("what") or ""}\n  {h["link"]}' for h in st) + f'\n\n{SITE}#intel/news\n'
    return f'PowerBrunch · la {span}', text, html + ''.join(f'<!--img:{x}-->' for x in dict.fromkeys(imgs))


def readers(today, weekly=False):
    """The readers who chose to receive the newsletter (public.news_profile, warehouse migration 024): their address
    (the one they chose, else their account's), profile, words to leave out and own keywords. Daily on weekdays, or
    Monday only. Nothing without SUPABASE_DB_URL; the newsletter must not depend on the database."""
    db = os.environ.get('SUPABASE_DB_URL')
    if not db:
        return []
    try:
        import psycopg
        with psycopg.connect(db, connect_timeout=15, prepare_threshold=None) as conn, conn.cursor() as cur:
            cur.execute("""select coalesce(p.email_to, u.email), p.profiles, p.exclude, p.daily, p.weekly, p.interests, p.france,
                                  coalesce((select array_agg(k.keyword) from public.news_keyword k where k.user_id = p.user_id), '{}')
                           from public.news_profile p join auth.users u on u.id = p.user_id
                           left join public.user_access a on a.user_id = p.user_id
                           where (p.daily or p.weekly) and coalesce(a.status, 'approved') = 'approved'""")
            rows = cur.fetchall()
    except Exception as e:
        print('  readers not read:', str(e)[:160])
        return []
    return [{'to': to, 'profiles': list(pr or []), 'exclude': list(ex or []), 'keywords': list(kw or []), 'interests': list(it or []), 'france': bool(fr)}
            for to, pr, ex, dy, wy, it, fr, kw in rows
            if to and (wy if weekly else dy)]


def mine_for(kw, exclude, monday):
    """the articles of the last 24 hours (72 on Monday) whose title or extract contains one of the reader's keywords"""
    if not kw:
        return []
    items = [i for i in (load('news.json') or {}).get('items') or [] if not i.get('noai')]   # AleaSoft refuses AI use
    since = (datetime.now(PARIS) - timedelta(hours=72 if monday else 24)).isoformat()
    import unicodedata
    plain = lambda t: unicodedata.normalize('NFKD', (t or '').lower()).encode('ascii', 'ignore').decode()  # noqa: E731   accents left out: « echelonnement » finds « échelonnement »
    has = lambda i, ws: any(re.search(r'\b' + re.escape(plain(w)) + r'\b', plain(i.get('title', '') + ' ' + (i.get('snippet') or ''))) or (i.get('query') or '').lower() == w.lower() for w in ws)  # noqa: E731
    out = [i for i in items if (i.get('date') or '') >= since and has(i, kw) and not has(i, exclude)]
    return sorted(out, key=lambda i: -(i.get('impact') or 0))[:6]


RESP_FS = re.compile(r'<(\w+)([^<>]*?)\sstyle="([^"]*?font-size:(\d+(?:\.\d+)?)px[^"]*)"')


def responsive(html):
    """the text follows the screen (the owner, 27 Nov. 2026): every element with a font size gets a class fsN, and on a
    phone (≤ 480 px) the large sizes shrink most (titles), the body text a little, the small print not at all. Apple
    Mail, iOS Mail and the Gmail apps read a <style> in the head; elsewhere the sizes stay as written"""
    sizes = set()
    def tag(m):
        sizes.add(m[4])
        fs = 'fs' + m[4].replace('.', '_')
        # an element that has a class already (keep_dark's colours, the tiles') gets the size's class beside it
        attrs = m[2].replace('class="', f'class="{fs} ', 1) if 'class="' in m[2] else f'{m[2]} class="{fs}"'
        return f'<{m[1]}{attrs} style="{m[3]}"'
    html = RESP_FS.sub(tag, html)
    def small(v):
        v = float(v)
        return round(v * (0.82 if v >= 24 else 0.9 if v >= 17 else 0.95 if v >= 14 else 1), 1)
    rules = ''.join(f'.fs{v.replace(".", "_")}{{font-size:{small(v)}px!important;line-height:1.35!important}}' if float(v) >= 24 else
                    f'.fs{v.replace(".", "_")}{{font-size:{small(v)}px!important}}' for v in sorted(sizes, key=float) if small(v) != float(v))
    # « À la hausse / À la baisse » one under the other on a phone (the owner, 29 Nov. 2026)
    rules += '.stk{display:block!important;width:100%!important;box-sizing:border-box}.stkgap{display:block!important;width:100%!important;height:8px!important}'
    # the price tiles on a phone: the unit under the figure, the dates under the change (the owner, 4 Dec. 2026)
    # the top on a phone: the weekday and the weather's second half hidden, the tagline under the title
    rules += '.hph{display:none!important}.tag{display:block!important;margin:2px 0 0!important}'
    rules += '.tunit{display:block!important;margin-top:-2px}.tvs{display:block!important;margin-top:2px;font-size:10.5px!important}.tcard{padding:8px 4px 8px 8px!important}'
    return html, f'<style>@media screen and (max-width:480px){{{rules}}}</style>'


def _lum(c):
    f = lambda v: v / 3294.6 if v <= 10 else ((v / 255 + 0.055) / 1.055) ** 2.4  # noqa: E731
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])


def _ratio(a, b):
    x, y = sorted((_lum(a), _lum(b)))
    return (y + 0.05) / (x + 0.05)


def _flips(c):
    """a colour as a mail client in dark mode may turn it over, two ways (nobody publishes the rule): lightness turned
    over in HSL (what Gmail seems to do), and in CIELAB with white landing on #333333 (Outlook on the web, roosterjs)"""
    import colorsys
    h, l, s_ = colorsys.rgb_to_hls(*(v / 255 for v in c))
    hsl = [round(v * 255) for v in colorsys.hls_to_rgb(h, 1 - l, s_)]
    lin = lambda v: v / 3294.6 if v <= 10 else ((v / 255 + 0.055) / 1.055) ** 2.4  # noqa: E731
    fl = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116  # noqa: E731
    fi = lambda t: t ** 3 if t ** 3 > 0.008856 else (t - 16 / 116) / 7.787  # noqa: E731
    gam = lambda v: round(255 * min(1, max(0, 12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055)))  # noqa: E731
    r, g, b = (lin(v) for v in c)
    x, y, z = fl((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047), fl(0.2126729 * r + 0.7151522 * g + 0.072175 * b), fl((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883)
    Y = (21.247 + (100 - (116 * y - 16)) * 0.78753 + 16) / 116
    X, Z, Yl = fi(Y + (x - y)) * 0.95047, fi(Y - (y - z)) * 1.08883, fi(Y)
    lab = [gam(3.2404542 * X - 1.5371385 * Yl - 0.4985314 * Z), gam(-0.969266 * X + 1.8760108 * Yl + 0.041556 * Z), gam(0.0556434 * X - 0.2040259 * Yl + 1.0572252 * Z)]
    return hsl, lab


def _pill_keeps_bg(fg, bg):
    """a pill in the Gmail apps' dark mode: its text colour is turned over whatever we do; is it better read on its own
    background kept (a gradient) or turned over with it? The worse of the two ways a client may turn colours over
    decides. A red rise reads best with its background turned over (dark red on light pink), a green fall with its
    dark background kept (the green stays bright)"""
    fg, bg = ([int(x[k:k + 2], 16) for k in (0, 2, 4)] for x in (fg, bg))
    kept = min(_ratio(f, bg) for f in _flips(fg))
    turned = min(_ratio(f, b) for f, b in zip(_flips(fg), _flips(bg)))
    return kept > turned


GMAIL_TOK = re.compile(r'(<!--.*?-->|<[^<>]+>)', re.S)
GMAIL_CSS = ('<style>u + .body .gbs{background:#000;mix-blend-mode:screen}'
             'u + .body .gbd{background:#000;mix-blend-mode:difference}</style>')


def gmail_dark(html):
    """the dark blocks (the band, its tiles, the gauges: what keep_dark() tagged pkb…) kept dark with light text in the
    Gmail apps' dark mode (the owner, 18 Dec. 2026: the band must stay as designed, the logo on it with nothing behind).
    Gmail on iPhone turns every text colour and every background-color over and reads no dark-mode rule, but leaves a
    background-image alone. So, after Rémi Parmentier (hteumeuleu.com, 2021):
    - each dark cell or table repeats its colour as a plain gradient: its background stays;
    - each white or grey text in a dark block sits in two spans, .gbs (screen) and .gbd (difference), black behind
      (GMAIL_CSS, read by Gmail only: « u + .body »). Gmail turns the text black and the spans white; « difference »
      gives white text on black again, « screen » lets the block's colour show through the black. In normal mode the
      spans are black behind light text: screen leaves the text as it is;
    - a coloured text (yellow and green headings, green links) is left out of the spans, which would give its
      complementary colour (green to pink): Gmail's own darker shade of the same colour stays;
    - a pill (a span with its own background) keeps its text out of the spans too: a red rise stays red, a green fall
      green; its background is kept or left to Gmail, whichever reads better (_pill_keeps_bg).
    Other addresses read in the Gmail app lose every <style>: no spans there, see tests/test_mail_darkmode.py › LIMITS"""
    out, stack = [], []          # stack: (tag, text colour, zone) with zone None (white part), 'dark' or 'pill'
    for tok in GMAIL_TOK.split(html):
        if tok.startswith('<!--') or not tok:
            out.append(tok)
        elif tok.startswith('</'):
            name = tok[2:-1].strip().lower()
            while stack and stack.pop()[0] != name:
                pass
            out.append(tok)
        elif tok.startswith('<'):
            name = re.match(r'<\s*([\w!]+)', tok)
            name = name[1].lower() if name else ''
            col, zone = (stack[-1][1], stack[-1][2]) if stack else (None, None)
            st = re.search(r'\sstyle="([^"]*)"', tok)
            c = re.findall(r'(?:^|;)\s*color:\s*#([0-9A-Fa-f]{6})', st[1]) if st else []
            col = c[-1] if c else col
            if re.search(r'class="[^"]*\bpkb[0-9a-f]{6}\b', tok):
                if name in ('td', 'table'):
                    zone = 'dark'
                    if 'background-image' not in tok:
                        tok = re.sub(r'(\sstyle="[^"]*?background:(#[0-9A-Fa-f]{6}))', r'\1;background-image:linear-gradient(\2,\2)', tok, count=1)
                else:
                    zone = 'pill'
                    b = re.search(r'background:#([0-9A-Fa-f]{6})', tok)
                    if b and col and 'background-image' not in tok and _pill_keeps_bg(col, b[1]):
                        tok = tok.replace(b[0], f'{b[0]};background-image:linear-gradient(#{b[1]},#{b[1]})', 1)
            if name not in ('img', 'br', 'hr', 'meta', 'input', '!doctype') and not tok.endswith('/>'):
                stack.append((name, col, zone))
            out.append(tok)
        else:
            col, zone = (stack[-1][1], stack[-1][2]) if stack else (None, None)
            core = tok.strip()
            rgb = [int(col[k:k + 2], 16) for k in (0, 2, 4)] if col else None
            if zone == 'dark' and rgb and max(rgb) - min(rgb) <= 60 and core.replace('&nbsp;', '').strip():
                a = len(tok) - len(tok.lstrip())
                out.append(tok[:a] + '<span class="gbs"><span class="gbd">' + core + '</span></span>' + tok[a + len(core):])
            else:
                out.append(tok)
    return ''.join(out)


# the white part's backgrounds once Outlook turns them dark (the owner, 18 Dec. 2026: « le gris derrière le texte,
# c'est pas fou »): Outlook.com, the new Outlook and the Outlook apps pick a mid grey (#333) for the article cards;
# the rules below, read only where Outlook marks what it recoloured ([data-ogsb]), give them the band's near-black
# family instead. Gmail and Apple Mail are not concerned (Gmail picks its own shades, Apple keeps the mail light).
ARTICLE_DARK = {'ffffff': '#0d1218', 'f1f1ef': '#05080b', 'eef7f3': '#0f1a17', 'f7f7f5': '#11161c'}
ARTICLE_TAG = re.compile(r'<(table|td|div|p|body)([^<>]*?)\sstyle="([^"]*)"')


def article_dark(html):
    """class pkw<hex> on every element of the white part painted in one of ARTICLE_DARK's light colours (not the
    winter gauges' 2-px white marks, which belong to the dark band)"""
    def tag(m):
        b = re.findall(r'(?:^|;)\s*background:\s*#([0-9A-Fa-f]{6})', m[3])
        if not b or b[-1].lower() not in ARTICLE_DARK or 'width:2px' in m[3]:
            return m[0]
        cls = 'pkw' + b[-1].lower()
        attrs = m[2].replace('class="', f'class="{cls} ', 1) if 'class="' in m[2] else f'{m[2]} class="{cls}"'
        return f'<{m[1]}{attrs} style="{m[3]}"'
    return ARTICLE_TAG.sub(tag, html)


def article_css(html):
    ks = sorted(set(re.findall(r'\bpkw([0-9a-f]{6})\b', html)))
    if not ks:
        return ''
    return '<style>' + ''.join(f'[data-ogsb] .pkw{k},.pkw{k}[data-ogsb]{{background-color:{ARTICLE_DARK[k]}!important;border-bottom-color:#1E2A36!important}}' for k in ks) + '</style>'


def light_only(html):
    """the mail as a whole document, readable in every mail client's dark mode (the owner, 25 Nov. and 18 Dec. 2026:
    « joli en mode normal, mais pas en fond noir »; tests/test_mail_darkmode.py simulates each client). The dark band
    stays dark with light text everywhere it can, the white part follows the reader's dark mode:
    - Apple Mail, iOS Mail and Outlook for Mac read the color-scheme meta and leave the mail in its own colours;
    - Outlook.com, the new Outlook and the Outlook apps recolour and mark what they changed: the dark blocks get their
      colours back (keep_dark, dark_css), the white part goes dark with light text;
    - the Gmail apps read none of this and turn the colours over themselves: gmail_dark() holds the dark blocks.
      The white part has NO background-image (until 18 Dec. 2026 every background was repeated as a gradient, which
      Gmail leaves alone while it still turns the text over: the articles would read white on white): Gmail turns its
      background and its text over together"""
    html = article_dark(gmail_dark(html))
    html, css = responsive(html)
    return ('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only">'
            f'<style>:root{{color-scheme:light only;supported-color-schemes:light only}}</style>{css}{dark_css(html)}{article_css(html)}{GMAIL_CSS}</head>'
            f'<body class="body pkwf1f1ef" style="margin:0;padding:0;background:#F1F1EF">{html}</body></html>')


def send(mails):
    """mails: [(to list, subject, text, html)], one SMTP session"""
    with smtplib.SMTP(os.environ['SMTP_HOST'], int(os.environ.get('SMTP_PORT') or 587), timeout=60) as srv:
        srv.starttls()
        srv.login(os.environ['SMTP_USER'], os.environ['SMTP_PASS'])
        for to, subject, text, html in mails:
            msg = EmailMessage()
            msg['Subject'] = subject
            msg['From'] = os.environ.get('ALERT_FROM') or os.environ['SMTP_USER']
            msg['To'] = ', '.join(to)
            msg.set_content(text)
            msg.add_alternative(light_only(html), subtype='html')
            part = msg.get_payload()[-1]
            for rel in re.findall(r'<!--img:([^>]+)-->', html):   # images shown in the mail (cid:), attached to it
                # only an image the mail shows: one left unused is listed as an attachment under the mail (the owner's
                # phone, 7 Dec. 2026: the weather icon under PowerBrunch, which has no weather in its header)
                if f'cid:{esc(os.path.basename(rel))}"' not in html:
                    continue
                try:
                    with open(os.path.join(D, rel), 'rb') as fh:
                        # PowerBrunch's charts are JPG since 7 Dec. 2026 (the owner: « du JPG pour un meilleur rendu »)
                        sub = 'jpeg' if rel.lower().endswith(('.jpg', '.jpeg')) else 'png'
                        part.add_related(fh.read(), 'image', sub, cid='<' + os.path.basename(rel) + '>')
                except OSError:
                    pass
            srv.send_message(msg)


def admins():
    """the admins' addresses (public.news_admin): a preview goes to them only"""
    db = os.environ.get('SUPABASE_DB_URL')
    if not db:
        return []
    try:
        import psycopg
        with psycopg.connect(db, connect_timeout=15, prepare_threshold=None) as conn, conn.cursor() as cur:
            cur.execute('select email from public.news_admin')
            return [r[0] for r in cur.fetchall() if r[0]]
    except Exception as e:
        print('  admins not read:', str(e)[:160])
        return []


def web_copy(html):
    """the e-mail as a web page (Veille › Newsletter on the site, the admin's only): the attached images (cid:) pointed at
    the site's own files, so the page is the e-mail exactly (the owner, 25 Nov. 2026)"""
    for rel in re.findall(r'<!--img:([^>]+)-->', html):
        web = os.path.normpath(os.path.join('data', rel)).replace(os.sep, '/')
        html = html.replace(f'src="cid:{esc(os.path.basename(rel))}"', f'src="{web}"')
    html, css = responsive(re.sub(r'<!--img:[^>]+-->', '', html))
    return '<meta name="viewport" content="width=device-width,initial-scale=1">' + css + html


def html_only(today, weekly):
    """--html-only: write the edition as the admin receives it (their subjects, else the general edition) to
    data/newsletter_mail.html (7 O'Klock) or data/newsletter_week_mail.html (PowerBrunch), for the site; nothing sent"""
    E = load('newsletter_week.json' if weekly else 'newsletter.json') or {}
    if not E.get('profiles'):
        print('no edition: nothing written'); return 0
    pid = os.environ.get('MORNING_PROFILE') or 'origination'
    pid = pid if pid in E['profiles'] else next(iter(E['profiles']))
    adm = set(a.lower() for a in admins())
    me = next((r for r in readers(today, weekly) if (r['to'] or '').lower() in adm), None) if adm else None
    day = date.fromisoformat(E['date']) if E.get('date') else today
    if me:
        ps = [p for p in me['profiles'] if p in E['profiles']] or list(E['profiles'])
        _, _, html = render_letter(day, E, ps, [], me['exclude'], me['interests'], me['france'])
    else:
        _, _, html = render_letter(day, E, pid)
    out = os.path.join(D, 'newsletter_week_mail.html' if weekly else 'newsletter_mail.html')
    with open(out, 'w') as f:
        f.write(web_copy(html))
    print('written', out, '(the admin\'s edition)' if me else '(general edition)')
    return 0


def dossier_preview(path, out):
    """--dossier <data/dossiers/<date>.json> --out <file.html>: the dossier alone, rendered by the same function as in
    PowerBrunch (brunch_dossier) in the mail's frame, for the owner's review of a draft (the owner, 7 Dec. 2026: « on
    commence deux semaines avant, on le retravaille ensemble »). Its charts are drawn next to the HTML file and put in it
    (data: URIs), so the page opens anywhere; nothing is sent and nothing is written in data/"""
    import base64
    import news_charts
    with open(path) as fh:
        ds = json.load(fh)
    pub = os.path.splitext(os.path.basename(path))[0]
    img_dir = os.path.join(os.path.dirname(os.path.abspath(out)), pub + '_img')
    ds = news_charts.dossier_assets(ds, pub, img_dir)

    def img(rel, alt, width=636):
        p = rel if os.path.isabs(rel) else os.path.join(D, rel)
        with open(p, 'rb') as fh:
            uri = f'data:image/{"jpeg" if p.lower().endswith((".jpg", ".jpeg")) else "png"};base64,' + base64.b64encode(fh.read()).decode()
        return f'<img src="{uri}" alt="{esc(alt)}" width="{width}" style="display:block;width:100%;max-width:{width}px;height:auto;border:0">'
    status = {'draft': 'brouillon', 'validated': 'validé'}.get(ds.get('status'), ds.get('status') or '')
    try:
        d = date.fromisoformat(pub)
        when = f'PowerBrunch du {frday(d)} {d.year}'
    except ValueError:
        when = 'PowerBrunch'
    head = (f'<tr><td bgcolor="#0a0e13" style="padding:14px 22px;background:#0a0e13;border-radius:12px 12px 0 0;border-bottom:3px solid #14D3A9">'
            f'<p style="{BF};margin:0;font-size:13px;color:#9FB0C0">Aperçu du dossier · {esc(when)} · <b style="color:#FFFFFF">{esc(status)}</b>'
            + (f' · commencé le {int(ds["started"][8:10])} {MOIS_C[int(ds["started"][5:7]) - 1]} {ds["started"][:4]}' if re.match(r'\d{4}-\d\d-\d\d$', ds.get('started') or '') else '') + (f'<br>Sujet : {esc(ds["subject"])}' if ds.get('subject') else '') + '</p></td></tr>')
    html = outlook('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F1EF;border-collapse:collapse"><tr><td align="center" style="padding:16px 6px">'
                   '<table role="presentation" width="100%" align="center" cellpadding="0" cellspacing="0" style="max-width:680px;margin:0 auto;border-collapse:collapse;table-layout:fixed;word-wrap:break-word;overflow-wrap:anywhere;background:#FFFFFF;border-radius:12px">'
                   + keep_dark(head) + f'<tr><td style="padding:22px 22px;background:#FFFFFF">{brunch_dossier(ds, img)}</td></tr></table></td></tr></table>')
    with open(out, 'w') as fh:
        fh.write(light_only(html))
    print('written', out)
    return 0


def main():
    if '--dossier' in sys.argv:
        k = sys.argv.index('--dossier')
        if '--out' not in sys.argv:
            print('usage: python3 scripts/morning_mail.py --dossier data/dossiers/<date>.json --out <file.html>')
            return 2
        return dossier_preview(sys.argv[k + 1], sys.argv[sys.argv.index('--out') + 1])
    if '--html-only' in sys.argv:
        return html_only(datetime.now(PARIS).date(), '--weekly' in sys.argv)
    today, rows, lines, heading = build()
    subject, text, html = render(today, rows, lines, heading)
    # the newsletter when today's edition exists (scripts/news_letter.py), for the profile MORNING_PROFILE (default: origination)
    weekly = '--weekly' in sys.argv   # PowerBrunch (Monday at 08:00) instead of 7 O'Klock
    E = load('newsletter_week.json' if weekly else 'newsletter.json') or {}
    has_letter = E.get('date') == today.isoformat() and bool(E.get('profiles'))
    pid = os.environ.get('MORNING_PROFILE') or 'origination'
    if has_letter and pid in E['profiles']:
        subject, text, html = render_letter(today, E, pid)
    # each reader who asked for it in the site gets the edition of their profile(s); nobody else
    personal = []
    if has_letter:
        for r in readers(today, weekly):
            ps = [p for p in r['profiles'] if p in E['profiles']] or ([] if r['interests'] else [pid])   # interests: every profile's stories, the reader's subjects first
            ps = ps or list(E['profiles'])
            mine = [o for o in mine_for(r['keywords'], r['exclude'], today.weekday() == 0)
                    if all(o['link'] not in {st['link'] for st in E['profiles'][p].get('stories') or []} for p in ps)]
            personal.append(([r['to']], *render_letter(today, E, ps, mine, r['exclude'], r['interests'], r['france'])))
    if os.environ.get('MORNING_PREVIEW') == '1':
        # a preview on demand (Actions › Morning e-mail › Run workflow › preview): every profile's edition to the admins only
        to = admins()
        ps = list((E.get('profiles') or {}))
        if not has_letter or not to:
            print('preview not sent:', 'no edition today' if not has_letter else 'no admin address')
            return 0
        mails = [(to, f'[Aperçu] {s}', t, h) for s, t, h in [render_letter(today, E, ps)]]
        if all(os.environ.get(k) for k in ('SMTP_HOST', 'SMTP_USER', 'SMTP_PASS')):
            send(mails)
            print('preview sent to', len(to), 'admin(s)')
        else:
            print('::warning::preview not sent: the SMTP_HOST, SMTP_USER and SMTP_PASS secrets are not set')
        return 0
    # only the readers who asked for it in the site (public.news_profile): no list, no automatic sending (the owner, 23 Nov. 2026)
    to = []
    mails = personal
    ready = all(os.environ.get(k) for k in ('SMTP_HOST', 'SMTP_USER', 'SMTP_PASS')) and mails
    if os.environ.get('MORNING_DRY_RUN') == '1' or not ready:
        print(subject + '\n\n' + text + ('' if ready else '\n(not sent: SMTP_* or recipients missing)'))
        if not all(os.environ.get(k) for k in ('SMTP_HOST', 'SMTP_USER', 'SMTP_PASS')):
            print('::warning::nothing sent: the SMTP_HOST, SMTP_USER and SMTP_PASS secrets are not set')
        print(f'{len(personal)} personal edition(s) prepared')
        return 0
    send(mails)
    print('sent:', len(personal), 'edition(s), to the readers who asked for it')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
