#!/usr/bin/env python3
"""RTE éCO2mix from RTE's own downloadable files (eco2mix.rte-france.com), in the shape ODRÉ's datasets had.

Why: odre.opendatasoft.com (ODRÉ) forbids scripts on its API and download paths in its robots.txt (`Disallow: /api/`,
`Disallow: /explore/dataset/*/download`), so the jobs stopped reading it (owner, 12 Dec. 2026: « sans enfreindre aucune
règle »). RTE publishes the same éCO2mix data as zipped files on eco2mix.rte-france.com, a host without robots.txt,
described in RTE's « Spécification des fichiers de données en puissance pour éCO2mix » (June 2025):
  eCO2mix_RTE_En-cours-TR.zip                  days with real-time data only (15 min)
  eCO2mix_RTE_En-cours-Consolide.zip           days with consolidated data (30 min), not yet final
  eCO2mix_RTE_Annuel-Definitif_<YYYY>.zip      final data of a year (30 min)
  eCO2mix_RTE_<Region>_<same>.zip              the same for each of the 12 mainland regions
Each zip holds one tab-separated text file (named .xls, Windows-1252), a header line, then 96 lines per day
(Date YYYY-MM-DD, Heures hh:mm), then RTE's disclaimer. ND, - and empty cells are missing values.

Timestamps (checked 12 Dec. 2026, see tests/test_sources.py and Méthodologie): real-time values are RTE's
« puissance instantanée » at the stamped time (the spec, 1.1); consolidated and final values are half-hour averages
stamped at the START of their half-hour (they match ENTSO-E's hourly averages that way, not shifted). The battery
columns of the real-time data are the exception: they follow the quarter-hour ENDING at the stamp (see
BATTERY_TR_END) and are moved back one quarter-hour by the callers that store them.

rows(scope, nature, start, end) returns a list of dicts keyed like ODRÉ's export (date, heure, date_heure in UTC
'+00:00', libelle_region, code_insee_region, consommation, nucleaire, tch_eolien, …) so the parsers that read ODRÉ
keep producing the same files.
"""
import io
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
import zipfile
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

BASE = 'https://eco2mix.rte-france.com/download/eco2mix/'
PARIS = ZoneInfo('Europe/Paris')
UA = {'User-Agent': 'PowerKlock/1.0 (open-data dashboard; RTE eCO2mix files)'}
SOURCE = 'RTE éCO2mix, files downloaded from eco2mix.rte-france.com'

# region code (INSEE) → (file name part, ODRÉ label). RTE spells two regions with their accents in the names of the
# consolidated and final files but without them in the real-time ones (checked 12 Dec. 2026): ACCENTED is tried after
# a 404.
REGIONS = {
    '84': ('Auvergne-Rhone-Alpes', 'Auvergne-Rhône-Alpes'),
    '27': ('Bourgogne-Franche-Comte', 'Bourgogne-Franche-Comté'),
    '53': ('Bretagne', 'Bretagne'),
    '24': ('Centre-Val-de-Loire', 'Centre-Val de Loire'),
    '44': ('Grand-Est', 'Grand Est'),
    '32': ('Hauts-de-France', 'Hauts-de-France'),
    '11': ('Ile-de-France', 'Île-de-France'),
    '28': ('Normandie', 'Normandie'),
    '75': ('Nouvelle-Aquitaine', 'Nouvelle-Aquitaine'),
    '76': ('Occitanie', 'Occitanie'),
    '52': ('Pays-de-la-Loire', 'Pays de la Loire'),
    '93': ('PACA', "Provence-Alpes-Côte d'Azur"),
}
LABEL_TO_CODE = {lab: c for c, (_, lab) in REGIONS.items()}
ACCENTED = {'Auvergne-Rhone-Alpes': 'Auvergne-Rh%C3%B4ne-Alpes', 'Bourgogne-Franche-Comte': 'Bourgogne-Franche-Comt%C3%A9'}

