#!/usr/bin/env python3
"""
EU ETS1 and ETS2 primary auction calendars (EEX) -> data/auction_calendar.json (types ets1, ets2).

EEX lists its auction calendars on https://www.eex.com/en/trading-resources/trading-information/calendar
(robots.txt allows every reader). Each calendar is an Excel file (…Auction_Calendar….xlsx) whose « Calendar » sheet
holds, week by week, one row per auction day: weekday, bidding window (« 09.00 am - 11.00 am »), product code,
trading period, volume and auction name (« Spot Market - EU Primary Auction CAP3 - EUA »), the date itself on the row
below; and a « Document History » block whose latest date is the version of the file.

The job downloads every …Auction_Calendar….xlsx linked on the page, reads them with the standard library (an .xlsx
is a zip of XML files: no extra package), and for each scheme and year keeps the newest version (several files may
cover the same year: the current calendar and an older one). Only auctions from 31 days ago onwards are kept.
Times are EEX's, written « CET »: the local time of Leipzig, the same as Paris.

Runs on the 2nd of each month (workers/scheduler/schedule.json, .github/workflows/fetch_ets_auction_calendar.yml).
"""
import io
import re
import sys
import zipfile
import datetime as dt
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auction_calendar as acal  # noqa: E402

BASE = 'https://www.eex.com'
PAGE = BASE + '/en/trading-resources/trading-information/calendar'
UA = 'Mozilla/5.0 (PowerKlock data fetch)'
NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
      'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
      'p': 'http://schemas.openxmlformats.org/package/2006/relationships'}
WEEKDAYS = {'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'}
PLATFORMS = [('Northern Irish', 'NI', 'Irlande du Nord', 'Northern Ireland'), ('Polish', 'PL', 'Pologne', 'Poland'),
             ('German', 'DE', 'Allemagne', 'Germany'), ('EU', 'EU', 'UE (CAP)', 'EU (CAP)')]
EXCEL_EPOCH = dt.date(1899, 12, 30)


# ── xlsx with the standard library ──────────────────────────────────────────
def _col(ref):
    n = 0
    for ch in re.match(r'[A-Z]+', ref).group(0):
        n = n * 26 + ord(ch) - 64
    return n - 1


def read_sheet(content, name):
    """Rows of one sheet as lists of values (str, float or None), by column position."""
    z = zipfile.ZipFile(io.BytesIO(content))
    strings = []
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', NS):
            strings.append(''.join(t.text or '' for t in si.iter('{%s}t' % NS['m'])))
    wb = ET.fromstring(z.read('xl/workbook.xml'))
    rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels')).findall('p:Relationship', NS)}
    target = None
    for s in wb.find('m:sheets', NS):
        if s.get('name') == name:
            target = rels[s.get('{%s}id' % NS['r'])]
    if not target:
        return []
    path = target.lstrip('/') if target.startswith('/') else 'xl/' + target
    rows = []
    for r in ET.fromstring(z.read(path)).iter('{%s}row' % NS['m']):
        row = {}
        for c in r.findall('m:c', NS):
            t, v = c.get('t'), c.find('m:v', NS)
            if t == 's' and v is not None:
                val = strings[int(v.text)]
            elif t == 'inlineStr':
                val = ''.join(x.text or '' for x in c.iter('{%s}t' % NS['m']))
            elif v is None or v.text is None:
                val = None
            elif t in ('str', 'e'):
                val = v.text
            else:
                try:
                    val = float(v.text)
                except ValueError:
                    val = v.text
            row[_col(c.get('r'))] = val
        idx = int(r.get('r')) - 1
        while len(rows) < idx:
            rows.append([])
        rows.append([row.get(i) for i in range(max(row) + 1)] if row else [])
    return rows


def as_date(v):
    if isinstance(v, float) and 30000 < v < 80000:
        return EXCEL_EPOCH + dt.timedelta(days=int(v))
    if isinstance(v, str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}.*', v):
        return dt.date.fromisoformat(v[:10])
    return None


def window(s):
    """« 09.00 am - 11.00 am » -> « 09:00-11:00 »."""
    t = []
    for h, m, ap in re.findall(r'(\d{1,2})[.:](\d{2})\s*(am|pm)', s or '', re.I):
        t.append(f'{int(h) % 12 + (12 if ap.lower() == "pm" else 0):02d}:{m}')
    return '-'.join(t[:2]) if t else None


