"""
data/auction_calendar.json: the dates of the auctions the site shows, shared by every auction type.

Each job owns its own types and rewrites only them (the others' entries are kept as they are):
  · go_fr        French State guarantee-of-origin auctions (scripts/fetch_go_auctions.py, EEX page « Calendar <year> »)
  · ets1, ets2   EU ETS1 and ETS2 primary auctions (scripts/fetch_ets_auction_calendar.py, EEX Auction_Calendar xlsx)
  · cre_tenders  the CRE tenders « en cours », a list without deadlines (scripts/fetch_cre_open_tenders.py), kept apart
                 under "cre_tenders" since it has no dates

Entry: {type, label_fr, label_en, date (YYYY-MM-DD, local day), time ("HH:MM" or "HH:MM-HH:MM"), tz, source_url,
        checked (YYYY-MM-DD, the day the job read the source)} plus the fields of its type.
Entries are kept sorted by type then date, so that two jobs writing the file at different hours touch separate blocks.
"""
import json
import os
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'auction_calendar.json')
ABOUT = ('Auction dates shown by the site: French State GO auctions (EEX), EU ETS1 and ETS2 primary auctions (EEX), '
         'and the CRE tenders open now (list, no deadlines). Each date is read from its official source by a job '
         '(workers/scheduler/schedule.json); « checked » is the day it was read.')


def load(path=OUT):
    try:
        with open(path, encoding='utf-8') as f:
            j = json.load(f)
        if isinstance(j, dict):
            j.setdefault('auctions', [])
            j.setdefault('sources', {})
            return j
    except (OSError, ValueError):
        pass
    return {'updated': None, 'about': ABOUT, 'sources': {}, 'auctions': []}


def save(data, path=OUT):
    data['updated'] = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    data['about'] = ABOUT
    data['auctions'].sort(key=lambda e: (e.get('type', ''), e.get('date', ''), e.get('time', ''), e.get('platform', '')))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    # one entry per line: small, and a diff shows each date that changed
    head = {k: v for k, v in data.items() if k != 'auctions'}
    lines = [json.dumps(e, ensure_ascii=False, separators=(',', ':')) for e in data['auctions']]
    with open(path, 'w', encoding='utf-8') as f:
        f.write(json.dumps(head, ensure_ascii=False, separators=(',', ':'))[:-1] + ',\n"auctions":[\n' + ',\n'.join(lines) + '\n]}\n')


def replace_types(data, types, entries, source=None):
    """Drop the entries of `types`, add `entries`; record where they come from under sources[type]."""
    types = set(types)
    data['auctions'] = [e for e in data.get('auctions', []) if e.get('type') not in types] + list(entries)
    if source:
        for t in types:
            data.setdefault('sources', {})[t] = source
    return data