# RTE column header (normalised: no accent, lower case, letters and digits only) → ODRÉ field
COLS = {
    'consommation': 'consommation', 'previsionj1': 'prevision_j1', 'previsionj': 'prevision_j',
    'fioul': 'fioul', 'charbon': 'charbon', 'gaz': 'gaz', 'nucleaire': 'nucleaire', 'eolien': 'eolien',
    'solaire': 'solaire', 'hydraulique': 'hydraulique', 'pompage': 'pompage', 'bioenergies': 'bioenergies',
    'echphysiques': 'ech_physiques', 'tauxdeco2': 'taux_co2', 'thermique': 'thermique',
    'echcommangleterre': 'ech_comm_angleterre', 'echcommespagne': 'ech_comm_espagne', 'echcommitalie': 'ech_comm_italie',
    'echcommsuisse': 'ech_comm_suisse', 'echcommallemagnebelgique': 'ech_comm_allemagne_belgique',
    'fioultac': 'fioul_tac', 'fioulcogen': 'fioul_cogen', 'fioulautres': 'fioul_autres',
    'gaztac': 'gaz_tac', 'gazcogen': 'gaz_cogen', 'gazccg': 'gaz_ccg', 'gazautres': 'gaz_autres',
    'hydrauliquefildeleaueclusee': 'hydraulique_fil_eau_eclusee', 'hydrauliquelacs': 'hydraulique_lacs',
    'hydrauliquestepturbinage': 'hydraulique_step_turbinage', 'bioenergiesdechets': 'bioenergies_dechets',
    'bioenergiesbiomasse': 'bioenergies_biomasse', 'bioenergiesbiogaz': 'bioenergies_biogaz',
    'stockagebatterie': 'stockage_batterie', 'destockagebatterie': 'destockage_batterie',
    'eolienterrestre': 'eolien_terrestre', 'eolienoffshore': 'eolien_offshore', 'consommationcorrigee': 'consommation_corrigee',
}
for _k in ('thermique', 'nucleaire', 'eolien', 'solaire', 'hydraulique', 'bioenergies'):
    COLS['tco' + _k] = 'tco_' + _k
    COLS['tch' + _k] = 'tch_' + _k
# RTE real-time battery columns: the value stamped T is the quarter-hour ending at T (Energy-Charts / ENTSO-E,
# Nov.-Dec. 2026: mean gap 12 MW read as ending, 31 MW read as starting, correlation 0.94 vs 0.74)
BATTERY_TR_END = ('stockage_batterie', 'destockage_batterie')


def norm(h):
    h = unicodedata.normalize('NFKD', h).encode('ascii', 'ignore').decode().lower()
    h = re.sub(r'\(.*?\)', '', h)
    return re.sub(r'[^a-z0-9]', '', h)


def num(v):
    v = (v or '').strip()
    if not v or v in ('ND', '-'):
        return None
    try:
        x = float(v.replace(',', '.'))
    except ValueError:
        return None
    return int(x) if x.is_integer() and '.' not in v else x


_cache = {}


def fetch_zip(name, tries=4):
    """text of the file inside eCO2mix_RTE_<name>.zip, or None when RTE has no such file (404)"""
    if name in _cache:
        return _cache[name]
    text = _fetch_zip(name, tries)
    head = name.split('_')[0]
    if text is None and head in ACCENTED:
        text = _fetch_zip(ACCENTED[head] + name[len(head):], tries)
    _cache[name] = text
    return text


def _fetch_zip(name, tries):
    url = BASE + 'eCO2mix_RTE_' + name + '.zip'
    body = None
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r:
                body = r.read()
            break
        except urllib.error.HTTPError as e:
            if e.code == 404:
                break
            print(f'  {name}: HTTP {e.code}', file=sys.stderr, flush=True)
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            print(f'  {name}: {e}', file=sys.stderr, flush=True)
        time.sleep(5 * (k + 1))
    else:
        raise RuntimeError('eco2mix.rte-france.com not reachable (' + name + ')')
    text = None
    if body and body[:2] == b'PK':
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            text = z.read(z.namelist()[0]).decode('cp1252', 'replace')
    return text


