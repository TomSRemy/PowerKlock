#!/usr/bin/env python3
"""Hourly cloud cover and temperature, day-before run vs same-day run, 9 cities, 7 Dec 2026 (Open-Meteo previous-runs API).
Writes verif/open-meteo_previous-runs_2026-12-07.json and film_data.json['meteo']. Weather data by Open-Meteo.com (CC BY 4.0)."""
import json, os, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'film_data.json')))
cities = D['cities']; names = list(cities)
lat = ','.join(str(cities[c][1]) for c in names); lon = ','.join(str(cities[c][0]) for c in names)
raw, out = {}, {'cities': names, 'models': {}}
for m in ['ecmwf_ifs025', 'meteofrance_seamless']:
    url = ('https://previous-runs-api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s&hourly=cloud_cover,cloud_cover_previous_day1,'
           'temperature_2m,temperature_2m_previous_day1&models=%s&start_date=2026-12-07&end_date=2026-12-07&timezone=Europe%%2FParis' % (lat, lon, m))
    r = json.load(urllib.request.urlopen(url, timeout=60)); raw[m] = r
    per = {}
    for c, loc in zip(names, r):
        h = loc['hourly']; per[c] = {k: h[k] for k in ['cloud_cover', 'cloud_cover_previous_day1', 'temperature_2m', 'temperature_2m_previous_day1']}
    out['models'][m] = per
json.dump(raw, open(os.path.join(HERE, 'verif', 'open-meteo_previous-runs_2026-12-07.json'), 'w'))
D['meteo'] = out
json.dump(D, open(os.path.join(HERE, 'film_data.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
# checks against chiffres_verifies.md
avg = lambda xs: sum(xs) / len(xs)
for m in out['models']:
    P = out['models'][m]
    c0 = avg([avg(P[c]['cloud_cover_previous_day1'][11:17]) for c in names]); c1 = avg([avg(P[c]['cloud_cover'][11:17]) for c in names])
    t = avg([avg(P[c]['temperature_2m'][11:17]) - avg(P[c]['temperature_2m_previous_day1'][11:17]) for c in names])
    print(m, 'clouds 11-16h %.1f -> %.1f' % (c0, c1), 'temp delta 11-16h %.2f' % t,
          'Paris 14-15h %.1f -> %.1f' % (avg(P['Paris']['temperature_2m_previous_day1'][14:16]), avg(P['Paris']['temperature_2m'][14:16])))
