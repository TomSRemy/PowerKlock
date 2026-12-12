"""Sources the jobs read: allowed hosts only, and each source's timestamp convention (python3 tests/test_sources.py).

Rule (CLAUDE.md › Data; owner, 12 Dec. 2026): a site whose robots.txt or server refuses scripts is not read. Every
request to a host found forbidden on 12 Dec. 2026 sits behind a constant set to False (ODRE_ALLOWED, ELIA_ALLOWED…).

Convention of the site: a value belongs to the interval that STARTS at its slot, on the Paris clock of the delivery
day. Each source below is fed a synthetic answer and must land on that convention:
  RTE éCO2mix files     real time: instantaneous values at the stamp, kept on the stamp's slot; batteries: the
                        quarter-hour ENDING at the stamp, moved back one slot (across midnight too); consolidated:
                        half-hour averages from the stamp, held over their two quarter-hours; the October hour read
                        once as winter time, the March missing hour left out of the regional rows
  Open-Meteo            radiation and precipitation stamped at the END of their hour (« preceding hour mean »):
                        moved back one hour; temperature and wind (instantaneous) untouched
  PV_Live (GB solar)    half-hours stamped at their END: keyed by their start
  PICASSO (TransnetBW)  4-second cycles stamped at their start: 00:00:00 Paris is the day's first quarter-hour
  Energy-Charts, ENTSO-E, JAO, Elexon: stamped at the start already (checked against each other on 12 Dec. 2026);
                        their parsers are covered by test_prices_dst.py and test_fetch_requests.py
"""
import json
import os
import re
import sys
import tempfile
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
os.environ.setdefault('ENTSOE_TOKEN', 'test')

import eco2mix_files as E2M  # noqa: E402

FAILS = []


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'))
    if not ok:
        FAILS.append(name)


# ── 1. no request to a host that forbids scripts ────────────────────────────────────────────────────────────────────
FORBIDDEN = [  # (host pattern in code, guard that must sit in the same file when the pattern is there)
    (r'odre\.opendatasoft\.com/api', r'ODRE_ALLOWED = False'),
    (r'opendata\.elia\.be/api', r'ELIA_ALLOWED = (False|false)'),
    (r'data\.education\.gouv\.fr/api', r'VACATIONS_ALLOWED = False'),
    (r'query1\.finance\.yahoo\.com', r'YAHOO_ALLOWED = False|Yahoo Finance not read'),
    (r'api\.neso\.energy', r'NESO_ALLOWED = False'),
    (r'export\.arxiv\.org|api\.archives-ouvertes\.fr/search', r'(?!)'),
]
code_files = [os.path.join(d, f) for d in ('scripts', 'js') for f in os.listdir(os.path.join(ROOT, d))
              if f.endswith(('.py', '.js')) and not f.startswith('vendor')]
for path in code_files:
    src = open(os.path.join(ROOT, path), encoding='utf-8').read()
    live = '\n'.join(ln for ln in src.splitlines() if not ln.lstrip().startswith(('#', '//')))
    for host, guard in FORBIDDEN:
        if re.search(host, live) and not re.search(guard, src):
            check(f'{path}: {host} only behind its guard', False, 'a request to a host whose robots.txt forbids scripts')
check('no unguarded request to ODRÉ, Elia, data.education, Yahoo, NESO, arXiv, HAL', not FAILS)
for js in ('js/eco2mix.js', 'js/fr-rte.js', 'js/regions.js', 'js/load-factors.js', 'js/capacity-gc.js', 'js/status.js'):
    src = open(os.path.join(ROOT, js), encoding='utf-8').read()
    check(f'{js} reads no ODRÉ or Elia API in the browser', not re.search(r'opendatasoft\.com/api|opendata\.elia\.be', src))

