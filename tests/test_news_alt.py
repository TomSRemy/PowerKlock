"""The alternative press search and its comparison with Google News (the owner, 12 Dec. 2026), without network:

- the press searches read the Google way (phrases, OR, groups, site:) and are written GDELT's way;
- a GDELT answer (JSON) and an outlet's feed (RSS) become articles of the same shape as Google News ones (subjects,
  trust level, noai), the outlet named as Google News names it; GDELT's plain-text refusals are understood; a feed whose
  robots.txt refuses AI crawlers gives titles and links only, marked noai;
- the switch (config/news_sources.json › press_search): « google » shows Google News, « alt » the alternative while
  Google News keeps feeding the comparison only, « both » both; the default is « google »;
- the comparison: share of Google News stories found, of the alternative's stories not in Google News, by topic,
  language and trust level, delays, the biggest misses each way.
"""
import json
import os
import sys
import tempfile
import types
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
os.chdir(ROOT)
try:
    import requests  # noqa: F401
except ImportError:      # the CI's Python has no requests: nothing below reaches the network
    sys.modules['requests'] = types.SimpleNamespace(RequestException=OSError, get=None, post=None)
import fetch_news as fn  # noqa: E402
import fetch_news_alt as alt  # noqa: E402
import news_compare as nc  # noqa: E402

errors = []


def check(ok, msg):
    if not ok:
        errors.append(msg)


NOW = datetime(2026, 12, 12, 12, 0, tzinfo=timezone.utc)
iso = lambda d: d.isoformat(timespec='seconds')  # noqa: E731

# ── the searches ─────────────────────────────────────────────────────────────────────────────────────────────────────
q = alt.parse_query('"prix négatifs" modulation OR écrêtement éolien OR solaire')
check([[t[1] for t in c] for c in q] == [['prix negatifs'], ['modulation', 'ecretement'], ['eolien', 'solaire']],
      'OR binds the two terms around it, words side by side must all be there: %r' % q)
check(alt.gdelt_query(q, 'fr') == '"prix négatifs" (modulation OR écrêtement) (éolien OR solaire) sourcelang:french',
      'GDELT: OR groups in parentheses, the language as sourcelang: ' + alt.gdelt_query(q, 'fr'))
check(alt.query_match(q, 'Prix negatifs : l’écrêtement des parcs solaires', ''), 'accents and plurals do not matter')
check(not alt.query_match(q, 'Prix négatifs : la modulation des barrages', ''), 'a clause with none of its words: no match')
s = alt.parse_query('site:ec.europa.eu/commission/presscorner energy OR electricity OR gas')
check(alt.gdelt_query(s, 'en') == 'domain:ec.europa.eu (energy OR electricity OR gas) sourcelang:english', 'site: becomes domain: in GDELT')
check(alt.query_match(s, 'Commission approves gas storage rules', '', 'https://ec.europa.eu/commission/presscorner/detail/en/ip_26_1'),
      'site:x/path matches the outlet and path')
check(not alt.query_match(s, 'Commission approves gas storage rules', '', 'https://ec.europa.eu/info/news/x'), 'another path of the outlet does not')
check(alt.gdelt_query(alt.parse_query('Norway gas outage OR maintenance EU'), 'en') == 'Norway gas (outage OR maintenance) sourcelang:english',
      'words of fewer than 3 letters are left out for GDELT, which refuses them')
f = alt.parse_query('"échelonnement" (énergie OR électricité OR CRE)')
check(len(f) == 2 and len(f[1]) == 3, 'a group in parentheses is one OR clause (followed keywords)')
check(alt.query_match(alt.parse_query('TTF -oil'), 'TTF gas price falls') and not alt.query_match(alt.parse_query('TTF -oil'), 'TTF and oil fall'),
      'a word left out (-oil)')

# ── GDELT ────────────────────────────────────────────────────────────────────────────────────────────────────────────
GDELT_JSON = {"articles": [
    {"url": "https://www.lemonde.fr/economie/article/2026/12/11/prix-negatifs.html", "title": "Les prix négatifs de l'électricité s'envolent - Le Monde",
     "seendate": "20261211T081500Z", "domain": "lemonde.fr", "language": "French", "sourcecountry": "France"},
    {"url": "https://edition.cnn.com/2026/12/11/energy/ttf.html", "title": "European gas prices fall as Norway restarts | CNN",
     "seendate": "20261211T091500Z", "domain": "edition.cnn.com", "language": "English"},
    {"url": "ftp://bad", "title": "no", "seendate": "20261211T091500Z"},
    {"url": "https://x.com/a", "title": "undated", "seendate": ""}]}