# ── the calendar sheet ──────────────────────────────────────────────────────
def parse_calendar(content):
    """(version date, [auctions]) of one EEX auction calendar file."""
    rows = read_sheet(content, 'Calendar')
    cell = lambda r, i: r[i] if i is not None and i < len(r) else None
    cols, out, version = None, [], None
    hist = False
    for k, r in enumerate(rows):
        a = cell(r, 0)
        if isinstance(a, str) and a.strip() == 'Document History':
            hist = True
            continue
        if hist and as_date(a):
            version = max(version or as_date(a), as_date(a))
        if isinstance(a, str) and a.startswith('Week') and any(isinstance(c, str) and 'Auction Name' in c for c in r):
            hist = False
            cols = {str(c).strip(): i for i, c in enumerate(r) if isinstance(c, str)}
            continue
        if not cols:
            continue
        # two layouts: the auction on the weekday row, its date on the row below (ETS1 files), or the auction on
        # the date row itself, under its weekday (ETS2 files)
        if isinstance(a, str) and a.strip().lower() in WEEKDAYS:
            nxt = rows[k + 1] if k + 1 < len(rows) else []
            day = as_date(cell(nxt, 0))
        else:
            day = as_date(a)
        name = cell(r, cols.get('Auction Name'))
        tm = window(cell(r, cols.get('Call Trading Period')))
        if not (name and tm and day):
            continue   # a day without auction (holiday, gap)
        vol = cell(r, cols.get('Volume'))
        out.append({'date': day.isoformat(), 'time': tm, 'name': str(name).strip(),
                    'product_code': cell(r, cols.get('Product Code')), 'period': cell(r, cols.get('Trading Period')),
                    'volume': int(vol) if isinstance(vol, float) else None})
    return version, out


def entry(a, source_url, checked):
    name = a['name']
    scheme = 'ets2' if 'ETS2' in name else 'ets1'
    product = name.rsplit(' - ', 1)[-1].strip() if ' - ' in name else ('ETS2' if scheme == 'ets2' else 'EUA')
    plat = next((p for p in PLATFORMS if p[0] in name), ('', 'EU', 'UE', 'EU'))
    cap = re.search(r'CAP\d', name)
    pfr, pen = (plat[2].replace('CAP', cap.group(0)), plat[3].replace('CAP', cap.group(0))) if cap else (plat[2].replace(' (CAP)', ''), plat[3].replace(' (CAP)', ''))
    prod_fr = 'quotas ETS2' if scheme == 'ets2' else 'EUA'
    prod_en = 'ETS2 allowances' if scheme == 'ets2' else 'EUA'
    return {'type': scheme, 'label_fr': f'Enchère {prod_fr} · {pfr}', 'label_en': f'{prod_en} auction · {pen}',
            'date': a['date'], 'time': a['time'], 'tz': 'Europe/Berlin', 'source_url': source_url, 'checked': checked,
            'platform': plat[1], 'product': product, 'product_code': a.get('product_code'), 'volume': a.get('volume'),
            'auction_name': name}


def select(files, today, keep_days=31):
    """files: [(url, version, auctions)]. For each scheme and year, the auctions of the newest file covering it."""
    best = {}
    for url, version, auctions in files:
        for a in auctions:
            key = ('ets2' if 'ETS2' in a['name'] else 'ets1', a['date'][:4])
            cur = best.get(key)
            if cur is None or (version or dt.date.min, url) > (cur[1] or dt.date.min, cur[0]):
                best[key] = (url, version)
    start = (today - dt.timedelta(days=keep_days)).isoformat()
    out = []
    for url, version, auctions in files:
        for a in auctions:
            key = ('ets2' if 'ETS2' in a['name'] else 'ets1', a['date'][:4])
            if best[key][0] == url and a['date'] >= start:
                out.append(entry(a, url, today.isoformat()))
    return sorted(out, key=lambda e: (e['date'], e['platform']))


def find_links(html):
    out = []
    for u in re.findall(r'href="([^"]*Auction_Calendar[^"]*\.xlsx)"', html, re.I):
        u = u if u.startswith('http') else BASE + u
        if u not in out:
            out.append(u)
    return out


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=90).read()


def main():
    today = dt.date.today()
    links = find_links(get(PAGE).decode('utf-8', 'replace'))
    print(len(links), 'calendar file(s)')
    files = []
    for u in links:
        try:
            v, a = parse_calendar(get(u))
        except Exception as e:  # noqa: BLE001 — one unreadable file leaves the others
            print('  skipped', u, type(e).__name__, e)
            continue
        print(f'  {u.rsplit("/", 1)[-1]}: version {v}, {len(a)} auctions')
        files.append((u, v, a))
    got = select(files, today)
    if len(got) < 20:
        sys.exit(f'only {len(got)} auctions found: previous calendar kept')
    data = acal.load()
    acal.replace_types(data, ['ets1', 'ets2'], got, {'name': 'EEX — Emissions primary auction calendars', 'url': PAGE})
    acal.save(data)
    for t in ('ets1', 'ets2'):
        n = [e for e in got if e['type'] == t]
        print(t, len(n), 'auctions,', n[0]['date'] if n else '–', 'to', n[-1]['date'] if n else '–')


if __name__ == '__main__':
    main()