# ── 2. RTE éCO2mix files: parsing ───────────────────────────────────────────────────────────────────────────────────
HEAD_N = ('Périmètre\tNature\tDate\tHeures\tConsommation\tPrévision J-1\tPrévision J\tNucléaire\tSolaire\t'
          'Hydraulique - Fil de l\u2019eau + éclusée\tEch. comm. Espagne\t Stockage batterie\tDéstockage batterie\t')


def nat_file(nature, rows):
    lines = [HEAD_N] + ['France\t%s\t%s\t%s\t%s\t' % (nature, d, hm, '\t'.join(map(str, v))) for d, hm, v in rows]
    return '\n'.join(lines + ['RTE ne pourra être tenu responsable…']).encode('cp1252').decode('cp1252')


tr = nat_file('Données temps réel', [('2026-12-11', '00:00', [59673, 59000, 59000, 48668, 0, 3026, -1239, -233, 23]),
                                     ('2026-12-11', '00:15', [59379, 58250, 58250, 48642, 'ND', 3052, -1300, -5, 74]),
                                     ('2026-12-11', '23:45', [60000, 60000, 60000, 48000, 0, 3000, -1300, -10, 50]),
                                     ('2026-12-12', '00:00', [61000, 61000, 61000, 48100, 0, 3000, -1300, -40, 90])])
R = E2M.parse(tr)
check('national row keyed like ODRÉ (date, heure, UTC date_heure, fields)',
      R[0]['date'] == '2026-12-11' and R[0]['heure'] == '00:00' and R[0]['date_heure'] == '2026-12-10T23:00:00+00:00'
      and R[0]['consommation'] == 59673 and R[0]['prevision_j1'] == 59000 and R[0]['nucleaire'] == 48668
      and R[0]['hydraulique_fil_eau_eclusee'] == 3026 and R[0]['ech_comm_espagne'] == -1239
      and R[0]['stockage_batterie'] == -233 and R[0]['destockage_batterie'] == 23, R[0])
check('ND is a missing value', R[1]['solaire'] is None)
HEAD_R = 'Périmètre\tNature\tDate\tHeures\tConsommation\tEolien\tTCH Eolien (%)\tTCH Solaire (%)\t'
reg = '\n'.join([HEAD_R] + ['Bretagne\tDonnées temps réel\t%s\t%s\t2000\t300\t20.5\t0\t' % (d, hm)
                            for d, hm in (('2026-03-29', '01:45'), ('2026-03-29', '02:00'), ('2026-03-29', '02:45'), ('2026-03-29', '03:00'),
                                          ('2026-10-25', '02:00'), ('2026-10-25', '03:00'))])
G = E2M.parse(reg, '53', drop_missing_hour=True)
hm = [(r['date'], r['heure']) for r in G]
check('regional: the March hour that does not exist is left out', ('2026-03-29', '02:00') not in hm and ('2026-03-29', '02:45') not in hm
      and ('2026-03-29', '03:00') in hm, hm)
oc = [r for r in G if r['date'] == '2026-10-25' and r['heure'] == '02:00'][0]
check('regional: the October 02:00 published once is winter time (01:00 UTC)', oc['date_heure'] == '2026-10-25T01:00:00+00:00', oc['date_heure'])
check('regional: label and code like ODRÉ, TCH as a number', G[0]['libelle_region'] == 'Bretagne' and G[0]['code_insee_region'] == '53'
      and G[0]['tch_eolien'] == 20.5)

# ── 3. RTE éCO2mix: slots of the stored days (batteries moved back, half-hours held) ────────────────────────────────
import fetch_rte_eco2mix as F  # noqa: E402

days = F.build_days(R, 'tr')
d11 = days['2026-12-11']
check('real time: instantaneous values stay on their stamp', d11['nuclear'][0] == 48668 and d11['nuclear'][1] == 48642 and d11['load'][95] == 60000)
check('real time: the battery value stamped 00:15 is the quarter-hour 00:00-00:15 (slot 0)',
      d11['batteryDischarge'][0] == 74 and d11['batteryCharge'][0] == -5, (d11['batteryDischarge'][:2], d11['batteryCharge'][:2]))