items = alt.parse_gdelt(GDELT_JSON)
check(len(items) == 2, 'only http(s) articles with a date: %d' % len(items))
check(items[0]['title'] == "Les prix négatifs de l'électricité s'envolent", 'the outlet name at the end of the title is removed: ' + items[0]['title'])
check(items[1]['title'] == 'European gas prices fall as Norway restarts', 'and after a « | »: ' + items[1]['title'])
check(items[0]['date'] == datetime(2026, 12, 11, 8, 15, tzinfo=timezone.utc) and items[0]['snippet'] == '', 'date = the time GDELT saw it; no text')
check(alt.clean_title('Grid costs - a new record', 'reuters.com') == 'Grid costs - a new record', 'a dash inside a title stays')
check(alt._name('edition.cnn.com', {'cnn.com': 'CNN'}) == 'CNN', 'a sub-domain takes the outlet name of its domain')


class R:
    def __init__(self, text='', status=200):
        self.text, self.status_code, self.content, self.ok = text, status, text.encode(), status < 400

    def raise_for_status(self):
        if self.status_code >= 400:
            raise OSError(f'{self.status_code}')


calls = []


def fake_get(url, params=None, headers=None, timeout=None):
    calls.append((url, params))
    return R(json.dumps(GDELT_JSON))


got = alt.gdelt(alt.parse_query('"prix négatifs" électricité'), 'fr', fake_get)
check(len(got) == 2 and calls[-1][1]['query'].endswith('sourcelang:french') and calls[-1][1]['timespan'] == '7d' and calls[-1][1]['format'] == 'json',
      'GDELT is asked the last 7 days in JSON in the search language')
try:
    alt.gdelt(q, 'fr', lambda *a, **k: R('Please limit requests to one every 5 seconds'))
    check(False, 'a GDELT refusal (plain text) is a rate limit')
except alt.RateLimited:
    pass
try:
    alt.gdelt(q, 'fr', lambda *a, **k: R('The specified phrase is too short.'))
    check(False, 'a GDELT error in plain text is an error')
except ValueError:
    pass
check(alt.gdelt(q, 'fr', lambda *a, **k: R('')) == [], 'an empty answer is no article')
p = alt.gdelt(alt.parse_query('site:cnn.com/2026/12/11/energy gas'), 'en', fake_get)
check([i['site'] for i in p] == ['edition.cnn.com'], 'site:x/path: the path is checked on GDELT\'s answers')

# ── feeds ────────────────────────────────────────────────────────────────────────────────────────────────────────────
RSS = """<?xml version="1.0"?><rss version="2.0"><channel><title>X</title>
<item><title>Le prix du gaz TTF recule en Europe</title><link>https://www.example-news.fr/gaz-ttf</link>
<pubDate>Fri, 11 Dec 2026 10:00:00 GMT</pubDate><description>Le TTF perd 5 %.</description></item>
<item><title>Football : le PSG gagne</title><link>https://www.example-news.fr/foot</link><pubDate>Fri, 11 Dec 2026 11:00:00 GMT</pubDate></item>
<item><title>Prix spot de l'électricité en Allemagne : le vent fait chuter les prix</title><link>https://www.example-news.fr/spot</link>
<pubDate>Fri, 11 Dec 2026 12:00:00 GMT</pubDate></item>
<item><title>Vieux prix du gaz TTF</title><link>https://www.example-news.fr/old</link><pubDate>Fri, 20 Nov 2026 12:00:00 GMT</pubDate></item>
</channel></rss>"""
ROBOTS_AI = "User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n"


def feed_get(robots):
    def get(url, params=None, headers=None, timeout=None):
        return R(robots) if url.endswith('/robots.txt') else R(RSS)
    return get


import urllib.robotparser  # noqa: E402
for host in ('https://www.example-news.fr', 'https://www.example-ai.fr'):
    rp = urllib.robotparser.RobotFileParser()
    rp.parse([])
    fn._robots[host] = rp
it = alt.read_alt_feed({'name': 'Example News', 'url': 'https://www.example-news.fr/rss'}, feed_get('User-agent: *\nAllow: /\n'))
check(len(it) == 4 and it[0]['snippet'] == 'Le TTF perd 5 %.' and not it[0]['extra'].get('noai'), 'a feed: titles, links, descriptions')
it2 = alt.read_alt_feed({'name': 'Example AI', 'url': 'https://www.example-ai.fr/rss'}, feed_get(ROBOTS_AI))
check(all(i['extra'].get('noai') and i['snippet'] == '' for i in it2), 'robots.txt refuses AI crawlers: titles and links only, noai')
blocked = urllib.robotparser.RobotFileParser()
blocked.parse(['User-agent: *', 'Disallow: /'])
fn._robots['https://www.example-closed.fr'] = blocked
try:
    alt.read_alt_feed({'name': 'Closed', 'url': 'https://www.example-closed.fr/rss'}, feed_get(''))
    check(False, 'a feed robots.txt forbids is not read')
except PermissionError:
    pass
