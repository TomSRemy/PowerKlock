"""
The calendar of the French State guarantee-of-origin auctions (EEX), read by scripts/fetch_go_auctions.py.

The EEX page https://www.eex.com/en/markets/energy-certificates/french-auctions-power carries a « Calendar <year> »
table: for each monthly auction, the auctioning month, the production month and four dates, each column with its time
(opening of the order book 10:00 AM, modification of cash trading limits 4:00 PM, closure of the order book 10:00 AM,
order matching « 12:00 AM »). When the page shows only next year's table, the current year's dates come from the
« Customer Information – Calendar <year> for French Auctions for Guarantees of Origin » PDF listed on the same page
(read with pypdf when it is installed).

« 12:00 AM » read literally is midnight, before the 10:00 closure of the same day; a matching time that falls before
the closure is therefore read 12 hours later (noon), the only reading consistent with the table.

The calendar entry's date is the closure of the order book (the last moment to bid), in Paris time; the opening,
the change of cash limits and the matching are kept with it. Standard library only (tests run without pandas).
"""
import io
import re
import datetime as dt
from html.parser import HTMLParser

BASE = 'https://www.eex.com'
URL = BASE + '/en/markets/energy-certificates/french-auctions-power'
MONTHS = {m.lower(): i for i, m in enumerate(
    ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], start=1)}
FR_MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
MONTH_RE = r'(January|February|March|April|May|June|July|August|September|October|November|December)'
DATE_RE = r'(\d{2})/(\d{2})/(\d{4})'


class _Tables(HTMLParser):
    """Every <table> of a page as a list of rows, each row a list of cell texts."""
    def __init__(self):
        super().__init__()
        self.tables, self._row, self._cell, self._open = [], None, None, 0

    def handle_starttag(self, tag, attrs):
        if tag == 'table':
            self._open += 1
            self.tables.append([])
        elif tag == 'tr' and self._open:
            self._row = []
        elif tag in ('td', 'th') and self._row is not None:
            self._cell = []
        elif tag == 'br' and self._cell is not None:
            self._cell.append(' ')

    def handle_endtag(self, tag):
        if tag in ('td', 'th') and self._cell is not None and self._row is not None:
            self._row.append(re.sub(r'\s+', ' ', ''.join(self._cell)).strip())
            self._cell = None
        elif tag == 'tr' and self._row is not None:
            if self.tables:
                self.tables[-1].append(self._row)
            self._row = None
        elif tag == 'table' and self._open:
            self._open -= 1

    def handle_data(self, data):
        if self._cell is not None:
            self._cell.append(data)


def _hhmm(h, m, ap):
    return f'{int(h) % 12 + (12 if ap.upper() == "PM" else 0):02d}:{int(m):02d}'


def column_times(text):
    """The four column times (opening, cash limits, closure, matching), in the order written."""
    t = [_hhmm(*m) for m in re.findall(r'(\d{1,2}):(\d{2})\s*(AM|PM)', text, re.I)][:4]
    if len(t) < 4:
        return [None] * 4
    if t[3] < t[2]:   # « 12:00 AM » after a 10:00 closure on the same day: noon
        t[3] = f'{int(t[3][:2]) + 12:02d}{t[3][2:]}'
    return t


def _month(s):
    m, y = s.split()
    return f'{y}-{MONTHS[m.lower()]:02d}'


def _row(auction, production, dates, times):
    return {'auction_month': _month(auction), 'production_month': _month(production) if production else None,
            'open': dates[0], 'limits': dates[1], 'close': dates[2], 'matching': dates[3],
            'open_time': times[0], 'limits_time': times[1], 'close_time': times[2], 'matching_time': times[3]}


def parse_html(html):
    """The rows of every « Calendar <year> » table of the page."""
    p = _Tables()
    p.feed(html)
    out = []
    for tb in p.tables:
        flat = ' '.join(' '.join(r) for r in tb)
        if not re.search(r'Calendar\s+\d{4}', flat) or 'Order' not in flat:
            continue
        head = ' '.join(' '.join(r) for r in tb if not any(re.fullmatch(DATE_RE, c) for c in r))
        times = column_times(head)
        for r in tb:
            ms = [c for c in r if re.fullmatch(MONTH_RE + r'\s+\d{4}', c)]
            ds = [m.groups() for m in (re.fullmatch(DATE_RE, c) for c in r) if m]
            if ms and len(ds) == 4:
                out.append(_row(ms[0], ms[1] if len(ms) > 1 else None, [f'{y}-{m}-{d}' for d, m, y in ds], times))
    return out


