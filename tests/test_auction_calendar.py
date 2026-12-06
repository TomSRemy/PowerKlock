#!/usr/bin/env python3
"""The auction calendar (data/auction_calendar.json): its three readers, on saved samples of their sources.

- French State GO auctions: the EEX « Calendar 2027 » table (tests/fixtures/auctions/eex_go_calendar.html, trimmed from
  the live page) and the text of EEX's 2026 calendar PDF; times, the « 12:00 AM » matching read as noon, the PDF used
  only for a year the page no longer shows;
- EU ETS auctions: a small synthetic EEX Auction_Calendar xlsx built here (both layouts EEX uses, a holiday, the
  Document History version), and the choice of the newest file for each scheme and year;
- CRE tenders open now: the CRE « Appels d'offres » page (two open tenders and a closed one, the status filter count);
- the shared file: a job replaces only its own types.
"""
import datetime as dt
import io
import json
import os
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import auction_calendar as acal  # noqa: E402
import fetch_cre_open_tenders as cre  # noqa: E402
import fetch_ets_auction_calendar as ets  # noqa: E402
import go_auction_calendar as go  # noqa: E402

FX = os.path.join(ROOT, 'tests', 'fixtures', 'auctions')
errors = []


def check(ok, msg):
    if not ok:
        errors.append(msg)


def fx(name):
    with open(os.path.join(FX, name), encoding='utf-8') as f:
        return f.read()


# ── GO: the page's table ──
html = fx('eex_go_calendar.html')
rows = go.parse_html(html)
check([r['auction_month'] for r in rows] == ['2027-01', '2027-02', '2027-03', '2027-12'], f'GO table months: {[r["auction_month"] for r in rows]}')
jan = rows[0] if rows else {}
check(jan.get('production_month') == '2026-10', 'GO January 2027 auction sells October 2026 production')
check((jan.get('open'), jan.get('limits'), jan.get('close'), jan.get('matching')) == ('2027-01-13', '2027-01-19', '2027-01-20', '2027-01-20'), f'GO January 2027 dates: {jan}')
check((jan.get('open_time'), jan.get('limits_time'), jan.get('close_time'), jan.get('matching_time')) == ('10:00', '16:00', '10:00', '12:00'),
      'GO times: opening 10:00, cash limits 16:00 (4:00 PM), closure 10:00, matching « 12:00 AM » read as noon')
check(go.column_times('10:00 AM 4:00 PM 10:00 AM 12:00 AM') == ['10:00', '16:00', '10:00', '12:00'], 'column_times')
check(go.column_times('no time here') == [None] * 4, 'column_times without times')
pdfs = go.find_pdfs(html)
check(list(pdfs) == [2026] and pdfs[2026].endswith('French_GO_Auctions_Calendar_2026.pdf'), f'GO calendar PDF link: {pdfs}')

# ── GO: the PDF text, and read() taking the PDF only for a year the page no longer shows ──
text = fx('eex_go_calendar_2026_pdf.txt')
prow = go.parse_text(text)
check(len(prow) == 12, f'GO 2026 PDF: {len(prow)} auctions, expected 12')
dec = next((r for r in prow if r['auction_month'] == '2026-12'), {})
check((dec.get('open'), dec.get('close'), dec.get('matching'), dec.get('production_month')) == ('2026-12-09', '2026-12-16', '2026-12-16', '2026-09'), f'GO December 2026 (PDF): {dec}')
check(prow and prow[0]['production_month'] == '2025-09', 'GO January 2026 (two order books): the first production month is kept')
asked = []
fake_pdf = object()
go.pdf_text = lambda content: text if content is fake_pdf else ''
got = go.read(html, lambda u: asked.append(u) or fake_pdf, dt.date(2026, 12, 6))
check(len(asked) == 1 and len(got) == 16, f'GO read in Dec. 2026: the 2026 PDF once and 12 + 4 auctions (got {len(asked)} PDF, {len(got)} auctions)')
nxt = [e for e in got if e['date'] >= '2026-12-06']
check(nxt and nxt[0]['date'] == '2026-12-16' and nxt[0]['time'] == '10:00' and nxt[0]['tz'] == 'Europe/Paris', 'GO: the next auction on 6 Dec. 2026 closes on 16 Dec. 2026 at 10:00 Paris')
check(all(e['type'] == 'go_fr' and e['label_fr'] and e['label_en'] and e['source_url'] and e['checked'] == '2026-12-06' for e in got), 'GO entries carry type, labels, source and checked day')
check(got and got[-1]['source_url'] == go.URL and nxt[0]['source_url'].endswith('.pdf'), 'GO: each entry names the document it was read from')
asked.clear()
go.read(html, lambda u: asked.append(u), dt.date(2027, 1, 5))
check(not asked, 'GO read in 2027: the 2026 PDF is not downloaded any more')