CFG = {'searches': [{'q': 'prix du gaz TTF', 'tags': ['markets', 'gas']}, {'q': 'prix spot électricité Allemagne vent', 'tags': ['markets', 'power']},
                    {'q': 'TTF gas prices Europe', 'lang': 'en', 'tags': ['markets', 'gas']}],
       'vetting': {'trusted': ['le monde'], 'state': [], 'blocked': ['^blocked news$']}}
qs = alt.searches(CFG, db=None)
for i in it:
    i['lang'] = 'fr'
by_q = alt.assign_feed_items(it, qs)
check([i['link'].rsplit('/', 1)[1] for i in by_q.get('prix du gaz TTF', [])] == ['gaz-ttf', 'old'] and
      [i['link'].rsplit('/', 1)[1] for i in by_q.get('prix spot électricité Allemagne vent', [])] == ['spot'],
      'each feed article goes to the search it answers; off-topic articles are left out')
check('TTF gas prices Europe' not in by_q, 'a French feed does not answer an English search (but for site: searches)')

# the whole run, on synthetic answers: same shape as Google News items, the window, first capture kept from a run to the next
tmp = Path(tempfile.mkdtemp())
(tmp / 'alt.json').write_text(json.dumps({'feeds': [{'name': 'Example News', 'url': 'https://www.example-news.fr/rss', 'lang': 'fr'}]}))
alt.OUT, alt.ALT_CONFIG, alt.GN_POOL = tmp / 'news_alt.json', tmp / 'alt.json', tmp / 'none.json'
fn_load = fn.load_config
fn.load_config = lambda: json.loads(json.dumps(CFG))


def run_get(url, params=None, headers=None, timeout=None):
    if 'gdeltproject' in url:
        if params['query'].startswith('TTF'):
            return R(json.dumps({"articles": [{"url": "https://www.lemonde.fr/x", "title": "European TTF gas prices fall - Le Monde", "seendate": "20261211T091500Z", "domain": "lemonde.fr"},
                                              {"url": "https://blocked.example/x", "title": "TTF gas prices", "seendate": "20261211T091500Z", "domain": "blocked.example"}]}))
        return R('')
    return feed_get('User-agent: *\nAllow: /\n')(url)


sleeps = []
os.environ['NEWS_ALT_BUDGET'] = '600'
alt_names = alt.outlet_names
alt.outlet_names = lambda prev=None: {'lemonde.fr': 'Le Monde', 'blocked.example': 'Blocked News'}
alt.main(now=NOW, get=run_get, sleep=sleeps.append)
out = json.loads(alt.OUT.read_text())
by = {i['link'].rsplit('/', 1)[1]: i for i in out['items']}
check(set(by) == {'gaz-ttf', 'spot', 'x'}, 'the window (7 days) and the blocked outlets: %s' % sorted(by))
check(by['x']['source'] == 'Le Monde' and by['x']['trust'] == 'press' and by['x']['via'] == 'gdelt' and by['x']['query'] == 'TTF gas prices Europe'
      and by['x']['lang'] == 'en' and by['x']['title'] == 'European TTF gas prices fall', 'a GDELT article: outlet named as on Google News, trust level, search')
check(by['gaz-ttf']['trust'] == 'unverified' and by['gaz-ttf'].get('noai') and by['gaz-ttf']['via'] == 'feed' and 'gas' in by['gaz-ttf']['topics'],
      'an unknown outlet is unverified and noai, as on Google News; subjects from its words')
check(all(k in by['spot'] for k in ('source', 'cls', 'title', 'link', 'snippet', 'date', 'tags', 'countries', 'countries_strict', 'topics', 'first_seen')),
      'the same fields as data/news.json items')
check(sleeps and all(s >= 5 for s in sleeps), 'GDELT is asked at most once every 5 seconds: %s' % sleeps[:3])
check(out['gdelt']['answered'] == out['gdelt']['batches'] == 3 and set(out['gdelt']['last']) == {s['q'] for s in qs},
      'every batch answered, the time of each search kept: %s' % out['gdelt'])
check(any('gdeltproject.org' in c for c in out['credits']), 'GDELT is credited (its terms)')
first = by['spot']['first_seen']
alt.main(now=NOW + timedelta(hours=1), get=run_get, sleep=sleeps.append)
out2 = json.loads(alt.OUT.read_text())
check({i['link']: i['first_seen'] for i in out2['items']}['https://www.example-news.fr/spot'] == first, 'the first capture time is kept from one run to the next')
os.environ['NEWS_ALT_BUDGET'] = '0'
before = len(calls)
alt.main(now=NOW + timedelta(hours=2), get=run_get, sleep=sleeps.append)
check(len(json.loads(alt.OUT.read_text())['items']) == 3, 'out of time: the searches not asked keep their earlier answers')