def parse_text(text):
    """The rows of the calendar PDF's text (its English part; the French part uses French month names)."""
    first = text.find('/20')
    times = column_times(text[:first] if first > 0 else text)
    rx = re.compile(MONTH_RE + r'\s+(\d{4})\s+(?:' + MONTH_RE + r'\s+(\d{4})\s+)?' + r'\s+'.join([DATE_RE] * 4))
    out, seen = [], set()
    for m in rx.finditer(text):
        g = m.groups()
        auction = f'{g[0]} {g[1]}'
        if auction in seen:
            continue
        seen.add(auction)
        ds = [f'{g[6 + 3 * k]}-{g[5 + 3 * k]}-{g[4 + 3 * k]}' for k in range(4)]
        out.append(_row(auction, f'{g[2]} {g[3]}' if g[2] else None, ds, times))
    return out


def find_pdfs(html):
    """{year: url} of the « Calendar <year> for French Auctions for Guarantees of Origin » PDFs listed on the page."""
    out = {}
    for tr in re.findall(r'<tr>(.*?)</tr>', html, re.S):
        t = re.sub(r'<[^>]+>', ' ', tr)
        y = re.search(r'Calendar\s+(\d{4})\s+for French Auctions', t)
        a = re.search(r'href="([^"]+\.pdf)"', tr)
        if y and a:
            u = a.group(1)
            out.setdefault(int(y.group(1)), u if u.startswith('http') else BASE + u)
    return out


def pdf_text(content):
    try:
        import pypdf
    except ImportError:
        print('   pypdf not installed: calendar PDF skipped')
        return ''
    return '\n'.join((pg.extract_text() or '') for pg in pypdf.PdfReader(io.BytesIO(content)).pages)


def entries(rows, source_url, checked):
    """One calendar entry per auction, dated at the closure of the order book."""
    out = []
    for r in rows:
        y, m = int(r['auction_month'][:4]), int(r['auction_month'][5:])
        pm = r.get('production_month')
        pfr = f' (production {FR_MONTHS[int(pm[5:]) - 1]} {pm[:4]})' if pm else ''
        pen = f' (production {dt.date(int(pm[:4]), int(pm[5:]), 1).strftime("%B %Y")})' if pm else ''
        e = {'type': 'go_fr',
             'label_fr': f'Enchère GO de l’État · {FR_MONTHS[m - 1]} {y}{pfr}',
             'label_en': f'French State GO auction · {dt.date(y, m, 1).strftime("%B %Y")}{pen}',
             'date': r['close'], 'time': r['close_time'], 'tz': 'Europe/Paris', 'source_url': source_url, 'checked': checked}
        e.update({k: r[k] for k in ('auction_month', 'production_month', 'open', 'open_time', 'limits', 'limits_time', 'matching', 'matching_time')})
        out.append(e)
    return out


def read(html, get, today):
    """Entries from the page's tables, plus the PDF of a current or later year the page no longer shows.
    get(url) -> bytes or None."""
    rows = parse_html(html)
    out = entries(rows, URL, today.isoformat())
    have = {int(r['auction_month'][:4]) for r in rows}
    for y, u in sorted(find_pdfs(html).items()):
        if y in have or y < today.year:
            continue
        try:
            content = get(u)
            got = [r for r in parse_text(pdf_text(content)) if int(r['auction_month'][:4]) == y] if content else []
        except Exception as e:  # noqa: BLE001 — a PDF that cannot be read leaves the page's own table
            print(f'   calendar PDF {y}: {type(e).__name__} {e}')
            got = []
        print(f'   calendar PDF {y}: {len(got)} auction(s)')
        out += entries(got, u, today.isoformat())
    return sorted(out, key=lambda e: e['date'])
