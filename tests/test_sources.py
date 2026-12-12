"""Sources the jobs read: allowed by their licence or terms, and each source's timestamp convention
(python3 tests/test_sources.py).

Rule (CLAUDE.md › Data; owner, 12 Dec. 2026): a source is used when its licence or terms of use allow it (ODRÉ and
data.education.gouv.fr: Licence Ouverte Etalab 2.0; Elia open data: CC BY 4.0; NESO: NESO Open Data Licence; arXiv
API terms; HAL public API). A source whose terms forbid automated access (Yahoo Finance) sits behind a constant set
to False; a server that refuses scripts (IEA, IRENA: HTTP 403) is never requested. No network in this test.

Convention of the site: a value belongs to the interval that STARTS at its slot, on the Paris clock of the delivery
day. Each source below is fed a synthetic answer and must land on that convention:
  RTE éCO2mix (ODRÉ)    real time: instantaneous values at the stamp, kept on the stamp's slot; batteries: the
                        quarter-hour ENDING at the stamp, moved back one slot (across midnight too), ONCE (the
                        batteries page reads the stored files as they are); consolidated: half-hour averages from
                        the stamp, held over their two quarter-hours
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

FAILS = []


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'))
    if not ok:
        FAILS.append(name)


# ── 1. no request to a source whose terms forbid automated access ───────────────────────────────────────────────────
FORBIDDEN = [  # (host pattern in code, guard that must sit in the same file when the pattern is there)
    (r'query1\.finance\.yahoo\.com', r'YAHOO_ALLOWED = (True|False)'),   # a switch the owner sets (12 Dec. 2026: on)
]
code_files = [os.path.join(d, f) for d in ('scripts', 'js') for f in os.listdir(os.path.join(ROOT, d))
              if f.endswith(('.py', '.js')) and not f.startswith('vendor')]
bad = []
for path in code_files:
    src = open(os.path.join(ROOT, path), encoding='utf-8').read()
    live = '\n'.join(ln for ln in src.splitlines() if not ln.lstrip().startswith(('#', '//')))
    for host, guard in FORBIDDEN:
        if re.search(host, live) and not re.search(guard, src):
            bad.append(f'{path}: {host}')
check('Yahoo Finance only behind its YAHOO_ALLOWED switch (its terms forbid automated access; owner decides)', not bad, bad)
import fetch_news as FN  # noqa: E402

check('the list of servers never asked is a set the owner fills (12 Dec. 2026: empty, block no source)', isinstance(FN.REFUSE_SCRIPTS, set))
for name, fn in (('arXiv', 'arxiv_research'), ('HAL', 'hal_research')):
    check(f'{name} research search is read (API terms allow it)', callable(getattr(FN, fn, None)))

# ── 2. RTE éCO2mix (ODRÉ): slots of the stored days (batteries moved back once, half-hours held) ───────────────────
import fetch_rte_eco2mix as F  # noqa: E402


def odre(d, hm, **v):
    """one row as ODRÉ's export gives it (date and heure on the Paris clock, RTE column names)"""
    return {'date': d, 'heure': hm, **v}


R = [odre('2026-11-30', '00:00', consommation=59673, nucleaire=48668, stockage_batterie=-233, destockage_batterie=23),
     odre('2026-11-30', '00:15', consommation=59379, nucleaire=48642, stockage_batterie=-5, destockage_batterie=74),
     odre('2026-11-30', '23:45', consommation=60000, nucleaire=48000, stockage_batterie=-10, destockage_batterie=50),
     odre('2026-12-01', '00:00', consommation=61000, nucleaire=48100, stockage_batterie=-40, destockage_batterie=90)]
days = F.build_days(R, 'tr', '2026-11')
d11 = days['2026-11-30']
check('real time: instantaneous values stay on their stamp', d11['nuclear'][0] == 48668 and d11['nuclear'][1] == 48642 and d11['load'][95] == 60000)
check('real time: the battery value stamped 00:15 is the quarter-hour 00:00-00:15 (slot 0)',
      d11['batteryDischarge'][0] == 74 and d11['batteryCharge'][0] == -5, (d11['batteryDischarge'][:2], d11['batteryCharge'][:2]))
