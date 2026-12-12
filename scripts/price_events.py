#!/usr/bin/env python3
"""Computed price records into the events calendar (data/events.json), owner-approved 12 Dec. 2026.

For a delivery day D (Paris), only exceptional facts, with strict thresholds:
  · year_high / year_low: the French daily average (data/history/summary_fr.json › avg, the published daily average,
    never the mean of the series) is the highest or lowest of D's calendar year so far, from the MIN_YEAR_DAYS-th day
    of the year on (in January every day would be a record);
  · qh_high: the dearest French quarter-hour of D is the dearest since more than 365 days (no day of the 365 before
    reached it), « le plus cher depuis le … »;
  · imb_high / imb_low: a French imbalance price (data/history/fr_imbalance_price, ENTSO-E A85, both sides) above
    IMB_HIGH or below IMB_LOW €/MWh;
  · coupling: a peak coupling with Germany (scripts/brief_events.py › peak_coupling: France takes Germany's or
    Belgium's price in its dearest quarter-hours while Germany stays ≥ 100 €/MWh dearer the rest of the day) among the
    COUPLING_TOP strongest since 2015, ranked as the brief's reference does by rest_gap (Germany minus France the rest
    of the day), counting only the days up to D.
Each event: kind « marche », "auto": true, a stable id (auto-<type>-<D>) so a rerun replaces it, never duplicates it.
A hand-written event (no "auto") of the same day and kind, or of the same theme, wins: the computed one is not added.

    python3 scripts/price_events.py                       # yesterday and today (Paris)
    python3 scripts/price_events.py --day 2026-12-03
    python3 scripts/price_events.py --backfill 2026-01-01 # every day from then to today
    add --dry to print without writing
"""
import argparse
import json
import os
import sys
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import brief_events as be  # noqa: E402  (the brief's own detection: day_stats, peak_coupling, scan, load, hhmm)

EVENTS = os.path.join(be.ROOT, 'data', 'events.json')
KIND = 'marche'
MIN_YEAR_DAYS = 60      # a yearly high or low counts from the 60th published day of the year (1 March)
YEAR_MARGIN = 0.05      # and beats the year's previous high or low by 5 % of it (5 €/MWh at least): no creeping records
QH_SINCE_DAYS = 365     # the dearest quarter-hour since more than this
IMB_HIGH, IMB_LOW = 3000, -1000
COUPLING_TOP = 5
SRC_DA = ['EPEX day-ahead via ENTSO-E', 'https://transparency.entsoe.eu/']
SRC_IMB = ['ENTSO-E A85', 'https://transparency.entsoe.eu/']
MONTHS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
MONTHS_EN = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'Jun.', 'Jul.', 'Aug.', 'Sep.', 'Oct.', 'Nov.', 'Dec.']


def n_fr(v, dec=0):
    """French number: thin space for thousands, comma for decimals."""
    s = f'{abs(v):,.{dec}f}'.replace(',', ' ').replace('.', ',')
    return ('−' if v < 0 else '') + s


def n_en(v, dec=0):
    return ('−' if v < 0 else '') + f'{abs(v):,.{dec}f}'


def h_fr(t):
    return t[:2].lstrip('0').rjust(1, '0') + ' h ' + t[3:] if t[3:] != '00' else t[:2].lstrip('0').rjust(1, '0') + ' h'


def d_fr(d):
    d = date.fromisoformat(d)
    return f'{"1er" if d.day == 1 else d.day} {MONTHS_FR[d.month - 1]} {d.year}'


def d_en(d):
    d = date.fromisoformat(d)
    return f'{d.day} {MONTHS_EN[d.month - 1]} {d.year}'


def _ev(typ, day, theme, tags, title, text, short, source, value):
    return {'id': f'auto-{typ}-{day}', 'date': day, 'scope': 'FR', 'theme': theme, 'tags': tags, 'title': title,
            'text': text, 'source': source, 'kind': KIND, 'importance': 1, 'short': short, 'auto': True,
            'rule': typ, 'value': value}


