"""Diagnosis of a day-ahead document: every TimeSeries ENTSO-E sends for a zone and a day (business type,
auction, classification sequence, resolution, period, number of points, mean price), to see which one the
readers keep. Writes data/history/diag_prices.json.   ENTSOE_TOKEN=… python scripts/diag_prices.py"""
import json, os, re, requests
from datetime import date, timedelta
CASES = [('FR', '10YFR-RTE------C', '2026-11-21'), ('NL', '10YNL----------L', '2026-11-21'), ('FR', '10YFR-RTE------C', '2026-11-20'),
         ('DE_LU', '10Y1001A1001A82H', '2026-11-21'), ('FR', '10YFR-RTE------C', '2026-11-20:3')]   # 21 Nov 2026: France and the Netherlands still missing on 3 Dec; ':3' = a three-day window
out = []
for zone, eic, day in CASES:
    day, span = (day.split(':') + ['1'])[:2]
    d = date.fromisoformat(day)
    from datetime import datetime, timezone
    from zoneinfo import ZoneInfo
    utc = lambda x: datetime(x.year, x.month, x.day, tzinfo=ZoneInfo('Europe/Paris')).astimezone(timezone.utc).strftime('%Y%m%d%H%M')
    p0, p1 = utc(d), utc(d + timedelta(days=int(span)))   # the Paris day(s), winter or summer time
    r = requests.get('https://web-api.tp.entsoe.eu/api', params={'securityToken': os.environ['ENTSOE_TOKEN'], 'documentType': 'A44', 'in_Domain': eic, 'out_Domain': eic, 'periodStart': p0, 'periodEnd': p1}, timeout=60)
    x = r.text
    series = []
    for ts in re.findall(r'<TimeSeries>(.*?)</TimeSeries>', x, re.S):
        tag = lambda t: (re.search(rf'<{t}>([^<]*)</{t}>', ts) or [None, None])[1]
        prices = [float(v) for v in re.findall(r'<price.amount>([^<]+)</price.amount>', ts)]
        series.append({'businessType': tag('businessType'), 'auction.type': tag('auction.type'), 'contract': tag('contract_MarketAgreement.type'),
                       'classificationSequence': tag('classificationSequence_AttributeInstanceComponent.position'), 'curveType': tag('curveType'),
                       'resolution': tag('resolution'), 'start': tag('start'), 'end': tag('end'), 'points': len(prices),
                       'mean_of_points': round(sum(prices) / len(prices), 2) if prices else None})
    why = re.search(r'<Reason>.*?<text>([^<]*)</text>', x, re.S)   # ENTSO-E's own words when it has nothing
    out.append({'zone': zone, 'day': day + ('' if span == '1' else f' +{span} days'), 'window': [p0, p1], 'status': r.status_code, 'n_series': len(series),
                'series': series, 'reason': why.group(1).strip() if why else None, 'head': x[:300]})
json.dump(out, open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'history', 'diag_prices.json'), 'w'), indent=1)
print(json.dumps(out, indent=1)[:4000])