# ── ETS: a synthetic EEX calendar ──
def xlsx(rows):
    """A minimal .xlsx with one « Calendar » sheet: strings inline, numbers as numbers."""
    def cell(ref, v):
        if v is None:
            return ''
        if isinstance(v, (int, float)):
            return f'<c r="{ref}"><v>{v}</v></c>'
        return f'<c r="{ref}" t="inlineStr"><is><t>{v}</t></is></c>'
    body = ''.join(f'<row r="{i + 1}">' + ''.join(cell(f'{chr(65 + j)}{i + 1}', v) for j, v in enumerate(r)) + '</row>' for i, r in enumerate(rows))
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w') as z:
        z.writestr('xl/workbook.xml', '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                   '<sheets><sheet name="Calendar" sheetId="1" r:id="rId1"/></sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
        z.writestr('xl/worksheets/sheet1.xml', '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + body + '</sheetData></worksheet>')
    return b.getvalue()


def serial(d):
    return (d - dt.date(1899, 12, 30)).days


HEAD = ['Week 50', 'Call Trading Period', 'Product Code', 'Trading Period', 'Volume', None, 'Auction Name']
EU3 = 'Spot Market - EU Primary Auction CAP3 - EUA'
old = xlsx([['Emissions Primary Auction Schedule'], ['Document History'], ['Date', 'Version', 'Reason'],
            [serial(dt.date(2026, 7, 28)), '1.0', 'Initial publication'], [serial(dt.date(2026, 11, 24)), '4.1', 'Cancellation'],
            HEAD,
            ['Monday', '09.00 am - 11.00 am', 'T3PA', '4th Period', 2791500, None, EU3], [serial(dt.date(2026, 12, 7))],
            ['Tuesday', 'Christmas Eve'], [serial(dt.date(2026, 12, 8))],
            ['Wednesday', '09.00 am - 11.00 am', 'T3PA', '4th Period', 1944000, None, 'Spot Market - Polish Primary Auction CAP3 - EUA'], [serial(dt.date(2026, 12, 9))],
            ['Friday', '09.00 am - 11.00 am', 'T3PA', '4th Period', 1544500, None, 'Spot Market - German Primary Auction - EUA'], [serial(dt.date(2026, 12, 11))],
            ['Monday', '09.00 am - 11.00 am', 'T3PA', '4th Period', 2700000, None, EU3], [serial(dt.date(2026, 10, 5))]])
v, a = ets.parse_calendar(old)
check(v == dt.date(2026, 11, 24), f'ETS: the version is the latest Document History date ({v})')
check([x['date'] for x in a] == ['2026-12-07', '2026-12-09', '2026-12-11', '2026-10-05'], f'ETS: the auction days, a holiday skipped ({[x["date"] for x in a]})')
check(a and a[0]['time'] == '09:00-11:00' and a[0]['volume'] == 2791500 and a[0]['product_code'] == 'T3PA', f'ETS: window, volume and code ({a[:1]})')
# the ETS2 layout: the auction on the date row, under its weekday
e2 = xlsx([['Document History'], [serial(dt.date(2026, 9, 30)), '1.0', 'Initial publication of ETS2 Primary Auction calendars'],
           ['Week 3', 'Call Trading Period', 'Product Code', 'Trading Period', 'Volume', None, 'Auction Name'],
           ['Monday'], [serial(dt.date(2027, 1, 18)), '01.00 pm - 03.00 pm', 'AEU2', '4th Period', 5530500, None, 'Spot Market - EU Primary Auction CAP4 - ETS2 Allowances']])
v2, a2 = ets.parse_calendar(e2)
check(len(a2) == 1 and a2[0]['date'] == '2027-01-18' and a2[0]['time'] == '13:00-15:00', f'ETS2 layout: {a2}')
# a newer file for the same scheme and year wins; the older one only fills what it alone covers
newer = [dict(x, volume=(x['volume'] or 0) + 1) for x in a if x['date'] >= '2026-12-01']
sel = ets.select([('old.xlsx', dt.date(2026, 9, 1), a), ('new.xlsx', v, newer), ('e2.xlsx', v2, a2)], dt.date(2026, 12, 6))
check({e['source_url'] for e in sel if e['type'] == 'ets1'} == {'new.xlsx'}, 'ETS: the newest file of a scheme and year is kept')
check(not any(e['date'] < '2026-11-05' for e in sel), 'ETS: auctions older than 31 days are dropped')
pl = next((e for e in sel if e['platform'] == 'PL'), {})
check(pl.get('label_fr') == 'Enchère EUA · Pologne' and pl.get('label_en') == 'EUA auction · Poland', f'ETS labels: {pl}')
eu2 = next((e for e in sel if e['type'] == 'ets2'), {})
check(eu2.get('label_fr') == 'Enchère quotas ETS2 · UE (CAP4)' and eu2.get('tz') == 'Europe/Berlin', f'ETS2 entry: {eu2}')
check(ets.window('01.00 pm - 03.00 pm') == '13:00-15:00' and ets.window('') is None, 'ETS window')
check(ets.find_links('<a href="/fileadmin/x/EEX_Auction_Calendar_24.11.2026.xlsx">x</a><a href="/a/EEX_Auction_Calendar_24.11.2026.pdf">p</a>')
      == ['https://www.eex.com/fileadmin/x/EEX_Auction_Calendar_24.11.2026.xlsx'], 'ETS: only the xlsx calendars are downloaded')

# ── CRE tenders open now ──
items, expected = cre.parse(fx('cre_appels_doffres.html'))
check(expected == 8, f'CRE: the status filter counts 8 open tenders ({expected})')
check(len(items) == 2 and all(x['status'] == 'En cours' for x in items), f'CRE: two open tenders, the closed one left out ({len(items)})')
w = items[0] if items else {}
check(w.get('updated') == '2026-12-04' and w.get('kind') == "Appel d'offres" and w.get('territory') == 'Métropole' and w.get('sectors') == ['Éolien terrestre'], f'CRE first tender: {w}')
check(w.get('url', '').startswith('https://www.cre.fr/documents/appels-doffres/') and 'vent' in w.get('title', ''), 'CRE: title and absolute link')

# ── the shared file: each job replaces only its own types ──
with tempfile.TemporaryDirectory() as d:
    p = os.path.join(d, 'cal.json')
    data = acal.load(p)
    acal.replace_types(data, ['go_fr'], got, {'name': 'EEX', 'url': go.URL})
    acal.save(data, p)
    data = acal.load(p)
    acal.replace_types(data, ['ets1', 'ets2'], sel, {'name': 'EEX', 'url': ets.PAGE})
    acal.save(data, p)
    data = acal.load(p)
    acal.replace_types(data, ['ets1', 'ets2'], sel[:1])
    acal.save(data, p)
    with open(p, encoding='utf-8') as f:
        back = json.load(f)
    types = [e['type'] for e in back['auctions']]
    check(types.count('go_fr') == len(got) and types.count('ets1') + types.count('ets2') == 1, f'shared file: {len(types)} entries, {set(types)}')
    check(set(back['sources']) == {'go_fr', 'ets1', 'ets2'} and back['updated'], 'shared file: sources and update time')
    need = {'type', 'label_fr', 'label_en', 'date', 'time', 'tz', 'source_url', 'checked'}
    check(all(need <= set(e) for e in back['auctions']), 'shared file: every entry has the common fields')

# ── the published file, when present ──
pub = os.path.join(ROOT, 'data', 'auction_calendar.json')
if os.path.exists(pub):
    with open(pub, encoding='utf-8') as f:
        P = json.load(f)
    need = {'type', 'label_fr', 'label_en', 'date', 'time', 'tz', 'source_url', 'checked'}
    bad = [e for e in P.get('auctions', []) if not need <= set(e) or len(e['date']) != 10]
    check(not bad, f'data/auction_calendar.json: {len(bad)} entries without the common fields')

if errors:
    print('\n'.join('✗ ' + e for e in errors))
    sys.exit(1)
print('✓ auction calendar: GO table and PDF, ETS calendars (synthetic xlsx), CRE open tenders, shared file')
