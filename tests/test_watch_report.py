"""The monthly report of the watch's sources (scripts/watch_report.py), on a tiny fixture written to a temporary root:
items counted per search, feed and page, a chosen group lead counting for every source of its group, the three
verdicts, the candidates (outlets sorted press, not followed, ≥ 3 on-topic items) and the window of 30 days.
"""
import contextlib
import io
import json
import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import watch_report  # noqa: E402

errors = []


def check(ok, msg):
    if not ok:
        errors.append(msg)


REQ = 'électri|electricit|énergie|energie|\\bgaz\\b|solaire'
CFG = {
    'feeds': [{'name': 'La Tribune', 'url': 'https://x/feed', 'require': REQ},
              {'name': 'Energy Live News', 'url': 'https://y/feed', 'require': 'power|energy|\\bgas\\b'},
              {'name': 'Quiet Feed', 'url': 'https://q/feed'}],
    'pages': [{'name': 'CRE', 'reader': 'cre', 'url': 'https://cre/'}],
    'searches': [{'q': 'prix électricité'}, {'q': 'site:noise.com oil'}, {'q': 'stockage batterie'}, {'q': 'jamais rien'}],
}


def item(link, title, date='2026-12-10T08:00:00+00:00', **kw):
    return dict({'link': link, 'title': title, 'date': date, 'source': 'X', 'cls': 'search'}, **kw)


ITEMS = [
    # « prix électricité »: 2 items, one chosen → à garder
    item('a1', 'Le prix de l’électricité recule', query='prix électricité', source='Les Echos'),
    item('a2', 'Électricité : la CRE publie', query='prix électricité', source='Le Monde'),
    # « site:noise.com oil »: 5 items (f1 below), 3 off-topic (60 %), none chosen → à retirer
    item('n1', 'Stocks rally on tech earnings', query='site:noise.com oil', source='Noise'),
    item('n2', 'Football: the final', query='site:noise.com oil', source='Noise'),
    item('n3', 'Gas prices jump in Europe', query='site:noise.com oil', source='Noise'),
    item('n4', 'Tennis: the open', query='site:noise.com oil', source='Noise'),
    # « stockage batterie »: on-topic, nothing chosen itself, but in a chosen group led by a feed article → à garder
    item('g1', 'Énergie : un parc de batteries géant', cls='feed', source='La Tribune',
         other_sources=[{'link': 'g2', 'title': 'Batteries : un parc géant pour l’énergie', 'source': 'Ouest-France',
                         'date': '2026-12-10T07:00:00+00:00'}]),
    item('g2', 'Batteries : un parc géant pour l’énergie', query='stockage batterie', source='Ouest-France'),
    item('s1', 'Le solaire et le stockage', query='stockage batterie', source='Ouest-France'),
    # Energy Live News: on-topic, nothing chosen → à surveiller
    item('e1', 'Energy prices in the UK', cls='feed', source='Energy Live News'),
    # CRE page: chosen through the brief → à garder
    item('c1', 'Délibération sur le gaz', cls='cre', source='CRE'),
    # outside the 30 days: not counted
    item('old', 'Électricité, il y a longtemps', date='2026-10-01T08:00:00+00:00', query='jamais rien'),
    # a press outlet not followed, 3 on-topic items → candidate; another with 2 → not
    item('p1', 'Électricité : hausse', query='prix électricité', source='Trade Energy Daily', site='ted.com'),
    item('p2', 'Énergie : le marché', query='prix électricité', source='Trade Energy Daily', site='ted.com'),
    item('p3', 'Le gaz recule', query='prix électricité', source='Trade Energy Daily', site='ted.com'),
    item('r1', 'Électricité : hausse', query='prix électricité', source='Small Paper'),
    item('r2', 'Électricité : baisse', query='prix électricité', source='Small Paper'),
    # a press outlet already followed through a site: search is no candidate
    item('f1', 'Électricité 1', query='site:noise.com oil', source='Noise', site='noise.com'),
]
# g2 also stands alone, as in an earlier version of data/news.json before it joined g1's group
NEWS = {'items': ITEMS, 'sources': [{'name': 'Quiet Feed', 'ok': False, 'error': '403'}]}
HISTORY = {'days': {'2026-12-10': {'links': ['a1', 'g1']}, '2026-09-01': {'links': ['old']}}}
BRIEF = {'asof': '2026-12-11', 'articles': [{'link': 'c1'}], 'links': []}
VETTING = {'outlets': {'Trade Energy Daily': {'level': 'press'}, 'Small Paper': {'level': 'press'},
                       'Noise': {'level': 'press'}, 'Ouest-France': {'level': 'unverified'}}}

