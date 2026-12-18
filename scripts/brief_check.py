"""Proofread the morning brief (« Le point du matin ») before it is published.

The owner, 18 Dec. 2026: « relecture puis correction, mais pas de blocage : le pire, c'est de ne pas envoyer la
newsletter ». This script never blocks anything: it prints what to correct and always exits 0. The morning task runs
it after writing data/newsletter_brief.json, corrects what it can, runs it again, and publishes in any case before
the deadline.

What it reads:
- the brief's daily texts (data/newsletter_brief.json, `daily`), and the earlier briefs kept in `history`;
- the day's figures: French and neighbouring spot (data/history/daily/<D>.json), gas, CO₂, Brent and EU storage
  (data/history/commodities_series.json), the Cal (data/history/fr_market_calchain.json), French nuclear availability
  and the operator's forecast (commodities_series fr_nuc_avail / fr_nuc_avail_fc).

What it checks (each line it prints is a warning, never an error):
1. figures: every price, volume or percentage in the text matches a figure of the day (rounding allowed);
2. form: no semicolon, full units (« € » alone, « euros »); no word or topic limit (owner, 18 Dec. 2026);
8. headline: present, 8 to 12 words, no full stop or question, new.
7. coverage: every important change of the day (thresholds of the task file, records, strikes, big reactors,
   imbalance spikes) has its place in the text.
3. repetition: not the same first three words as the day before, no five-word sequence from the last five briefs;
4. specific: at least one name, unit, asset or date that the last five briefs do not have;
5. causes: a sentence with « pourtant », « malgré », « car », « à cause », « en raison », « grâce » names a cause;
6. reach: at least one sentence says what it changes ahead (days to come, the curve, the winter).

Usage:
  python3 scripts/brief_check.py               # today's brief
  python3 scripts/brief_check.py --history 10  # the last 10 briefs kept in the file, each against its own day
"""
import json
import os
import re
import sys
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
HIST = os.path.join(DATA, 'history')

NUM = r'(\d{1,3}(?:[\u00a0\u202f ]\d{3})+|\d+)(?:,(\d+))?'
FIG_RE = re.compile(NUM + r'[\u00a0\u202f ]?(€/MWh|\$/baril|\$/bbl|€/t|GW|Mm³/j|%)')
CAUSE_WORDS = re.compile(r"(?i)\b(pourtant|malgré|car|à cause|en raison|grâce)\b")
CAUSES = re.compile(r"(?i)vent|froid|douceur|températ|nucléaire|réacteur|consommation|demande|gaz|solaire|hydraul|"
                    r"barrage|grève|arrêt|attaque|pétrolier|stock|exportation|importation|échange|interconnex|"
                    r"maintenance|panne|GNL|Norvège|Ormuz|sanction|décision|vote")
REACH = re.compile(r"(?i)demain|semaine|prochain|à venir|jusqu'|d'ici|hiver|Noël|janvier|février|courbe|Cal ?2[0-9]|"
                   r"prévision|attendu|devrait|pourrait|risque|retour")
WORD = re.compile(r"[A-Za-zÀ-ÖØ-öø-ÿ0-9'’-]+")


def load(*p):
    try:
        with open(os.path.join(*p)) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def num(intpart, dec):
    return float(re.sub(r'[\u00a0\u202f ]', '', intpart) + ('.' + dec if dec else ''))


def series_until(points, day, n=10):
    """the last n points of a [[date, value], …] series on or before day"""
    pts = [(d, v) for d, v in (points or []) if d <= day and v is not None]
    return pts[-n:]