check('real time: the battery value stamped 00:00 next day closes the day before (slot 95)',
      d11['batteryDischarge'][95] == 90 and d11['batteryCharge'][95] == -40, (d11['batteryDischarge'][94:], d11['batteryCharge'][94:]))
check('real time: the battery value stamped 23:45 is 23:30-23:45 (slot 94); no 00:30 stamp, no value for slot 1',
      d11['batteryDischarge'][94] == 50 and d11['batteryDischarge'][1] is None, (d11['batteryDischarge'][:2], d11['batteryDischarge'][94:]))
df = nat_file('Données définitives', [('2025-06-15', '12:00', [50000, 50000, 50000, 40000, 9000, 3000, 0, 0, 0]),
                                      ('2025-06-15', '12:15', ['', 49000, 49000, '', '', '', '', '', '']),
                                      ('2025-06-15', '12:30', [51000, 51000, 51000, 41000, 9500, 3100, 0, 0, 0])])
dd = F.build_days(E2M.parse(df), 'def')['2025-06-15']
check('consolidated: a half-hour average starts at its stamp and is held over its two quarter-hours',
      dd['nuclear'][48] == dd['nuclear'][49] == 40000 and dd['nuclear'][50] == dd['nuclear'][51] == 41000 and dd['res'] == 30, dd['nuclear'][48:52])
check('consolidated: battery values are not moved (half-hour averages from the stamp)',
      F.build_days(E2M.parse(df), 'def')['2025-06-15']['batteryDischarge'][48] == 0)

with tempfile.TemporaryDirectory() as tmp:
    real_rows, F.E2M_DIR = E2M.rows, os.path.join(tmp, 'e2m')
    E2M.rows = lambda scope, nature, a, b, regions=None: [r for r in E2M.parse(tr if nature == 'tr' else df)]
    try:
        F.write_e2m(date(2026, 12, 11))
        e = json.load(open(os.path.join(tmp, 'e2m', '2026-12-11.json')))
        check('browser day file: RTE column names, 96 slots on the stamp, real-time dataset',
              e['dataset'] == 'real-time' and len(e['consommation']) == 96 and e['consommation'][0] == 59673
              and e['prevision_j'][1] == 58250 and e['ech_comm_espagne'][0] == -1239, {k: e[k][:2] for k in ('consommation', 'prevision_j')})
    finally:
        E2M.rows = real_rows

# ── 4. RTE éCO2mix regional: browser file ──────────────────────────────────────────────────────────────────────────
import fetch_fr_regions_monthly as M  # noqa: E402