def year_record(day):
    rows = ((be.load('summary_fr.json') or {}).get('zones') or {}).get('FR') or []
    yr = [r for r in rows if r.get('avg') is not None and r['d'][:4] == day[:4] and r['d'] <= day]
    me = next((r for r in yr if r['d'] == day), None)
    if not me or len(yr) < MIN_YEAR_DAYS:
        return []
    others = [r['avg'] for r in yr if r['d'] != day]
    v, y = me['avg'], day[:4]
    hi, lo = max(others), min(others)
    if v > hi + max(5, YEAR_MARGIN * abs(hi)):
        return [_ev('year_high', day, 'marche', ['spot'],
                    [f'{n_fr(v, 2)} €/MWh : moyenne journalière la plus haute de {y}', f'{n_en(v, 2)} €/MWh: highest daily average of {y}'],
                    [f'Prix day-ahead France, moyenne du jour de livraison, la plus haute de {y} à cette date (précédent record {n_fr(max(others), 2)} €/MWh). Calcul PowerKlock.',
                     f'French day-ahead price, delivery-day average, the highest of {y} so far (previous high {n_en(max(others), 2)} €/MWh). Computed by PowerKlock.'],
                    [f'Record {y} : {n_fr(v)} €/MWh', f'{y} high: {n_en(v)} €/MWh'], SRC_DA, v)]
    if v < lo - max(5, YEAR_MARGIN * abs(lo)):
        return [_ev('year_low', day, 'marche', ['spot', 'neg'],
                    [f'{n_fr(v, 2)} €/MWh : moyenne journalière la plus basse de {y}', f'{n_en(v, 2)} €/MWh: lowest daily average of {y}'],
                    [f'Prix day-ahead France, moyenne du jour de livraison, la plus basse de {y} à cette date (précédent plancher {n_fr(min(others), 2)} €/MWh). Calcul PowerKlock.',
                     f'French day-ahead price, delivery-day average, the lowest of {y} so far (previous low {n_en(min(others), 2)} €/MWh). Computed by PowerKlock.'],
                    [f'Plancher {y} : {n_fr(v)} €/MWh', f'{y} low: {n_en(v)} €/MWh'], SRC_DA, v)]
    return []


def qh_record(me, before):
    higher = next((s for s in reversed(before) if s['max'] > me['max']), None)
    if higher and (date.fromisoformat(me['d']) - date.fromisoformat(higher['d'])).days <= QH_SINCE_DAYS:
        return []
    v, t = me['max'], me['max_t']
    since_fr = f'le plus cher depuis le {d_fr(higher["d"])}' if higher else f'le plus cher depuis {be.FIRST_DAY[:4]}'
    since_en = f'the dearest since {d_en(higher["d"])}' if higher else f'the dearest since {be.FIRST_DAY[:4]}'
    prev = (f' ({n_fr(higher["max"])} €/MWh à {h_fr(higher["max_t"])})' if higher else '',
            f' ({n_en(higher["max"])} €/MWh at {higher["max_t"]})' if higher else '')
    return [_ev('qh_high', me['d'], 'marche', ['spot'],
                [f'{n_fr(v)} €/MWh à {h_fr(t)}, quart d’heure {since_fr}', f'{n_en(v)} €/MWh at {t}, dearest quarter-hour {since_en[12:]}'],
                [f'Quart d’heure le plus cher du jour en France, {since_fr}{prev[0]}. Avant le 1er oct. 2025 les prix étaient horaires. Calcul PowerKlock.',
                 f'Dearest French quarter-hour of the day, {since_en}{prev[1]}. Before 1 Oct. 2025 prices were hourly. Computed by PowerKlock.'],
                [f'{n_fr(v)} €/MWh à {h_fr(t)}', f'{n_en(v)} €/MWh at {t}'], SRC_DA, v)]


def coupling_record(me, before):
    c = me['coupling']
    if not c or not c['episodes']:
        return []
    others = [s['coupling']['rest_gap'] for s in before if s['coupling']]
    rank = 1 + sum(g > c['rest_gap'] for g in others)
    if rank > COUPLING_TOP:
        return []
    e = max(c['episodes'], key=lambda e: e['max'])
    nb_fr = 'allemand' if 'DE_LU' in e['with'] else 'belge'
    nb_en = 'German' if 'DE_LU' in e['with'] else 'Belgian'
    return [_ev('coupling', me['d'], 'marche', ['spot'],
                [f'{n_fr(e["max"])} €/MWh à {h_fr(e["max_t"])}, France au prix {nb_fr}', f'{n_en(e["max"])} €/MWh at {e["max_t"]}, France at the {nb_en} price'],
                [f'De {h_fr(e["from"])} à {h_fr(e["to"])} la France prend le prix {nb_fr} ; le reste du jour elle reste à {n_fr(c["rest_fr"])} €/MWh, '
                 f'l’Allemagne {n_fr(c["rest_gap"])} €/MWh au-dessus. Couplage de pointe classé {rank}{"er" if rank == 1 else "e"} depuis {be.FIRST_DAY[:4]}. Calcul PowerKlock.',
                 f'From {e["from"]} to {e["to"]} France takes the {nb_en} price; the rest of the day it stays at {n_en(c["rest_fr"])} €/MWh, '
                 f'Germany {n_en(c["rest_gap"])} €/MWh above. Peak coupling ranked {rank}{ {1: "st", 2: "nd", 3: "rd"}.get(rank, "th")} since {be.FIRST_DAY[:4]}. Computed by PowerKlock.'],
                [f'France au prix {nb_fr}', f'France at the {nb_en} price'], SRC_DA, e['max'])]