# ── GDELT in batches: far fewer requests, answers given back to the searches ─────────────────────────────────────────
MANY = {'searches': [
    {'q': '"prix négatifs" électricité', 'tags': ['markets']}, {'q': 'TURPE', 'tags': ['regulation']},
    {'q': 'ARENH nucléaire prix', 'tags': ['markets']}, {'q': '"mécanisme de capacité"', 'tags': ['regulation']},
    {'q': 'stockage batteries électricité France', 'tags': ['power']},
    {'q': 'TTF gas prices Europe', 'lang': 'en', 'tags': ['gas']}, {'q': 'Hormuz tanker oil', 'lang': 'en', 'tags': ['geopolitics']},
    {'q': 'site:ember-energy.org', 'lang': 'en', 'tags': ['power']}, {'q': 'site:pv-magazine.fr', 'tags': ['power']},
    {'q': 'site:reuters.com Europe power OR gas', 'lang': 'en', 'tags': ['markets']},
    {'q': 'site:oilprice.com Hormuz OR LNG', 'lang': 'en', 'tags': ['markets']}] +
    [{'q': f'"Société{i} Énergie"', 'tags': ['regulation']} for i in range(30)]}
mq = alt.searches(MANY, db=None)
plan = alt.plan_batches(mq)
asked_qs = [q for b in plan for q in b['qs']]
check(sorted(asked_qs) == sorted(s['q'] for s in mq), 'every search is in exactly one batch')
check(len(plan) <= 10, '41 searches in at most 10 GDELT requests: %d' % len(plan))
check(all(len(b['query']) <= alt.BATCH_CHARS and b['query'].count(' OR ') < alt.BATCH_TERMS * 2 for b in plan),
      'each batch within the length and the number of OR terms: %s' % [len(b['query']) for b in plan])
words_fr = [b for b in plan if 'TURPE' in b['query']][0]
check(words_fr['query'].endswith('sourcelang:french') and '(' in words_fr['query'] and 'ARENH' in words_fr['query'],
      'the searches of one language OR-joined by their most telling term, in their language: ' + words_fr['query'])
check(not any(' (' in b['query'].split(' sourcelang')[0][1:] and 'domain:' not in b['query'] and len(b['qs']) > 1 for b in plan),
      'no nested OR block (GDELT does not nest them)')
solo = [b for b in plan if b['qs'] == ['stockage batteries électricité France']]
check(solo and solo[0]['query'] == 'stockage batteries électricité France sourcelang:french',
      'a search of common words only is asked alone, all its words together: %s' % solo)
sites = [b for b in plan if 'domain:ember-energy.org' in b['query']][0]
check('domain:pv-magazine.fr' in sites['query'] and 'sourcelang' not in sites['query'], 'outlets alone: OR-joined, any language: ' + sites['query'])
sw = [b for b in plan if 'domain:reuters.com' in b['query']][0]
check(sw['query'] == '(domain:reuters.com OR domain:oilprice.com) (Europe OR power OR gas OR Hormuz OR LNG)',
      'outlets with words: their outlets, then their words OR-joined: ' + sw['query'])

by = alt.assign_gdelt([
    {'title': 'Les prix négatifs de l’électricité battent un record', 'link': 'https://a.fr/1', 'lang': 'fr'},
    {'title': 'Le TURPE 7 entre en vigueur', 'link': 'https://a.fr/2', 'lang': 'fr'},
    {'title': 'ARENH : le prix de sortie du dispositif', 'link': 'https://a.fr/3', 'lang': 'fr'},
    {'title': 'Football : le PSG gagne', 'link': 'https://a.fr/4', 'lang': 'fr'},
    {'title': 'Oil tanker hit near Hormuz', 'link': 'https://a.com/5', 'lang': 'fr'},
    {'title': 'European gas: storage at record', 'link': 'https://www.reuters.com/x', 'lang': None},
    {'title': 'Markets wrap', 'link': 'https://www.reuters.com/y', 'lang': None}], mq, words_fr['qs'] + sw['qs'])
check([i['link'][-1] for i in by.get('"prix négatifs" électricité', [])] == ['1'] and [i['link'][-1] for i in by.get('TURPE', [])] == ['2'],
      'each article to the search its title answers: %s' % {k: len(v) for k, v in by.items()})
check([i['link'][-1] for i in by.get('ARENH nucléaire prix', [])] == ['3'],
      'a GDELT answer with the anchor in its title and one clause missing goes to its batch search (GDELT read its text)')
check(not any(i['link'].endswith(('/4', '/5')) for v in by.values() for i in v), 'off-topic, or another language: no search')
check([i['link'][-1] for i in by.get('site:reuters.com Europe power OR gas', [])] == ['x'], 'an outlet search: the outlet and its words')
check(alt._timespan(None, NOW) == '7d' and alt._timespan(iso(NOW - timedelta(hours=2, minutes=10)), NOW) == '4h'
      and alt._timespan(iso(NOW - timedelta(days=9)), NOW) == '7d', 'the batch is asked since its last answer, an hour of margin, 7 days at most')