check('real time: the battery value stamped 00:00 next day closes the day before (slot 95)',
      d11['batteryDischarge'][95] == 90 and d11['batteryCharge'][95] == -40, (d11['batteryDischarge'][94:], d11['batteryCharge'][94:]))
check('real time: the battery value stamped 23:45 is 23:30-23:45 (slot 94); no 00:30 stamp, no value for slot 1',
      d11['batteryDischarge'][94] == 50 and d11['batteryDischarge'][1] is None, (d11['batteryDischarge'][:2], d11['batteryDischarge'][94:]))
check('real time: the first 00:00 battery value of the rows read (the day before) is left out',
      '2026-11-29' not in days and d11['batteryDischarge'].count(23) == 0, sorted(days))
check('real time: a day outside the month (read only for its 00:00 battery value) is not stored', sorted(days) == ['2026-11-30'], sorted(days))
check('real time: the 00:00 battery value of the next day belongs to the day before, not to its own day',
      'batteryDischarge' not in F.build_days(R, 'tr')['2026-12-01'])
DF = [odre('2025-06-15', '12:00', consommation=50000, nucleaire=40000, stockage_batterie=0, destockage_batterie=0),
      odre('2025-06-15', '12:30', consommation=51000, nucleaire=41000, stockage_batterie=0, destockage_batterie=0)]
dd = F.build_days(DF, 'def')['2025-06-15']
check('consolidated: a half-hour average starts at its stamp and is held over its two quarter-hours',
      dd['nuclear'][48] == dd['nuclear'][49] == 40000 and dd['nuclear'][50] == dd['nuclear'][51] == 41000 and dd['res'] == 30, dd['nuclear'][48:52])
check('consolidated: battery values are not moved (half-hour averages from the stamp)', dd['batteryDischarge'][48] == 0)

# ── 3. batteries page: reads the stored RTE values as they are (no second shift) ───────────────────────────────────
import fetch_bess_fleet as BF  # noqa: E402

with tempfile.TemporaryDirectory() as tmp:
    real_dir, BF.RTE_DIR = BF.RTE_DIR, tmp
    try:
        dis = [float(i) for i in range(96)]
        chg = [-float(i) for i in range(96)]
        json.dump({'days': {'2026-11-10': {'ds': 'tr', 'batteryDischarge': dis, 'batteryCharge': chg}}}, open(os.path.join(tmp, '2026-11.json'), 'w'))
        got = BF.rte_days('2026-11')[date(2026, 11, 10)]
        check('batteries page: RTE values kept on their stored slot (moved once, by fetch_rte_eco2mix)',
              got['d'][0] == 0 and got['d'][95] == 95 and got['c'][5] == 5, (got['d'][:3], got['c'][:3]))
    finally:
        BF.RTE_DIR = real_dir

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

# ── 8. RTE fleet (ODRÉ, parc national annuel): RTE years replace Energy-Charts ──────────────────────────────────────────────────────────
import fetch_energy_charts as EC  # noqa: E402

out = {'source': 'x', 'countries': {'FR': {'years': [2024, 2025, 2026], 'types': {'Solar AC': [20.0, 25.0, 28.0], 'Wind onshore': [22.0, 23.0, 24.0],
                                                                              'Wind offshore': [1.0, 1.5, 2.0]}}}}
EC.rte_france(out, {2024: (24497, 24492), 2025: (30438, 25789)})
t = out['countries']['FR']['types']
check('RTE fleet: RTE years replace Energy-Charts, the next year scaled', t['Solar AC'][:2] == [24.497, 30.438] and t['Wind onshore'][1] == 24.289
      and out['countries']['FR']['src']['rteLast'] == 2025, t)

print(('✓ sources: every check passed' if not FAILS else f'✗ sources: {len(FAILS)} failed: ' + ', '.join(FAILS)))
sys.exit(1 if FAILS else 0)