with tempfile.TemporaryDirectory() as tmp:
    real_rows, M.LIVE = E2M.rows, os.path.join(tmp, 'live.json')
    rows_tr = E2M.parse('\n'.join([HEAD_R] + ['Bretagne\tDonnées temps réel\t2026-12-10\t%02d:%02d\t2000\t%d\t%s\t0\t' % (q // 4, q % 4 * 15, 300 + q, 10 + q % 2)
                                              for q in range(96)]), '53')
    E2M.rows = lambda scope, nature, a, b, regions=None: rows_tr if nature == 'tr' else []
    try:
        M.write_live(date(2026, 12, 11), backfill=True)
        L = json.load(open(M.LIVE))
        b = L['days']['2026-12-10']['Bretagne']
        check('regions file: daily means of the real-time rows, with the count', b['n'] == 96 and b['cons'] == 2000 and b['lf_wind'] == 10.5, b)
        check('regions file: monthly load factor with its count', L['lf']['Bretagne']['2026-12'] == [10.5, 0.0, 96, 96], L['lf'])
    finally:
        E2M.rows = real_rows

# ── 5. Open-Meteo: « preceding hour » series moved to the start of their hour ──────────────────────────────────────
import fcst_backtest as FB  # noqa: E402
import fetch_weather as FW  # noqa: E402

ans = {'hourly': {'time': ['2026-06-21T05:00', '2026-06-21T06:00', '2026-06-21T07:00'], 'global_tilted_irradiance_previous_day1': [0, 40, 180],
                  'shortwave_radiation': [0, 35, 160], 'temperature_2m': [12.0, 13.0, 15.0], 'wind_speed_100m': [5, 6, 7]}}
FB.om_hour_start(ans)
h = ans['hourly']
check('Open-Meteo: radiation stamped 06:00 (05:00-06:00 mean) belongs to the hour starting 05:00',
      h['global_tilted_irradiance_previous_day1'] == [40, 180, None] and h['shortwave_radiation'] == [35, 160, None], h)
check('Open-Meteo: temperature and wind (instantaneous) stay on their stamp', h['temperature_2m'] == [12.0, 13.0, 15.0] and h['wind_speed_100m'] == [5, 6, 7])
w = FW.hour_start([{'hourly': {'time': ['a', 'b'], 'shortwave_radiation': [0, 50], 'precipitation': [0.0, 1.2], 'temperature_2m': [3, 4]}}])[0]['hourly']
check('weather files: radiation and precipitation moved back one hour, temperature kept',
      w['shortwave_radiation'] == [50, None] and w['precipitation'] == [1.2, None] and w['temperature_2m'] == [3, 4], w)

# ── 6. PV_Live: half-hours stamped at their end ────────────────────────────────────────────────────────────────────
import fetch_country_capture as CC  # noqa: E402

check('PV_Live: the half-hour stamped 12:30 is keyed 12:00 (its start, as Elexon prices)',
      CC.pvlive_start('2026-06-21T12:30:00Z') == '2026-06-21T12:00' and CC.pvlive_start('2026-06-22T00:00:00Z') == '2026-06-21T23:30')

# ── 7. PICASSO cycles: stamped at their start ──────────────────────────────────────────────────────────────────────
import fetch_reserves as RS  # noqa: E402

head = '"Zeit (ISO 8601)";RTE_POS;RTE_NEG'
cyc = [head] + [f'2026-12-09T23:{m:02d}:{s:02d}Z;{100 + (m // 15)};N/A' for m in range(60) for s in range(0, 60, 4)]
cyc += [f'2026-12-10T{hh:02d}:{m:02d}:{s:02d}Z;50;N/A' for hh in range(0, 23) for m in range(60) for s in range(0, 60, 4)]
got = RS.cbmp_day('\n'.join(cyc), date(2026, 12, 10))
check('PICASSO: the cycle stamped 00:00:00 Paris starts the first quarter-hour', got and got[1]['up'][0] == 100 and got[1]['up'][1] == 101,
      got and got[1]['up'][:3])

# ── 8. RTE fleet kept from the file (ODRÉ no longer read) ──────────────────────────────────────────────────────────
import fetch_energy_charts as EC  # noqa: E402

out = {'source': 'x', 'countries': {'FR': {'years': [2024, 2025, 2026], 'types': {'Solar AC': [20.0, 25.0, 28.0], 'Wind onshore': [22.0, 23.0, 24.0],
                                                                              'Wind offshore': [1.0, 1.5, 2.0]}}}}
EC.rte_france(out, {2024: (24497, 24492), 2025: (30438, 25789)})
t = out['countries']['FR']['types']
check('RTE fleet: RTE years replace Energy-Charts, the next year scaled', t['Solar AC'][:2] == [24.497, 30.438] and t['Wind onshore'][1] == 24.289
      and out['countries']['FR']['src']['rteLast'] == 2025, t)

print(('✓ sources: every check passed' if not FAILS else f'✗ sources: {len(FAILS)} failed: ' + ', '.join(FAILS)))
sys.exit(1 if FAILS else 0)