def reference(day):
    """{unit: [values]} the figures of the day a brief may quote, and the percentages they moved"""
    ref = {'€/MWh': [], '€/t': [], '$': [], 'GW': [], '%': [], 'Mm³/j': []}

    def pct(a, b):
        if a and b:
            ref['%'].append(abs(a / b - 1) * 100)

    d1 = (date.fromisoformat(day) - timedelta(days=1)).isoformat()
    d7 = (date.fromisoformat(day) - timedelta(days=7)).isoformat()
    spots = {}
    for d in (day, d1, d7):
        z = (load(HIST, 'daily', d + '.json') or {}).get('zones') or {}
        spots[d] = z
        for zone in z.values():
            for k in ('avg', 'min', 'max', 'peakAvg', 'offAvg'):
                if isinstance(zone.get(k), (int, float)):
                    ref['€/MWh'].append(zone[k])
    for zone in spots[day]:
        a = (spots[day].get(zone) or {}).get('avg')
        pct(a, (spots[d1].get(zone) or {}).get('avg'))
        pct(a, (spots[d7].get(zone) or {}).get('avg'))
        fr = (spots[day].get('FR') or {}).get('avg')
        if isinstance(a, (int, float)) and isinstance(fr, (int, float)):
            ref['€/MWh'].append(abs(a - fr))                      # « 9 €/MWh au-dessus de l'Allemagne »
    for d in (day, d1):                                           # French load and generation, in GW
        fr = spots[d].get('FR') or {}
        if isinstance(fr.get('load'), list) and fr['load']:
            ld = [x for x in fr['load'] if x]
            if ld:
                ref['GW'] += [max(ld) / 1000, sum(ld) / len(ld) / 1000]
        for k, v in ((fr.get('genmix') or {}).items()):
            if isinstance(v, (int, float)):
                ref['GW'].append(v / 1000)
    g0 = (spots[day].get('FR') or {}).get('genmix') or {}
    g1 = (spots[d1].get('FR') or {}).get('genmix') or {}
    ref['GW'] += [abs(g0[k] - g1[k]) / 1000 for k in g0 if isinstance(g0.get(k), (int, float)) and isinstance(g1.get(k), (int, float))]
    for f in (day, d1):                                           # imbalance prices (ENTSO-E A85)
        v = ((load(HIST, 'fr_imbalance_price', f[:7] + '.json') or {}).get('days') or {}).get(f) or {}
        ref['€/MWh'] += [x for side in ('short', 'long') for x in (v.get(side) or []) if x is not None]
    c = ((load(HIST, 'commodities_series.json') or {}).get('series')) or {}
    for key, unit in (('ttf', '€/MWh'), ('peg', '€/MWh'), ('the', '€/MWh'), ('eua', '€/t'), ('brent', '$'),
                      ('agsi', '%'), ('fr_nuc_avail', 'GW'), ('fr_nuc_avail_fc', 'GW')):
        pts = series_until((c.get(key) or {}).get('points'), day, 40)
        vals = [v / 1000 if unit == 'GW' else v for _, v in pts]
        ref[unit] += vals
        if len(vals) >= 2:
            pct(vals[-1], vals[-2])
            pct(vals[-1], vals[-6] if len(vals) >= 6 else None)
            month = [v for (d, _), v in zip(pts, vals) if d[:7] == day[:7]]
            pct(vals[-1], month[0] if month else None)
            if unit == 'GW':
                ref['GW'].append(abs(vals[-1] - vals[-2]))
                ref['GW'] += [abs(vals[-1] - v) for v in vals[-8:]]
    nuc = dict(series_until((c.get('fr_nuc_avail') or {}).get('points'), day, 5))
    fc = series_until((c.get('fr_nuc_avail_fc') or {}).get('points'), day, 5)
    ref['GW'] += [abs(f - n) / 1000 for _, f in fc for n in nuc.values()]   # gap to the operator's forecast
    cal = ((load(HIST, 'fr_market_calchain.json') or {}).get('FR') or {})
    for s in list((cal.get('rolling') or {}).values()) + list((cal.get('years') or {}).values()):
        pts = series_until(list(zip(s.get('dates') or [], s.get('values') or [])), day, 40)
        vals = [v for _, v in pts]
        ref['€/MWh'] += vals
        if len(vals) >= 2:
            pct(vals[-1], vals[-2])
            pct(vals[-1], vals[-6] if len(vals) >= 6 else None)
            month = [v for (d, _), v in zip(pts, vals) if d[:7] == day[:7]]
            pct(vals[-1], month[0] if month else None)
    return ref


def last_two(points, day):
    pts = series_until(points, day, 2)
    return (pts[-1][1], pts[-2][1]) if len(pts) == 2 else (None, None)