def parse(text, region=None, drop_missing_hour=False):
    """ODRÉ-like rows of one file. region: INSEE code of a regional file (adds libelle_region / code_insee_region).
    drop_missing_hour: leave out the rows of the hour the clock skips in March (RTE fills them with copies; ODRÉ's
    regional datasets had no row there). The October hour RTE publishes once is read as the winter-time one."""
    out = []
    if not text:
        return out
    lines = text.splitlines()
    head = [norm(h) for h in lines[0].split('\t')]
    idx = {COLS[h]: i for i, h in enumerate(head) if h in COLS}
    i_date, i_hour = head.index('date'), head.index('heures')
    i_nat = head.index('nature') if 'nature' in head else None
    for ln in lines[1:]:
        c = ln.split('\t')
        if len(c) <= i_hour or not re.match(r'^\d{4}-\d{2}-\d{2}$', c[i_date] or '') or not re.match(r'^\d{2}:\d{2}$', c[i_hour] or ''):
            continue
        d, hm = c[i_date], c[i_hour]
        loc = datetime(int(d[:4]), int(d[5:7]), int(d[8:10]), int(hm[:2]), int(hm[3:5]), tzinfo=PARIS, fold=1)
        utc = loc.astimezone(timezone.utc)
        if utc.astimezone(PARIS).replace(tzinfo=None) != loc.replace(tzinfo=None):
            if drop_missing_hour:
                continue                     # 02:00-02:45 on the last Sunday of March does not exist
        r = {'date': d, 'heure': hm, 'date_heure': utc.isoformat()}
        if i_nat is not None:
            r['nature'] = c[i_nat]
        if region:
            r['code_insee_region'], r['libelle_region'] = region, REGIONS[region][1]
        for f, i in idx.items():
            r[f] = num(c[i]) if i < len(c) else None
        out.append(r)
    return out


def _files(nature, start, end, prefix):
    """file names (without eCO2mix_RTE_ and .zip) covering [start, end] for a nature: 'tr' or 'def'"""
    if nature == 'tr':
        return [prefix + 'En-cours-TR']
    names = [prefix + 'Annuel-Definitif_%d' % y for y in range(start.year, min(end.year, date.today().year - 1) + 1)]
    if end.year >= date.today().year - 1:
        names.append(prefix + 'En-cours-Consolide')
    return names


def rows(scope, nature, start, end, regions=None):
    """ODRÉ-like rows of RTE éCO2mix for Paris days start..end (dates or 'YYYY-MM-DD').
    scope 'national' or 'regional'; nature 'tr' (real time, 15 min) or 'def' (consolidated and final, 30 min: the
    final file of a year wins over the consolidated one for the same day)."""
    start = date.fromisoformat(str(start)[:10])
    end = date.fromisoformat(str(end)[:10])
    lo, hi = start.isoformat(), end.isoformat()
    targets = [None] if scope == 'national' else list(regions or REGIONS)
    out = []
    for reg in targets:
        prefix = '' if reg is None else REGIONS[reg][0] + '_'
        got = {}
        for name in _files(nature, start, end, prefix):
            for r in parse(fetch_zip(name), reg, drop_missing_hour=reg is not None):
                if lo <= r['date'] <= hi:
                    got.setdefault((r['date'], r['heure']), r)      # final first, then consolidated
        out.extend(got[k] for k in sorted(got))
    return out


def label_rows(rows_, field_map):
    """rename fields: {odre_field: new_name}"""
    return [{field_map.get(k, k): v for k, v in r.items()} for r in rows_]


if __name__ == '__main__':
    a = sys.argv[1:] or ['national', 'tr', (date.today() - timedelta(days=1)).isoformat(), date.today().isoformat()]
    rs = rows(*a[:4])
    print(len(rs), 'rows', rs[:1])