class FakeClock:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t

    def sleep(self, s):
        waits.append(s)
        self.t += s


alt.GKG_RESERVE = 0          # the DOC tests below use the whole budget (the files are tested on their own)
tmp2 = Path(tempfile.mkdtemp())
(tmp2 / 'alt.json').write_text(json.dumps({'feeds': []}))
alt.OUT, alt.ALT_CONFIG, alt.GN_POOL = tmp2 / 'news_alt.json', tmp2 / 'alt.json', tmp2 / 'none.json'
fn.load_config = lambda: json.loads(json.dumps(MANY))
alt.outlet_names = lambda prev=None: {}
script = []


class R429(R):
    def __init__(self, retry=None):
        super().__init__('Please limit requests to one every 5 seconds or contact …', 429)
        self.headers = {'Retry-After': str(retry)} if retry else {}


def doc_get(url, params=None, headers=None, timeout=None):
    if 'api.gdeltproject.org' not in url:
        return R('', 404)
    nxt = script.pop(0) if script else 'ok'
    if nxt == 'reset':
        raise ConnectionResetError(104, 'Connection reset by peer')
    if nxt == 'ok':
        doc_calls.append(params)
        return R(json.dumps({"articles": [{"url": "https://www.lemonde.fr/turpe-%d" % len(doc_calls), "title": "Le TURPE 7 entre en vigueur %d" % len(doc_calls),
                                           "seendate": "20261212T081500Z", "domain": "lemonde.fr"}]}))
    return R429(nxt if isinstance(nxt, int) else None)


waits, doc_calls = [], []
script[:] = ['429', '429', 60, '429', 'reset', '429']        # six refusals in a row (one with Retry-After: 60, one connection reset)
os.environ['NEWS_ALT_BUDGET'] = '100000'
ck = FakeClock()
alt.main(now=NOW, get=doc_get, sleep=ck.sleep, clock=ck)
o = json.loads(alt.OUT.read_text())['gdelt']
check(o['answered'] == len(plan) and o['rate_limited'] == 6 and o['errors'] == 0, 'refusals and resets do not stop the collector: every batch answered after six (%s)' % {k: o[k] for k in ('answered', 'batches', 'rate_limited')})
check(waits[:7] == [10.0, 20.0, 60.0, 80.0, 120.0, 120.0, 5.5],
      'after a refusal: 10 s, twice as long each time (Retry-After when longer), 2 minutes at most, then 5.5 s again: %s' % waits[:7])
check(all(w >= 5 for w in waits), 'never two requests within 5 seconds: %s' % min(waits))
check(all(p['maxrecords'] == 250 and p['sort'] == 'DateDesc' and p['timespan'] == '7d' for p in doc_calls), 'maxrecords=250, newest first, 7 days the first time')
check(len(doc_calls) == len(plan), 'one request a batch: %d for %d searches' % (len(doc_calls), len(mq)))

# rotation: a short budget asks the batches answered longest ago; the others keep their earlier answers
waits[:] = []
doc_calls[:] = []
os.environ['NEWS_ALT_BUDGET'] = '12'
ck = FakeClock()
script[:] = []
before = {i['link'] for i in json.loads(alt.OUT.read_text())['items']}
alt.main(now=NOW + timedelta(hours=1), get=doc_get, sleep=ck.sleep, clock=ck)
o2 = json.loads(alt.OUT.read_text())
check(o2['gdelt']['answered'] == 3, 'within the budget: 3 batches at 5.5 s (%s)' % o2['gdelt']['answered'])
check(before <= {i['link'] for i in o2['items']}, 'the batches not asked keep their earlier answers')
check(doc_calls and all(p['timespan'] == '2h' for p in doc_calls), 'asked since their last answer: %s' % [p['timespan'] for p in doc_calls])
fresh = {q for q, t in o2['gdelt']['last'].items() if t == iso(NOW + timedelta(hours=1))}
doc_calls[:] = []
ck = FakeClock()
alt.main(now=NOW + timedelta(hours=2), get=doc_get, sleep=ck.sleep, clock=ck)
o3 = json.loads(alt.OUT.read_text())['gdelt']
check(not fresh & {q for q, t in o3['last'].items() if t == iso(NOW + timedelta(hours=2))},
      'the next run asks the other batches first (oldest first)')
# out of budget while refused: it stops, with nothing lost
script[:] = ['429'] * 50
ck = FakeClock()
os.environ['NEWS_ALT_BUDGET'] = '200'
n_before = len(json.loads(alt.OUT.read_text())['items'])
alt.main(now=NOW + timedelta(hours=3), get=doc_get, sleep=ck.sleep, clock=ck)
o4 = json.loads(alt.OUT.read_text())
check(o4['gdelt']['answered'] == 0 and ck.t <= 200 and len(o4['items']) == n_before, 'refused all run: stops within its budget, earlier answers kept (%s s)' % ck.t)

