#!/usr/bin/env python3
"""
The CRE tenders open now (« En cours ») -> data/auction_calendar.json › cre_tenders.

The page https://www.cre.fr/documents/appels-doffres.html lists the CRE's tenders (appels d'offres, guichets,
dialogues concurrentiels), each with its labels (kind, status « En cours » or « Fermé », energy, territory,
technologies), its document date, its last update and its link. The page is sorted by relevance, which puts the open
ones first; its « Statut » filter gives how many are open. robots.txt forbids the search parameters (?tx_solr…), so
only the plain page is read: when it shows fewer open tenders than the filter counts, the job says so (« partial »).

A list without deadlines: the dates to submit are in each tender's own documents. Runs every Wednesday
(workers/scheduler/schedule.json, .github/workflows/check_cre_tenders.yml).
"""
import html as H
import re
import sys
import urllib.request
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auction_calendar as acal  # noqa: E402

BASE = 'https://www.cre.fr'
URL = BASE + '/documents/appels-doffres.html'
UA = 'Mozilla/5.0 (PowerKlock data fetch)'


def _txt(s):
    return re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()


def parse(page):
    """(open tenders, count of open tenders according to the page's filter)."""
    m = re.search(r'value="status:En cours".*?<span class="info">\s*(\d+)\s*</span>', page, re.S)
    expected = int(m.group(1)) if m else None
    out = []
    for li in re.finditer(r'<li[^>]*data-document-url="([^"]+)"(.*?)</li>', page, re.S):
        body = li.group(2)
        labels = [_txt(x) for x in re.findall(r'<span class="label[^"]*">(.*?)</span>', body, re.S)]
        if 'En cours' not in labels:
            continue
        t = re.search(r'<h3[^>]*>\s*<a[^>]*>(.*?)</a>', body, re.S)
        times = re.findall(r'<time datetime="([^"]+)"', body)
        link = li.group(1)
        others = [x for x in labels if x != 'En cours']
        out.append({'title': _txt(t.group(1)) if t else '', 'status': 'En cours',
                    'kind': others[0] if others else None,
                    'energy': [x for x in others if x in ('Électricité', 'Gaz')],
                    'territory': next((x for x in others if x in ('Métropole', 'ZNI')), None),
                    'sectors': [x for x in others[1:] if x not in ('Électricité', 'Gaz', 'Métropole', 'ZNI')],
                    'document_date': times[0][:10] if times else None,
                    'updated': times[1][:10] if len(times) > 1 else (times[0][:10] if times else None),
                    'url': link if link.startswith('http') else BASE + link})
    out.sort(key=lambda x: x['updated'] or '', reverse=True)
    return out, expected


def main():
    page = urllib.request.urlopen(urllib.request.Request(URL, headers={'User-Agent': UA}), timeout=60).read().decode('utf-8', 'replace')
    items, expected = parse(page)
    if not items:
        sys.exit('no open tender found on the page: previous list kept')
    data = acal.load()
    data['cre_tenders'] = {'source_url': URL, 'checked': date.today().isoformat(), 'count_on_page': len(items),
                           'count_filter': expected, 'partial': bool(expected and len(items) < expected), 'items': items}
    acal.save(data)
    print(len(items), 'open tender(s)', f'(the page counts {expected})' if expected is not None else '')


if __name__ == '__main__':
    main()