def coverage(day, text, before=''):
    """the important changes of the day that the text does not mention (the owner, 18 Dec. 2026: « je veux surtout
    qu'on couvre tous les sujets changeants et importants »): the thresholds of « A standing figure is written only
    when it changed » in config/market_context_task.md, records, strikes, big reactors and imbalance spikes"""
    out = []
    # the reader reads every day (owner, 18 Dec. 2026: « imagine que la personne le lit tous les jours, et qu'il a un
    # truc plus complet le lundi »): a fact the brief of the day before already gave is not asked again, and a close
    # that was already there yesterday (a market shut on the day) is not news
    def need(cond, rx, what, carry=False):
        if cond and not re.search(rx, text, re.I) and not (carry and re.search(rx, before, re.I)):
            out.append(what)

    d1 = (date.fromisoformat(day) - timedelta(days=1)).isoformat()
    a = ((load(HIST, 'daily', day + '.json') or {}).get('zones') or {}).get('FR', {}).get('avg')
    b = ((load(HIST, 'daily', d1 + '.json') or {}).get('zones') or {}).get('FR', {}).get('avg')
    if a and b:
        need(abs(a / b - 1) >= 0.15, r'spot', f'the French spot moved {100 * (a / b - 1):+.0f} % on the day')
    c = ((load(HIST, 'commodities_series.json') or {}).get('series')) or {}
    for key, rx, name in (('ttf', r'gaz|TTF', 'gas (TTF)'), ('brent', r'Brent|pétrole|baril', 'Brent'),
                          ('eua', r'CO₂|CO2|carbone|quota', 'CO₂ (EUA)')):
        pts = series_until((c.get(key) or {}).get('points'), day, 2)
        if len(pts) == 2 and pts[-1][0] >= d1:
            x, y = pts[-1][1], pts[-2][1]
            need(abs(x / y - 1) >= 0.03, rx, f'{name} moved {100 * (x / y - 1):+.1f} % at the last close ({pts[-1][0]})')
    x, y = last_two((c.get('fr_nuc_avail') or {}).get('points'), day)
    if x and y:
        need(abs(x - y) >= 1000, r'nucléaire|réacteur', f'nuclear availability moved {(x - y) / 1000:+.1f} GW')
    cal = ((load(HIST, 'fr_market_calchain.json') or {}).get('FR') or {}).get('rolling') or {}
    for k, s in cal.items():
        pts = series_until(list(zip(s.get('dates') or [], s.get('values') or [])), day, 2)
        if len(pts) == 2 and pts[-1][0] >= d1:
            x, y = pts[-1][1], pts[-2][1]
            need(abs(x / y - 1) >= 0.03, r'Cal|courbe|terme', f'{k} moved {100 * (x / y - 1):+.1f} % at the last close ({pts[-1][0]})')
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import brief_events as be
        nuc = be.nuclear_changes(day)
    except Exception:
        nuc = []
    for line in nuc[1:]:
        m = re.match(r'([A-Z][A-Z .-]+ \d)', line)
        if not m:
            continue
        unit = m.group(1).title()
        if 'Grève' in line or 'Strike' in line:
            need(True, r'grève|' + re.escape(unit.split()[0]), f'{unit}: a strike is declared', carry=True)
        mw = [float(v) for v in re.findall(r'(\d+) MW unavailable', line)] or [0]
        moved = re.search(r'(\d+) → (\d+) MW', line)
        if moved and abs(float(moved.group(2)) - float(moved.group(1))) >= 900:
            need(True, re.escape(unit.split()[0]), f'{unit}: {moved.group(1)} → {moved.group(2)} MW unavailable', carry=True)
        elif 'new outage' in line and max(mw) >= 900:
            need(True, re.escape(unit.split()[0]), f'{unit}: new outage of {max(mw):.0f} MW', carry=True)
    v = ((load(HIST, 'fr_imbalance_price', d1[:7] + '.json') or {}).get('days') or {}).get(d1) or {}
    peak = max([x for x in (v.get('short') or []) if x is not None] or [0])
    need(peak > 1000, r'écart|déséquilibre|ajustement', f'imbalance price peaked at {peak:.0f} €/MWh on {d1}')
    summ = load(HIST, 'summary_fr.json') or {}
    days = summ.get('days') if isinstance(summ, dict) else None
    if isinstance(days, list) and a:
        year = [r.get('avg') for r in days if isinstance(r, dict) and (r.get('d') or r.get('date') or '')[:4] == day[:4]
                and r.get('avg') is not None]
        if year and (a >= max(year) or a <= min(year)):
            need(True, r'record|plus haut|plus bas', f'the spot ({a:.0f} €/MWh) is a high or low of {day[:4]}')
    return out


def matches(value, unit, ref):
    key = '$' if unit in ('$/baril', '$/bbl') else unit
    pool = ref.get(key) or []
    if key == '%':
        return any(abs(value - p) <= max(1.0, 0.1 * p) for p in pool)
    return any(abs(value - p) <= max(0.6, 0.015 * abs(p)) for p in pool)


def words(t):
    return [w.lower() for w in WORD.findall(t)]


def ngrams(t, n=5):
    w = [x for x in words(t) if not x[0].isdigit()]
    return {' '.join(w[i:i + n]) for i in range(len(w) - n + 1)}