with tempfile.TemporaryDirectory() as root:
    os.makedirs(os.path.join(root, 'config'))
    os.makedirs(os.path.join(root, 'data'))
    for path, obj in (('config/news_sources.json', CFG), ('data/news.json', NEWS), ('data/newsletter_history.json', HISTORY),
                      ('data/newsletter_brief.json', BRIEF), ('data/news_vetting.json', VETTING)):
        with open(os.path.join(root, path), 'w', encoding='utf-8') as f:
            json.dump(obj, f, ensure_ascii=False)
    os.environ.pop('SUPABASE_DB_URL', None)
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        watch_report.main(['--json', '--root', root, '--asof', '2026-12-12', '--no-git'])
    rep = json.loads(buf.getvalue())
    md = io.StringIO()
    with contextlib.redirect_stdout(md):
        watch_report.main(['--root', root, '--asof', '2026-12-12', '--no-git'])

by = {r['name']: r for r in rep['sources']}
check(by['prix électricité']['items'] == 7 and by['prix électricité']['chosen'] == 1, f"prix électricité: {by['prix électricité']}")
check(by['prix électricité']['verdict'] == 'à garder', 'a search with a chosen item is not « à garder »')
check(by['site:noise.com oil']['verdict'] == 'à retirer', f"off-topic search not « à retirer »: {by['site:noise.com oil']}")
check(by['site:noise.com oil']['off_share'] == 0.6, f"off-topic share: {by['site:noise.com oil']['off_share']}")
check(by['stockage batterie']['chosen'] == 1 and by['stockage batterie']['verdict'] == 'à garder',
      f"a chosen lead does not count for its group's other source: {by['stockage batterie']}")
check(by['La Tribune']['verdict'] == 'à garder', 'the chosen lead does not count for its own feed')
check(by['Energy Live News']['verdict'] == 'à surveiller', f"on-topic, nothing chosen: {by['Energy Live News']}")
check(by['CRE']['verdict'] == 'à garder', 'a link chosen by the brief is not counted')
check(by['jamais rien']['items'] == 0 and by['jamais rien']['verdict'] == 'à retirer', 'an item outside the 30 days was counted')
check(by['Quiet Feed']['verdict'] == 'à retirer' and by['Quiet Feed'].get('error'), 'a silent feed in error is not flagged')
check(rep['sources'][0]['verdict'] == 'à retirer' and rep['sources'][-1]['verdict'] == 'à garder', 'table not sorted by verdict')
check([c['name'] for c in rep['candidates']] == ['Trade Energy Daily'], f"candidates: {rep['candidates']}")
check('old' not in json.dumps(rep) and rep['n_chosen'] == 3, f"chosen links of the window: {rep['n_chosen']}")
out = md.getvalue()
check('| à retirer | site:noise.com oil | recherche | 5 | 0 | 60 % |' in out, 'markdown row missing:\n' + out)
check('Trade Energy Daily (ted.com)' in out, 'markdown candidates missing')

if errors:
    print('\n'.join('✗ ' + e for e in errors))
    sys.exit(1)
print(f"✓ watch report: {len(rep['sources'])} sources sorted in three verdicts, a chosen group lead counted for each of its "
      f"sources, candidates found")
