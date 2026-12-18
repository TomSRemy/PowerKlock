"""One-off probe (prints only, writes nothing): what ENTSO-E publishes about the intraday auctions (SIDC IDA1/2/3).
18 Dec. 2026: prices (12.1.D, A44 + contract A07) exist for Spain and Czechia only, not France. This run looks at the
France–Spain border: intraday congestion income (12.1.E) and intraday scheduled exchanges, whose ratio is the price
spread, so French price = Spanish price − spread.   ENTSOE_TOKEN=… python scripts/diag_ida.py"""
import os, re, time, requests
FR, ES, DE, BE = '10YFR-RTE------C', '10YES-REE------0', '10Y1001A1001A82H', '10YBE----------2'
P0, P1 = '202612162300', '202612172300'   # delivery day 17 Dec. 2026, Paris time
def ask(extra):
    p = {'securityToken': os.environ['ENTSOE_TOKEN'], 'periodStart': P0, 'periodEnd': P1}
    p.update(extra)
    for k in range(3):
        try:
            r = requests.get('https://web-api.tp.entsoe.eu/api', params=p, timeout=90)
            if r.status_code in (429, 503): time.sleep(10 * (k + 1)); continue
            return r
        except requests.RequestException:
            time.sleep(5)
    return None
def show(label, extra):
    r = ask(extra)
    if r is None: print(f'[ida] {label}: no answer'); return
    x = r.text; ts_all = re.findall(r'<TimeSeries>(.*?)</TimeSeries>', x, re.S)
    if not ts_all:
        why = re.search(r'<Reason>.*?<text>([^<]*)</text>', x, re.S)
        print(f'[ida] {label}: HTTP {r.status_code}: {(why.group(1).strip() if why else x[:160])[:170]}'); return
    print(f'[ida] {label}: {len(ts_all)} series')
    for ts in ts_all[:12]:
        tag = lambda t: (re.search(rf'<{t}[^>]*>([^<]*)</{t}>', ts) or [None, None])[1]
        vals = [float(v) for v in re.findall(r'<(?:quantity|price\.amount|congestionCost_Price\.amount)>([^<]+)<', ts)]
        print(f"        business={tag('businessType')} contract={tag('contract_MarketAgreement.type')} seq={tag('classificationSequence_AttributeInstanceComponent.position')} "
              f"auction={tag('auction.type')} in={tag('in_Domain.mRID')} out={tag('out_Domain.mRID')} res={tag('resolution')} start={tag('start')} "
              f"n={len(vals)} sum={round(sum(vals), 2) if vals else None} first={vals[:6]}")
    time.sleep(1.5)
for a, b, name in ((FR, ES, 'FR>ES'), (ES, FR, 'ES>FR'), (FR, DE, 'FR>DE'), (DE, FR, 'DE>FR'), (FR, BE, 'FR>BE')):
    io = {'in_Domain': b, 'out_Domain': a}
    for c in ('A07', 'A01'):   # intraday, then day-ahead as the control
        show(f'{name} congestion income B10 contract={c}', {'documentType': 'A25', 'businessType': 'B10', 'contract_MarketAgreement.type': c, **io})
    show(f'{name} implicit allocation capacity A31/A01 contract=A07', {'documentType': 'A31', 'auction.Type': 'A01', 'contract_MarketAgreement.Type': 'A07', **io})
    for c in ('A07', 'A05', 'A01'):
        show(f'{name} scheduled exchanges A09 contract={c}', {'documentType': 'A09', 'contract_MarketAgreement.Type': c, **io})
    show(f'{name} flow-based/implicit B05 A25 contract=A07', {'documentType': 'A25', 'businessType': 'B05', 'contract_MarketAgreement.Type': 'A07', **io})
