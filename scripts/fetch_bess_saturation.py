#!/usr/bin/env python3
"""Battery fleet against the reserves the grid operators buy (France, Germany) → data/history/bess_saturation.json.

The context of the battery revenue index (js/beta-bess-stack.js, « Saturation des réserves »): when the batteries in
service can cover the FCR and aFRR volumes several times over, capacity prices fall; the index (bess_optim.py) takes
the published prices as they are and does not model this, so the page shows it beside the index.

Sources (all free, no key):
  · France, batteries in service: ODRÉ, « Registre national des installations de production et de stockage
    d'électricité » (RTE and the distribution operators, Licence Ouverte), technology « Batterie », 1 MW and above;
    the date of commissioning gives the fleet month by month (installations decommissioned since are not in the
    registry, so the past is a lower bound).
  · Germany, batteries in service: Marktstammdatenregister (Bundesnetzagentur, dl-de/by-2-0), storage units
    « Batterie » in operation, above 1 MW gross power (home and commercial storage left out, they do not take part in
    the reserve auctions); same month-by-month rule.
  · France, reserve volumes: data/history/reserves_fr.json (fetch_reserves.py): FCR need of France in the common
    auction (regelleistung.net, FRANCE_DEMAND) and aFRR contracted per direction (RTE Services Portal).
  · Germany, reserve volumes: regelleistung.net results export (same as fetch_reserves.py): FCR GERMANY_DEMAND, aFRR
    GERMANY_ALLOCATED_VOLUME and GERMANY_SUM_OF_OFFERED_CAPACITY per 4-hour product and direction.
"""
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone

import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
OUT = os.path.join(ROOT, 'data', 'history', 'bess_saturation.json')
ODRE = ('https://odre.opendatasoft.com/api/explore/v2.1/catalog/datasets/'
        'registre-national-installation-production-stockage-electricite-agrege')
MASTR = 'https://www.marktstammdatenregister.de/MaStR/Einheit/EinheitJson/GetErweiterteOeffentlicheEinheitStromerzeugung'
MIN_KW = 1000
DE_DAYS = 60            # days of German reserve volumes asked on the first run; then the last 7 again
UA = {'User-Agent': 'PowerKlock open-data reader'}
DIAG = []


def months_cum(units, first='2020-01'):
    """[(YYYY-MM, MW, MWh)] cumulative at the end of each month from [(date 'YYYY-MM-DD', kW, kWh)], from `first`."""
    by = {}
    for d, kw, kwh in units:
        if d:
            m = max(d[:7], first)
            a = by.setdefault(m, [0.0, 0.0])
            a[0] += kw or 0
            a[1] += kwh or 0
    if not by:
        return []
    out, mw, mwh = [], 0.0, 0.0
    y, mo = int(first[:4]), int(first[5:7])
    last = max(by)
    while f'{y:04d}-{mo:02d}' <= last:
        k = f'{y:04d}-{mo:02d}'
        if k in by:
            mw += by[k][0] / 1000
            mwh += by[k][1] / 1000
        out.append([k, round(mw, 1), round(mwh, 1)])
        mo += 1
        if mo > 12:
            y, mo = y + 1, 1
    return out


def fr_fleet():
    meta = requests.get(ODRE, timeout=60, headers=UA).json()
    title = meta['metas']['default'].get('title', '')
    r = requests.get(ODRE + '/exports/json', timeout=120, headers=UA,
                     params={'where': f"technologie='Batterie' and puismaxinstallee>={MIN_KW}",
                             'select': 'puismaxinstallee,energiestockable,datemiseenservice_date'})
    r.raise_for_status()
    rows = r.json()
    units = [(x.get('datemiseenservice_date'), x.get('puismaxinstallee'), x.get('energiestockable')) for x in rows]
    asof = title.split('au ')[-1].rstrip(')') if 'au ' in title else None
    return {'n': len(rows), 'mw': round(sum(u[1] or 0 for u in units) / 1000, 1),
            'mwh': round(sum(u[2] or 0 for u in units) / 1000, 1), 'undated': sum(1 for u in units if not u[0]),
            'asof': asof, 'months': months_cum(units),
            'source': 'ODRÉ, Registre national des installations de production et de stockage d’électricité' + (f' (au {asof})' if asof else '')
                      + ', technologie Batterie, ≥ 1 MW'}


def mastr_date(v):
    try:
        return datetime.fromtimestamp(int(v.strip('/Date()')) / 1000, timezone.utc).date().isoformat()
    except (ValueError, AttributeError, TypeError, OSError):
        return None


def de_fleet():
    r = requests.get(MASTR, timeout=120, headers=UA, params={
        'sort': '', 'page': 1, 'pageSize': 5000, 'group': '',
        'filter': f"Energieträger~eq~'2496'~and~Bruttoleistung der Einheit~gt~'{MIN_KW}'~and~Betriebs-Status~eq~'35'"})
    r.raise_for_status()
    j = r.json()
    rows = [x for x in j.get('Data') or [] if 'Batter' in str(x.get('StromspeichertechnologieBezeichnung') or '')]
    if len(j.get('Data') or []) < (j.get('Total') or 0):
        DIAG.append(f"MaStR: {len(j['Data'])} rows of {j['Total']}, the rest not read")
    units = [(mastr_date(x.get('InbetriebnahmeDatum')), x.get('Bruttoleistung'), x.get('NutzbareSpeicherkapazitaet')) for x in rows]
    return {'n': len(rows), 'mw': round(sum(u[1] or 0 for u in units) / 1000, 1),
            'mwh': round(sum(u[2] or 0 for u in units) / 1000, 1), 'undated': sum(1 for u in units if not u[0]),
            'asof': date.today().isoformat(), 'months': months_cum(units),
            'source': 'Marktstammdatenregister (Bundesnetzagentur), stockage « Batterie » en service, > 1 MW'}