def proper(t):
    """names and dates: capitalised words not opening a sentence, reactor numbers, day dates"""
    out = set()
    for s in re.split(r'(?<=[.!?:])\s+', t):
        w = WORD.findall(s)
        out |= {x for x in w[1:] if x[:1].isupper() and len(x) > 2}
    out |= set(re.findall(r"\b\d{1,2} (?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\b", t))
    return out


def check(brief, earlier, day):
    """the warnings for one brief (list of str); `earlier` = the briefs before it, newest first"""
    out = []
    daily = brief.get('daily') or []
    text = ' '.join(d.get('text') or '' for d in daily)
    if not text.strip():
        return ['no daily text']
    ref = reference(day)
    for m in FIG_RE.finditer(text):
        v, unit = num(m.group(1), m.group(2)), m.group(3)
        before = text[max(0, m.start() - 4):m.start()]
        if re.search(r'(?i)cal\s$', before) and re.match(r'\d{1,2}[\u00a0\u202f ]\d{3}', m.group(1)):
            v = num(m.group(1).split()[-1].replace('\u00a0', ' ').replace('\u202f', ' ').split()[-1], m.group(2))  # « Cal 27 117 €/MWh »
        if not matches(v, unit, ref):
            out.append(f'figures: « {m.group(0)} » matches no figure of {day} (check the value, the rounding or the date)')
    if re.search(r'\d[\u00a0\u202f ]?€(?![/\w])|\beuros?\b', text):
        out.append('form: a price written « € » or « euros » without its unit (€/MWh, €/t)')
    prev_text = ' '.join(d.get('text') or '' for d in (earlier[0].get('daily') or [])) if earlier else ''
    for miss in coverage(day, text, prev_text):
        out.append('coverage: ' + miss)
    hl = (brief.get('headline') or '').strip()
    if 'articles' in brief or hl:   # the brief being written (the history keeps the daily and its headline only)
        if not hl:
            out.append('headline: missing (8 to 12 words: the main fact of the day and its effect on prices)')
        else:
            nw = len(hl.split())
            if not 6 <= nw <= 14:
                out.append(f'headline: {nw} words (aim: 8 to 12)')
            if hl.endswith('.') or '?' in hl:
                out.append('headline: no final full stop, no question')
            if any(hl.lower() == (e.get('headline') or '').strip().lower() for e in earlier[:5]):
                out.append('headline: already used in the last five days')
    if ';' in text:
        out.append('form: a semicolon (the owner does not want them)')
    if earlier:
        prev = ' '.join(d.get('text') or '' for d in earlier[0].get('daily') or [])
        if words(text)[:3] and words(text)[:3] == words(prev)[:3]:
            out.append(f'repetition: same first three words as {earlier[0].get("asof")}: « {" ".join(text.split()[:3])} »')
    seen = set()
    for e in earlier[:5]:
        seen |= ngrams(' '.join(d.get('text') or '' for d in e.get('daily') or []))
    rep = sorted(ngrams(text) & seen)
    if rep:
        out.append(f'repetition: {len(rep)} five-word sequence(s) already written in the last five briefs, e.g. « {rep[0]} »')
    old = set()
    for e in earlier[:5]:
        old |= proper(' '.join(d.get('text') or '' for d in e.get('daily') or []))
    new = proper(text) - old
    if not new:
        out.append('specific: no name, unit, asset or date that the last five briefs did not already have')
    for s in re.split(r'(?<=[.!?])\s+', text):
        if CAUSE_WORDS.search(s) and not CAUSES.search(CAUSE_WORDS.split(s, 1)[-1] + ' ' + s):
            out.append(f'causes: « {s[:90]}… » links facts with « {CAUSE_WORDS.search(s).group(1)} » but names no cause')
    if not REACH.search(text):
        out.append('reach: no sentence says what it changes ahead (days to come, the curve, the winter)')
    return out


def main(args):
    b = load(DATA, 'newsletter_brief.json') or {}
    briefs = [b] + list(b.get('history') or [])
    count = int(args[1]) if args[:1] == ['--history'] and len(args) > 1 else 1
    total = 0
    for i, br in enumerate(briefs[:count]):
        day = br.get('asof') or ''
        warn = check(br, briefs[i + 1:], day)
        total += len(warn)
        print(f'== {day} · {len(warn)} point(s) to correct' if warn else f'== {day} · nothing to correct')
        for w in warn:
            print('  - ' + w)
    if count == 1:
        print('(proofreading only: correct what you can, then publish in any case before the deadline)')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