# a query GDELT finds too long is asked in two halves
long_calls = []


def long_get(url, params=None, headers=None, timeout=None):
    if 'api.gdeltproject.org' not in url:
        return R('', 404)
    long_calls.append(params['query'])
    if params['query'].count(' OR ') > 8:
        return R('Your query was too long or too complex.')
    return R('')


script[:] = []
os.environ['NEWS_ALT_BUDGET'] = '100000'
ck = FakeClock()
alt.main(now=NOW + timedelta(hours=4), get=long_get, sleep=ck.sleep, clock=ck)
o5 = json.loads(alt.OUT.read_text())['gdelt']
check(o5['answered'] == o5['batches'] > len(plan) and o5['errors'] == 0,
      'a batch too long for GDELT is split and asked again: %s' % {k: o5[k] for k in ('answered', 'batches', 'errors')})
check(all(t == iso(NOW + timedelta(hours=4)) for t in o5['last'].values()), 'every search answered after the splits')

# ── GDELT's 15-minute files (GKG): titles from the Extras field ───────────────────────────────────────────────────
def gkg_line(date, url, title, coll='1', tr=''):
    f = [''] * 27
    f[0], f[1], f[2], f[3], f[4], f[25] = date + '-1', date, coll, urlparse_host(url), url, tr
    f[26] = '<PAGE_LINKS></PAGE_LINKS><PAGE_TITLE>%s</PAGE_TITLE>' % title
    return '\t'.join(f)


def urlparse_host(u):
    return u.split('/')[2]


GKG = '\n'.join([
    gkg_line('20261212081500', 'https://www.lemonde.fr/a', 'Le TURPE 7 entre en vigueur - Le Monde', tr='srclc:fra;eng:GT-FRA 1.0'),
    gkg_line('20261212081500', 'https://www.reuters.com/b', 'Europe gas &amp; power: storage at record | Reuters'),
    gkg_line('20261212081500', 'https://www.reuters.com/c', 'Hormuz tanker oil', coll='2'),
    gkg_line('20261212081500', 'https://x.com/d', ''), 'short\tline'])
g = alt.parse_gkg(GKG.encode())
check([i['link'][-1] for i in g] == ['a', 'b'], 'web pages with a title only: %s' % [i['link'] for i in g])
check(g[0]['lang'] == 'fr' and g[1]['lang'] == 'en' and g[1]['title'] == 'Europe gas & power: storage at record'
      and g[0]['title'] == 'Le TURPE 7 entre en vigueur' and g[0]['date'] == datetime(2026, 12, 12, 8, 15, tzinfo=timezone.utc),
      'title unescaped, outlet removed, language from the translation field, the time of the file: %s' % g)
check(alt.gkg_latest('1 x http://data.gdeltproject.org/gdeltv2/20261212170000.export.CSV.zip\n2 y http://data.gdeltproject.org/gdeltv2/20261212170000.gkg.csv.zip') == '20261212170000',
      'the latest file from lastupdate.txt')
check(alt.gkg_slots('20261212170000', '20261212163000') == ['20261212164500', '20261212170000'], 'only the files not read yet')
check(len(alt.gkg_slots('20261212170000', None)) == alt.GKG_MAX_FILES and alt.gkg_slots('20261212170000', None)[-1] == '20261212170000',
      'at most GKG_MAX_FILES files, oldest first')
import io  # noqa: E402
import zipfile  # noqa: E402
zb = io.BytesIO()
with zipfile.ZipFile(zb, 'w') as zf:
    zf.writestr('20261212170000.gkg.csv', GKG)
gkg_urls = []


def gkg_get(url, params=None, headers=None, timeout=None):
    gkg_urls.append(url)
    if url.endswith('lastupdate.txt'):
        return R('2487744 abc http://data.gdeltproject.org/gdeltv2/20261212170000.gkg.csv.zip')
    if url.endswith('lastupdate-translation.txt'):
        return R('6458907 abc http://data.gdeltproject.org/gdeltv2/20261212164500.translation.gkg.csv.zip')
    if 'translation.gkg' in url:
        return R('', 404)
    if url.endswith('.gkg.csv.zip'):
        r = R('')
        r.content = zb.getvalue()
        return r
    if 'api.gdeltproject.org' in url:
        return R('')
    return R('', 404)


items, last, n = alt.read_gkg('en', '20261212163000', gkg_get)
check(n == 2 and last == '20261212170000' and len(items) == 4 and all(u.startswith('https://') for u in gkg_urls),
      'the files since the last one read, over https: %s' % gkg_urls)
