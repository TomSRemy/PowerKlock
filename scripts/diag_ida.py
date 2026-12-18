"""One-off probe: does ENTSO-E publish the intraday auction prices (SIDC IDA1/IDA2/IDA3) for a zone?
Energy Prices 12.1.D, documentType A44 with contract_MarketAgreement.type A07 (intraday); publication is voluntary
for each data provider. Spain is the control (it publishes since January 2026). Prints a table, writes nothing.
ENTSOE_TOKEN=… python scripts/diag_ida.py"""
import os, re, time, requests
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
ZONES = {'ES': '10YES-REE------0', 'FR': '10YFR-RTE------C', 'DE_LU': '10Y1001A1001A82H', 'BE': '10YBE----------2', 'NL': '10YNL----------L',
         'AT': '10YAT-APG------L', 'PT': '10YPT-REN------W', 'IT_NORD': '10Y1001A1001A73I', 'CH': '10YCH-SWISSGRIDZ', 'PL': '10YPL-AREA-----S',
         'CZ': '10YCZ-CEPS-----N', 'DK_1': '10YDK-1--------W', 'SE_3': '10Y1001A1001A46L', 'NO_2': '10YNO-2--------T', 'FI': '10YFI-1--------U',
         'HU': '10YHU-MAVIR----U', 'SI': '10YSI-ELES-----O', 'HR': '10YHR-HEP------M', 'RO': '10YRO-TEL------P', 'GR': '10YGR-HTSO-----Y',
         'SK': '10YSK-SEPS-----K', 'BG': '10YCA-BULGARIA-R', 'EE': '10Y1001A1001A39I', 'LT': '10YLT-1001A0008Q', 'LV': '10YLV-1001A00074'}
DAYS = ['2026-12-16', '2026-06-16', '2025-06-17']
utc = lambda x: datetime(x.year, x.month, x.day, tzinfo=ZoneInfo('Europe/Paris')).astimezone(timezone.utc).strftime('%Y%m%d%H%M')
def ask(eic, day, extra):
    d = date.fromisoformat(day)
    p = {'securityToken': os.environ['ENTSOE_TOKEN'], 'documentType': 'A44', 'in_Domain': eic, 'out_Domain': eic,
         'periodStart': utc(d), 'periodEnd': utc(d + timedelta(days=1))}
    p.update(extra)
    for k in range(3):
        try:
            r = requests.get('https://web-api.tp.entsoe.eu/api', params=p, timeout=60)
            if r.status_code in (429, 503): time.sleep(10 * (k + 1)); continue
            return r
        except requests.RequestException:
            time.sleep(5)
    return None
def read(r):
    if r is None: return 'no answer'
    x = r.text; out = []
    for ts in re.findall(r'<TimeSeries>(.*?)</TimeSeries>', x, re.S):
        tag = lambda t: (re.search(rf'<{t}>([^<]*)</{t}>', ts) or [None, None])[1]
        pr = [float(v) for v in re.findall(r'<price.amount>([^<]+)</price.amount>', ts)]
        out.append(f"contract={tag('contract_MarketAgreement.type')} seq={tag('classificationSequence_AttributeInstanceComponent.position')} "
                   f"auction={tag('auction.type')} res={tag('resolution')} n={len(pr)} mean={round(sum(pr)/len(pr),2) if pr else None} start={tag('start')}")
    why = re.search(r'<Reason>.*?<text>([^<]*)</text>', x, re.S)
    return out or f"HTTP {r.status_code}: {(why.group(1).strip() if why else x[:120])[:160]}"
for z, eic in ZONES.items():
    for day in DAYS:
        res = read(ask(eic, day, {'contract_MarketAgreement.type': 'A07'}))
        print(f'[ida] {z} {day} A07:', res if isinstance(res, str) else f'{len(res)} series')
        if not isinstance(res, str):
            for s in res: print('       ', s)
        time.sleep(1.2)
        if z in ('ES', 'FR') and day == DAYS[0]:
            for pos in (1, 2, 3):   # the same day, asked one auction at a time
                res = read(ask(eic, day, {'contract_MarketAgreement.type': 'A07', 'classificationSequence_AttributeInstanceComponent.position': pos}))
                print(f'[ida] {z} {day} A07 seq={pos}:', res if isinstance(res, str) else res)
                time.sleep(1.2)