def fr_reserves():
    """{day: {'fcr', 'up', 'down'}} MW from reserves_fr.json"""
    try:
        j = json.load(open(os.path.join(ROOT, 'data', 'history', 'reserves_fr.json')))
    except (OSError, ValueError):
        return {}
    out = {}
    for d, a in (j.get('afrr_mw') or {}).items():
        f = (j.get('fcr_mw') or {}).get(d)
        if f is not None and a and a.get('up') is not None and a.get('down') is not None:
            out[d] = {'fcr': f, 'up': a['up'], 'down': a['down']}
    return out


def de_reserve_day(d):
    """{'fcr', 'up', 'down', 'off_up', 'off_down'} mean MW of the day's products in Germany, or None"""
    import fetch_reserves as fr
    out = {}
    rows = fr.xlsx(d, 'FCR')
    if rows and len(rows) > 1 and 'GERMANY_DEMAND_[MW]' in rows[0]:
        j = list(rows[0]).index('GERMANY_DEMAND_[MW]')
        v = [fr.num(r[j]) for r in rows[1:] if fr.num(r[j]) is not None]
        if v:
            out['fcr'] = round(sum(v) / len(v))
    rows = fr.xlsx(d, 'aFRR')
    if rows and len(rows) > 1:
        h = list(rows[0])
        if 'PRODUCT' in h and 'GERMANY_ALLOCATED_VOLUME_[MW]' in h:
            pi, ja = h.index('PRODUCT'), h.index('GERMANY_ALLOCATED_VOLUME_[MW]')
            jo = h.index('GERMANY_SUM_OF_OFFERED_CAPACITY_[MW]') if 'GERMANY_SUM_OF_OFFERED_CAPACITY_[MW]' in h else None
            for side, tag in (('up', 'POS'), ('down', 'NEG')):
                b = [r for r in rows[1:] if str(r[pi]).startswith(tag)]
                a = [fr.num(r[ja]) for r in b if fr.num(r[ja]) is not None]
                if a:
                    out[side] = round(sum(a) / len(a))
                if jo is not None:
                    o = [fr.num(r[jo]) for r in b if fr.num(r[jo]) is not None]
                    if o:
                        out['off_' + side] = round(sum(o) / len(o))
    return out if all(k in out for k in ('fcr', 'up', 'down')) else None


def main():
    old = json.load(open(OUT)) if os.path.exists(OUT) else {}
    de_days = dict(((old.get('zones') or {}).get('DE_LU') or {}).get('reserves') or {})
    today = date.today()
    ask = [today - timedelta(days=i) for i in range(0, 7 if de_days else DE_DAYS)]
    for d in ask:
        try:
            v = de_reserve_day(d)
        except Exception as e:        # one day failing must not stop the others
            v = None
            DIAG.append(f'regelleistung.net {d}: {str(e)[:100]}')
        if v:
            de_days[d.isoformat()] = v
    zones = {}
    for z, fleet, res in (('FR', fr_fleet, fr_reserves()), ('DE_LU', de_fleet, de_days)):
        try:
            fl = fleet()
        except Exception as e:
            DIAG.append(f'{z} fleet: {str(e)[:120]}')
            fl = ((old.get('zones') or {}).get(z) or {}).get('fleet')
        zones[z] = {'fleet': fl, 'reserves': dict(sorted(res.items()))}
    doc = {'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
           'unit': 'fleet: batteries in service of 1 MW and above (n units, mw, mwh; months = [YYYY-MM, MW, MWh] cumulative '
                   'by date of commissioning, installations decommissioned since are not counted; undated units count in the '
                   'total only). reserves: per delivery day, MW procured by the grid operator: fcr (need of the zone in the '
                   'common FCR auction), up / down (aFRR capacity contracted per direction), off_up / off_down (Germany: aFRR '
                   'capacity offered in the auction).',
           'source': {'FR': 'ODRÉ, registre national des installations (RTE, gestionnaires de réseau) · reserves_fr.json '
                            '(regelleistung.net FRANCE_DEMAND, RTE Services Portal aFRR contracted)',
                      'DE_LU': 'Marktstammdatenregister (Bundesnetzagentur) · regelleistung.net results export '
                               '(GERMANY_DEMAND, GERMANY_ALLOCATED_VOLUME, GERMANY_SUM_OF_OFFERED_CAPACITY)'},
           'diag': DIAG[-20:], 'zones': zones}
    tmp = OUT + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(doc, f, separators=(',', ':'), ensure_ascii=False)
    os.replace(tmp, OUT)
    for z, v in zones.items():
        fl, rs = v['fleet'] or {}, v['reserves']
        last = rs[max(rs)] if rs else {}
        print(z, fl.get('n'), 'units', fl.get('mw'), 'MW', fl.get('mwh'), 'MWh; reserves', max(rs) if rs else None, last)
    print('\n'.join(DIAG))
    return 0


if __name__ == '__main__':
    sys.exit(main())