_, lt, nt = alt.read_gkg('tr', None, gkg_get, max_files=2)
check(nt == 0 and lt is None, 'a file not published (404) is passed')
fn.load_config = lambda: json.loads(json.dumps(MANY))
alt.OUT.write_text('{}')
ck = FakeClock()
alt.main(now=NOW, get=gkg_get, sleep=ck.sleep, clock=ck)
o6 = json.loads(alt.OUT.read_text())
gk = [i for i in o6['items'] if i.get('gdelt') == 'gkg']
check({i['query'] for i in gk} == {'TURPE', 'site:reuters.com Europe power OR gas'} and all(i['via'] == 'gdelt' for i in gk),
      'GKG articles go to the searches their titles answer: %s' % [(i['title'], i['query']) for i in gk])
check(o6['gdelt']['gkg_last']['en'] == '20261212170000' and o6['gdelt']['gkg_files'] == alt.GKG_MAX_FILES,
      'the last file read is kept for the next run: %s' % o6['gdelt']['gkg_last'])
check(any('GKG' in c for c in o6['credits']), 'the GDELT files are credited')
alt.outlet_names = alt_names
fn.load_config = lambda: json.loads(json.dumps(CFG))
alt.OUT = tmp / 'news_alt.json'

# ── the switch ───────────────────────────────────────────────────────────────────────────────────────────────────────
check(fn.press_mode({}) == 'google' and fn.press_mode({'press_search': 'ALT'}) == 'alt' and fn.press_mode({'press_search': 'x'}) == 'google',
      'press_search: google by default, a wrong value is google')
check(fn.press_mode(json.loads(Path('config/news_sources.json').read_text())) == 'google', 'the site is on Google News today (the owner, 12 Dec. 2026)')
fn.load_config = fn_load
GN_ANSWER = {
    'prix du gaz TTF': [{'title': 'Le prix du gaz TTF au plus bas', 'link': 'https://news.google.com/rss/articles/A', 'date': NOW - timedelta(hours=3),
                         'snippet': '', 'domain': 'Les Echos', 'site': 'lesechos.fr'}],
}
sleep0 = fn.time.sleep
fn.time.sleep = lambda s: None


def site_with(mode):
    cfg = dict(CFG, press_search=mode)
    o, st = [], []
    pool = tmp / f'gn_{mode}.json'
    fn.press_search(o, cfg, NOW, st, db='', gn=lambda q, lang: GN_ANSWER.get(q, []), alt_path=alt.OUT, pool_path=pool)
    return o, st, json.loads(pool.read_text())['items']


g_site, g_st, g_pool = site_with('google')
a_site, a_st, a_pool = site_with('alt')
b_site, _, _ = site_with('both')
check([r['source'] for r in g_site] == ['Les Echos'] and g_site[0]['query'] == 'prix du gaz TTF', 'google: the site shows Google News')
check({r['link'] for r in a_site} == {i['link'] for i in out2['items']} and not any('news.google' in r['link'] for r in a_site),
      'alt: the site shows the alternative, not Google News')
check(g_pool == a_pool and len(a_pool) == 1 and a_pool[0]['source'] == 'Les Echos' and 'link' not in a_pool[0],
      'alt: Google News still runs, for the comparison only (data/news_gn.json, no Google link)')
check(len(b_site) == len(a_site) + 1, 'both: Google News and the alternative')
check(all(s['ok'] for s in a_st), 'alt: a search is fine when the alternative answers it')


def gn_fail(q, lang):
    raise OSError('429')


o, st = [], []
fn.press_search(o, dict(CFG, press_search='alt'), NOW, st, db='', gn=gn_fail, alt_path=alt.OUT, pool_path=tmp / 'gn_fail.json')
check(o and all(s['ok'] for s in st), 'alt: Google News failing does not touch the site')
o, st = [], []
fn.press_search(o, dict(CFG, press_search='google'), NOW, st, db='', gn=gn_fail, alt_path=alt.OUT, pool_path=tmp / 'gn_fail2.json')
check(not o and not any(s['ok'] for s in st), 'google: a failing Google News search is reported as before')
fn.time.sleep = sleep0

# ── the comparison ───────────────────────────────────────────────────────────────────────────────────────────────────


def art(title, source, site, hours, lang='fr', topics=('markets',), trust='press', first=1.0, via=None, link=None):
    r = {'title': title, 'source': source, 'site': site, 'date': iso(NOW - timedelta(hours=hours)), 'lang': lang, 'topics': list(topics),
         'trust': trust, 'first_seen': iso(NOW - timedelta(hours=hours - first)), 'query': 'q'}
    if via:
        r['via'] = via
    if link:
        r['link'] = link
    return r


GN = [art('Flamanville 3 atteint 100 % de sa puissance', 'Le Monde', 'lemonde.fr', 20, topics=['power']),
      art('EPR de Flamanville : le réacteur atteint 100 % de puissance', 'Les Echos', 'lesechos.fr', 18, topics=['power']),
      art('Zelestra secures $754m for Texas solar projects', 'reNEWS', 'renews.biz', 30, lang='en', topics=['deal']),
      art('Le TURPE 7 entre en vigueur en février', 'Contexte', 'contexte.com', 40, topics=['regulation'], first=3.0),
      art('Hormuz tanker struck by a sea mine catches fire', 'Anadolu', 'aa.com.tr', 10, lang='en', topics=['geopolitics'], trust='state')]