def imbalance_record(day):
    v = ((be.load('fr_imbalance_price', day[:7] + '.json') or {}).get('days') or {}).get(day)
    if not v:
        return []
    pts = [(x, i, len(v.get(side) or [])) for side in ('short', 'long') for i, x in enumerate(v.get(side) or []) if x is not None]
    if not pts:
        return []
    out = []
    hi, lo = max(pts), min(pts)
    if hi[0] > IMB_HIGH:
        t, k = be.hhmm(hi[1], hi[2]), sum(1 for x, _, _ in pts if x > IMB_HIGH)
        out.append(_ev('imb_high', day, 'equilibrage', ['balancing'],
                       [f'Prix de déséquilibre à {n_fr(hi[0])} €/MWh à {h_fr(t)}', f'Imbalance price at {n_en(hi[0])} €/MWh at {t}'],
                       [f'Prix de règlement des écarts France au-dessus de {n_fr(IMB_HIGH)} €/MWh ({k} valeur(s) au quart d’heure). Calcul PowerKlock.',
                        f'French imbalance settlement price above {n_en(IMB_HIGH)} €/MWh ({k} quarter-hour value(s)). Computed by PowerKlock.'],
                       [f'Déséquilibre {n_fr(hi[0])} €/MWh', f'Imbalance {n_en(hi[0])} €/MWh'], SRC_IMB, hi[0]))
    if lo[0] < IMB_LOW:
        t = be.hhmm(lo[1], lo[2])
        out.append(_ev('imb_low', day, 'equilibrage', ['balancing'],
                       [f'Prix de déséquilibre à {n_fr(lo[0])} €/MWh à {h_fr(t)}', f'Imbalance price at {n_en(lo[0])} €/MWh at {t}'],
                       [f'Prix de règlement des écarts France sous {n_fr(IMB_LOW)} €/MWh. Calcul PowerKlock.',
                        f'French imbalance settlement price below {n_en(IMB_LOW)} €/MWh. Computed by PowerKlock.'],
                       [f'Déséquilibre {n_fr(lo[0])} €/MWh', f'Imbalance {n_en(lo[0])} €/MWh'], SRC_IMB, lo[0]))
    return out


def detect(day):
    """Every computed event of delivery day `day` (ISO), from the data up to that day only. One day-ahead event a day
    (peak coupling, else the dearest quarter-hour, else the yearly average record): the others of that day go into its
    text, so a chart gets one line for one day. The imbalance price, another market, keeps its own."""
    da = []
    me = be._stats(day)
    if me:
        before = be.scan(be.FIRST_DAY, (date.fromisoformat(day) - timedelta(days=1)).isoformat())
        da = coupling_record(me, before) + qh_record(me, before)
    da += year_record(day)
    if len(da) > 1:
        first = da[0]
        for k, lang in enumerate(('Aussi : ', 'Also: ')):
            first['text'][k] = first['text'][k].replace(' Calcul PowerKlock.', '').replace(' Computed by PowerKlock.', '') + ' ' + lang + \
                ('; ' if k else ' ; ').join(o['title'][k][0].lower() + o['title'][k][1:] if not o['title'][k][0].isdigit() else o['title'][k] for o in da[1:]) + \
                ('. Calcul PowerKlock.' if k == 0 else '. Computed by PowerKlock.')
        first['also'] = [o['rule'] for o in da[1:]]
        da = [first]
    return da + imbalance_record(day)


def merge(items, day, found):
    """items without the computed events of `day`, plus those of `found` that no hand-written event of that day
    already tells: one of the same kind (marche), or of the same theme (a hand-written balancing event of 7 Dec. 2026,
    kind « reseau », already gives the 4 711 €/MWh imbalance price). Returns the new list."""
    hand = [it for it in items if it.get('date') == day and not it.get('auto')]
    keep = [it for it in items if not (it.get('auto') and it.get('date') == day)]
    return keep + [e for e in found if not any(h.get('kind') == e['kind'] or h.get('theme') == e['theme'] for h in hand)]


def run(days, path=EVENTS, dry=False, today=None):
    doc = json.load(open(path, encoding='utf-8'))
    items = doc.get('items') or []
    before = json.dumps(items, sort_keys=True)
    added = []
    for d in days:
        found = detect(d)
        items = merge(items, d, found)
        added += [it for it in items if it.get('auto') and it['date'] == d]
    items.sort(key=lambda it: it.get('date') or '')   # stable: the hand-written order of a day is kept
    if json.dumps(items, sort_keys=True) != before and not dry:
        doc['items'] = items
        doc['updated'] = (today or datetime.now(ZoneInfo('Europe/Paris')).date()).isoformat()
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(doc, f, ensure_ascii=False, indent=1)   # the file's own layout
    return added


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--day', action='append')
    ap.add_argument('--backfill')
    ap.add_argument('--dry', action='store_true')
    a = ap.parse_args()
    t = datetime.now(ZoneInfo('Europe/Paris')).date()
    if a.backfill:
        d, days = date.fromisoformat(a.backfill), []
        while d <= t:
            days.append(d.isoformat()); d += timedelta(days=1)
    elif a.day:
        days = [date.fromisoformat(x).isoformat() for x in a.day]
    else:
        days = [(t - timedelta(days=1)).isoformat(), t.isoformat()]
    for it in run(days, dry=a.dry):
        print(f'{it["date"]}  {it["rule"]:9s}  {it["title"][0]}')


if __name__ == '__main__':
    main()