ALT = [art('Flamanville 3 atteint 100 % de sa puissance', 'Le Monde', 'lemonde.fr', 20, topics=['power'], first=0.5, via='gdelt', link='https://lemonde.fr/a'),
       art('Zelestra closes USD-754m financing for 489 MW of Texas solar', 'Renewables Now', 'renewablesnow.com', 31, lang='en', topics=['deal'], via='gdelt', link='https://r/a'),
       art('Nala Renewables commissions 99.2 MW battery in Finland', 'Energy-Storage.news', 'energy-storage.news', 12, lang='en', topics=['build'], via='feed', link='https://e/b'),
       art('Old story', 'X', 'x.com', 24 * 9, via='feed')]
SITE = [{'title': 'Hormuz: tanker hit by sea mine catches fire in the strait', 'source': 'gCaptain', 'cls': 'gcaptain', 'date': iso(NOW - timedelta(hours=9))}]
res = nc.compare(GN, ALT, SITE, now=NOW)
c = res['coverage']
check(c['gn_stories'] == 4 and c['alt_stories'] == 3, 'stories: two titles of one fact are one story (%d, %d)' % (c['gn_stories'], c['alt_stories']))
check(c['gn_found_pct'] == 50.0, 'Google News stories found by the alternative: 2 of 4 (%s)' % c['gn_found_pct'])
check(c['gn_found_with_site_pct'] == 75.0, "with the site's own feeds: the Hormuz story too (%s)" % c['gn_found_with_site_pct'])
check(c['alt_only_pct'] == 33.3, 'the alternative stories not in Google News: 1 of 3 (%s)' % c['alt_only_pct'])
check(c['gn_articles_same_pct'] == 20.0, 'the same article (outlet and title): 1 of 5')
check(res['by_lang']['fr']['gn_found_pct'] == 50.0 and res['by_lang']['en']['gn_found_pct'] == 50.0, 'by language: %s' % res['by_lang'])
check(res['by_topic']['regulation']['gn_found_pct'] == 0.0 and res['by_topic']['power']['gn_found_pct'] == 100.0
      and res['by_topic']['build']['alt_only_pct'] == 100.0, 'by topic: %s' % res['by_topic'])
check(res['by_trust']['press']['gn_found_pct'] == 75.0 and res['by_trust']['state']['gn_found_pct'] == 0.0, 'by trust level: %s' % res['by_trust'])
check([m['title'] for m in res['misses_gn']] == ['Le TURPE 7 entre en vigueur en février', 'Hormuz tanker struck by a sea mine catches fire'],
      'misses: press before state, then the newest: %s' % [m['title'] for m in res['misses_gn']])
check(res['misses_gn'][1]['site_feeds'] and not res['misses_gn'][0]['site_feeds'] and res['misses_gn'][1].get('noai'),
      "a miss the site's feeds tell is marked; a state outlet's title is noai")
check([m['title'] for m in res['misses_alt']] == ['Nala Renewables commissions 99.2 MW battery in Finland'], 'the alternative only')
check(res['delay']['alt_minus_gn_hours'] == -0.5 and res['delay']['pairs'] == 1, 'the alternative captured the same article 30 min earlier')
check(res['delay']['gn_hours'] is not None and res['delay']['gdelt_hours'] == 0.5, 'median delays: %s' % res['delay'])
check(nc.compare([], [], [], now=NOW)['coverage']['gn_found_pct'] is None, 'nothing to compare: no figure, no error')

# history: one line a day, kept from run to run
nc.GN, nc.ALT, nc.SITE, nc.OUT, nc.CONFIG = tmp / 'g.json', tmp / 'a.json', tmp / 's.json', tmp / 'c.json', tmp / 'cfg.json'
nc.GN.write_text(json.dumps({'items': GN}))
nc.ALT.write_text(json.dumps({'items': ALT}))
nc.SITE.write_text(json.dumps({'items': SITE}))
nc.CONFIG.write_text(json.dumps(CFG))
nc.OUT.write_text(json.dumps({'history': [{'date': '2026-12-10', 'gn_found_pct': 40.0}, {'date': '2026-12-12', 'gn_found_pct': 1.0}]}))
nc.main(now=NOW)
h = json.loads(nc.OUT.read_text())['history']
check([x['date'] for x in h] == ['2026-12-10', '2026-12-12'] and h[-1]['gn_found_pct'] == 50.0, "today's line replaced, earlier days kept: %s" % h)

if errors:
    print('\n'.join('✗ ' + e for e in errors))
    sys.exit(1)
print('✓ alternative press search: searches read as Google does, GDELT and feeds as Google News articles, the switch, '
      'the comparison (coverage, topics, languages, trust, delays, misses)')
