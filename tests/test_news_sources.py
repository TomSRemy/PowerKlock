"""The news watch reads the official tender publications the day they come out (scripts/fetch_news.py), without network:

- CRE listings: a document is dated by the day it went online (a délibération goes online one to three weeks after its
  vote), except an old document moved to the site again;
- CRE tenders: a tender page changed in the last days is opened and each dated line of those days becomes an item
  (cahier des charges, EU notice, questions and answers, results); nothing else is fetched;
- TED (EU Official Journal): only the State's energy tenders are kept;
- Journal officiel: texts on electricity tenders are kept, health texts that say « nucléaire » are not.
The owner expected the PPE3 « neutre » tender (1.5 GW, Nov. 2026) the day it was published.
"""
import os
import sys
import types
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
os.chdir(ROOT)      # the config is read from the repository root, as the job does
try:
    import requests  # noqa: F401
except ImportError:      # the CI's Python has no requests: the tests below never reach the network
    sys.modules['requests'] = types.SimpleNamespace(RequestException=OSError, get=None, post=None)
import fetch_news as f  # noqa: E402

errors = []


def check(ok, msg):
    if not ok:
        errors.append(msg)


def card(url, title, labels, times):
    lab = ''.join(f'<span class="label label-5">{x}</span>' for x in labels)
    tm = ' • '.join(f'{k} : <time datetime="{v}" class="card-time">x</time>' for k, v in times)
    return (f'<li data-document-score="1" data-document-url="{url}"><div class="card"><h3 class="card-title"><a href="{url}">{title}</a></h3>'
            f'<p class="card-labels">{lab}</p><p class="card-data small">{tm}</p></div></li>')


# CRE délibérations: the CRE's opinion on the « neutre » cahier des charges, voted 5 Nov., online 16 Nov. 2026
delib = card('/documents/deliberations/avis-neutre.html', 'Projet de cahier des charges de l’appel d’offres … éolienne situées en métropole continentale', [],
             [('Date du document', '2026-11-05T09:54:00+01:00'), ('Date de mise en ligne', '2026-11-16T09:49:00+01:00')])
old = card('/documents/rapports/ppe-corse.html', 'Analyse du projet de PPE de Corse', [],
           [('Date du document', '2024-04-04T10:39:00+02:00'), ('Date de mise en ligne', '2026-11-05T10:38:00+01:00')])
news = card('/actualites/ppe3-biomethane.html', 'La CRE publie ce jour le cahier des charges de la 1ère période de l’appel d’offres dit "PPE3 Biométhane injecté"', [],
            [('Date de mise en ligne', '2026-11-20T15:12:00+01:00')])
items = {i['link'].rsplit('/', 1)[-1]: i for i in f.read_cre((delib + old + news).encode())}
check(items['avis-neutre.html']['date'] == datetime(2026, 11, 16, 8, 49, tzinfo=timezone.utc), 'a CRE délibération is dated by the day it went online')
check(items['ppe-corse.html']['date'].year == 2024, 'a 2024 report put online again in 2026 keeps its 2024 date')
check(items['ppe3-biomethane.html']['date'].day == 20, 'a CRE news item without a document date is dated by its time online')
cons = f.read_cre_consultations(card('/documents/consultations/x.html', 'Consultation', ['Clôturé', 'Électricité'],
                                     [('Date du document', '2026-10-15T08:53:00+02:00'), ('Date de mise en ligne', '2026-10-22T08:52:00+02:00')]).encode())
check(cons and cons[0]['snippet'] == 'Clôturé' and cons[0]['date'].day == 22, 'CRE consultations: status label and day online')

# CRE tenders: the listing and two tender pages
NEUTRE = '/documents/appels-doffres/appel-d-offres-neutre.html'
listing = (card(NEUTRE, 'Appel d’offres portant sur la réalisation et l’exploitation d’Installations de production d’électricité à partir d’énergie solaire photovoltaïque, hydroélectrique ou éolienne situées en métropole continentale',
                ["Appel d'offres", 'En cours', 'Électricité', 'Neutre'], [('Date du document', '2021-07-30T12:00:00+02:00'), ('Mis à jour', '2026-11-25T10:00:00+01:00')])
           + card('/documents/appels-doffres/petit-pv.html', 'Appel d’offres PV bâtiment', ["Appel d'offres", 'En cours'],
                  [('Date du document', '2021-07-30T12:00:00+02:00'), ('Mis à jour', '2026-02-18T16:58:39+01:00')])
           + card('/documents/appels-doffres/eolien-en-mer-1-2026.html', 'Appel d’offres n°1/2026 portant sur onze projets éoliens en mer', ["Appel d'offres", 'Fermé'],
                  [('Mis à jour', '2026-11-24T15:19:27+01:00')])
           + card('/documents/appels-doffres/biomethane.html', 'Appel d’offres biométhane', ["Appel d'offres", 'En cours'],
                  [('Date du document', '2026-11-20T15:20:56+01:00'), ('Mis à jour', '2026-11-20T17:35:50+01:00')]))
page = '''<html><main><h1>Appel d’offres … neutre</h1><p>Date du document :</p><p>30/07/2021</p>
<h2>6eme période</h2><p>Ouverte</p><p>25/11/2026 :</p><p>Le cahier des charges applicable à la sixième période (PPE3, 1,5 GW) a été publié.</p>
<p>Avis au JOUE :</p><a>Avis d'appel d'offres paru au Journal Officiel de l'Union européenne, publié le 25/11/2026</a>
<p>La date limite de dépôt des offres est fixée au 15/01/2027.</p>
<h2>5eme période</h2><p>24/09/2026 :</p><p>Un cahier des charges modificatif applicable à la 5ème période a été publié.</p>
<p>Télécharger la délibération du 20 novembre 2026 relative à la cinquième période de candidature</p>
<p>Page mise à jour le 25/11/2026</p></main><footer>01/12/2026 : pied de page</footer></html>'''
opened = []


def get(url):
    opened.append(url)
    return page.encode() if 'neutre' in url else b'<main><p>rien de date</p></main>'


now = datetime(2026, 11, 25, 15, 0, tzinfo=timezone.utc)
out = f.read_cre_tenders(listing.encode(), get, now)
check(sorted(u.rsplit('/', 1)[-1] for u in opened) == ['appel-d-offres-neutre.html', 'eolien-en-mer-1-2026.html'],
      f'only the tender pages changed in the last days (after the day they were created) are opened: {opened}')
upd = [i for i in out if i['link'].endswith('#maj-2026-11-25')]
check(len(upd) == 1, f'one item per tender and day of change: {[i["title"] for i in upd]}')
if upd:
    t = upd[0]['title']
    check(t.startswith('Appel d’offres à partir d’énergie solaire photovoltaïque'), f'the tender is named without the words they all share: {t}')
    check('sixième période' in t, f'what was published that day is in the title: {t}')
    check('Journal Officiel' in upd[0]['snippet'] and 'sixième période' in upd[0]['snippet'], f'all of it in the extract: {upd[0]["snippet"]}')
    check('15/01/2027' not in t and 'pied de page' not in t, f'deadlines and text outside the page body are not news: {t}')
    check(upd[0]['date'] == datetime(2026, 11, 25, 9, 0, tzinfo=timezone.utc), 'dated by the listing\'s time of change when it is that day')
    check('Neutre' in upd[0]['snippet'], 'the tender\'s labels are its extract')
check(any(i['link'].endswith('#maj-2026-11-20') and 'délibération du 20 novembre 2026' in i['title'] for i in out),
      'results (the CRE délibération of a period) of the last days are an item too')
check(not any('#maj-2026-09-24' in i['link'] for i in out), 'a change older than the last days is not news again')
check(any(i['link'].endswith('eolien-en-mer-1-2026.html') and i['date'] for i in out), 'a tender with only « Mis à jour » keeps a date')
check(not any('eolien-en-mer-1-2026.html#maj' in i['link'] for i in out),
      'a page that only shows « Mis à jour » and has nothing dated adds nothing more')
check(any(i['link'].endswith('biomethane.html') and i['date'].day == 20 for i in out), 'a new tender is an item on the day it was created')
check(all(i['title'] and i['link'].startswith('https://www.cre.fr/') for i in out), 'absolute CRE links')

# TED: the State's support tenders only
notices = [
    {'publication-number': '822001-2026', 'publication-date': '2026-11-25+01:00', 'buyer-name': {'fra': ['Ministère de la transition énergétique']},
     'notice-title': {'fra': 'France – Électricité – Appel d’offres portant sur la réalisation et l’exploitation d’installations … neutre'}},
    {'publication-number': '809076-2026', 'publication-date': '2026-11-20+01:00', 'buyer-name': {'fra': ["Direction Générale de l'énergie et du Climat DGEC"]},
     'notice-title': {'fra': 'France – Énergie et services connexes – Soutien à la production de biométhane injecté'}},
    {'publication-number': '817396-2026', 'publication-date': '2026-11-24+01:00', 'buyer-name': {'fra': ["Direction générale de l'énergie et du climat _ DGEC"]},
     'notice-title': {'fra': "France – Services d'ingénierie – État initial de l’environnement des parcs éoliens en mer"}},
    {'publication-number': '552598-2026', 'publication-date': '2026-11-24+01:00', 'buyer-name': {'fra': ['VILLE DE MELUN Pôle Transition Ecologique']},
     'notice-title': {'fra': 'France – Électricité – Appel d’offres fourniture d’électricité'}},
    {'publication-number': '408132-2026', 'publication-date': '2026-11-24+01:00', 'buyer-name': {'fra': ['Ministères de la Transition écologique - Secrétariat général']},
     'notice-title': {'fra': 'France – Travaux – Appel d’offres travaux de rénovation du réseau électrique de la tour'}},
]
ted = f.ted_items(notices)
check([i['link'].rsplit('/', 1)[-1] for i in ted] == ['822001-2026', '809076-2026'], f'TED: the State\'s energy tenders only: {[i["link"] for i in ted]}')
if ted:
    check(ted[0]['title'].startswith('Appel d’offres portant'), f'TED: the title without country and CPV label: {ted[0]["title"]}')
    check(ted[0]['date'].date().isoformat() == '2026-11-25', 'TED: dated by the day of publication')
    check('JOUE 822001-2026' in ted[0]['snippet'], 'TED: the notice number in the extract')
check('ted' in f.OFFICIAL and {'official', 'regulation'} <= set(f.OFFICIAL['ted'][2]), 'TED items are official texts on regulation')

# Journal officiel: tender texts kept, health texts left out (4 Dec. 2026)
jo = lambda t: bool(f.JO_KEEP.search(t)) and not f.JO_SKIP.search(t)  # noqa: E731
for t in ["Arrêté du 3 décembre 2026 désignant les lauréats de la 12e période de l'appel d'offres portant sur la réalisation et l'exploitation d'installations au sol",
          "Avis relatif à la procédure de dialogue concurrentiel n° 1/2026 portant sur des installations éoliennes",
          "Arrêté du 20 novembre 2026 relatif à l'appel d'offres portant sur des installations hydroélectriques",
          "Décret relatif à la mise en concurrence portant sur le soutien à la production d'hydrogène renouvelable"]:
    check(jo(t), f'Journal officiel keeps: {t}')
for t in ["Arrêté du 2 décembre 2026 relatif aux pharmacies à usage intérieur pratiquant la médecine nucléaire",
          "Arrêté portant nomination au conseil d'administration de l'Autorité de sûreté nucléaire"]:
    check(not jo(t), f'Journal officiel leaves out: {t}')

# the tender items land in the regulation category, like the other CRE texts
check(any(t == 'regulation' for t in f.KEYWORDS) and __import__('re').search(f.KEYWORDS['regulation'], 'appel d’offres ppe3 neutre'),
      'an « appel d’offres » (typographic apostrophe) is a regulation subject')
src = [p for p in f.load_config()['pages'] if p.get('reader') == 'cre_tenders']
check(len(src) == 1 and {'regulation', 'official'} <= set(src[0]['tags']), 'the CRE tenders page is read with its own reader, as official regulation')
check(all(p.get('reader') in f.READERS for p in f.load_config()['pages'] if p.get('reader')), 'every page reader in the config exists')

# an aggregator's copy (Watts Else) gives way to the original outlet with the same title (9 Dec. 2026)
from datetime import datetime as _dt, timezone as _tz
_now = _dt.now(_tz.utc)
_out = []
_it = lambda t, l, dom=None: {"title": t, "link": l, "date": _now, "snippet": "", "domain": dom}  # noqa: E731
f.add_items(_out, [_it("Eviter un Tchernobyl solaire", "https://wattselse.com/a")], {"name": "Watts Else", "cls": "wattselse", "tags": ["fr"]}, _now, 10)
f.add_items(_out, [_it("Eviter un Tchernobyl solaire", "https://www.pv-magazine.fr/a", "pv magazine France")], {"name": "s", "cls": "search", "tags": []}, _now, 10)
check(len(_out) == 1 and _out[0]["source"] == "pv magazine France" and _out[0]["other_sources"][0]["source"] == "Watts Else",
      'the original outlet replaces an aggregator copy of the same title')


# French Parliament: the Senate's « jeu complet » of a text (9 Dec. 2026), three amendments in its own markup: one
# adopted on energy, one adopted on something else (zero-rate loans, whose objet says « protections solaires »), one
# rejected on energy
def amdt(num, sort, cg, subdiv, dispositif, objet):
    return (f'''<div id="contenu" class="contenu" ><table><tr><td><p><strong>N° {num}</strong></p><p>20 novembre 2026</p></td></tr></table>
<table><tr><td><strong>C</strong></td><td><!-- debut_avis_commission -->
 {cg[0]}
 <!-- fin_avis_commission --></td></tr><tr><td><strong>G</strong></td><td><!-- debut_avis_gouvernement -->
 {cg[1]} <!-- fin_avis_gouvernement --></td></tr><tr><td><!-- debut_sort -->
 {sort}
 <!-- fin_sort --></td></tr></table>
<p align="center"><!-- debut_signataires -->MM. SAUTAREL, BELIN et Jean-Baptiste BLANC<!-- fin_signataires --></p>
<p align="center"><!-- debut_aunomde --><!-- fin_aunomde --></p>
<p align="center"><strong><u><!-- debut_subdivision -->{subdiv}<!-- fin_subdivision --></u></strong></p>
<!-- debut_dispositif --><div><p>{dispositif}</p></div><!-- fin_dispositif -->
<p align="center"><u><strong>Objet</strong></u></p>
<!-- debut_objet --><div><p>{objet}</p></div><!-- fin_objet --></div>
<!-- numero_amdt={num} -->
<!-- numero_amdt_sans_rect={num.split()[0]} -->
''')


JEU = ('<html><body>'
       + amdt('I-2631 rect.', 'Adopté', ('Favorable', 'Favorable'), 'ARTICLE ADDITIONNEL APRÈS ARTICLE 19',
              'Après l’article 19 Insérer un article additionnel ainsi rédigé : L’article L. 312-17 est complété par les mots : '
              '« et l’électricité correspondante n’a pas transité par un réseau public de distribution d’électricité ».',
              'La loi de finances pour 2025 a instauré une exonération totale d&#8217;accise pour les consommations d’électricité '
              'réalisées dans le cadre d’une opération d’autoconsommation collective. Une telle opération correspond à la fourniture '
              'd’électricité entre un producteur et un consommateur. Ainsi, cet amendement vise à encadrer l’exonération totale '
              'd’accise accordée aux opérations d’autoconsommation collective, afin de la réserver à l’électricité qui ne transite pas par le réseau.')
       + amdt('I-2031', 'Adopté', ('Favorable', 'Sagesse'), 'ARTICLE ADDITIONNEL APRÈS ARTICLE 7',
              'Le 1 du I de l’article 244 quater U du code général des impôts est complété par les mots : « ou de protections solaires ».',
              'Le présent amendement vise à permettre le financement, par l’éco-prêt à taux zéro, des travaux d’amélioration du '
              'confort d’été des logements, en particulier les protections solaires.')
       + amdt('I-1516', 'Rejeté', ('Défavorable', 'Défavorable'), 'ARTICLE 9',
              'Supprimer la majoration de l’imposition forfaitaire sur les entreprises de réseaux des installations photovoltaïques.',
              'Cet amendement vise à supprimer la majoration de l’IFER pour les installations photovoltaïques mises en service avant 2021.')
       + '</body></html>')
BASE = 'https://www.senat.fr/amendements/2026-2027/155/'
am = f.senate_amendments(JEU.encode(), BASE)
check([a['num'] for a in am] == ['I-2631', 'I-2031', 'I-1516'], f'Senate amendments: every amendment of the page, numbered without « rect. »: {[a["num"] for a in am]}')
if len(am) == 3:
    a = am[0]
    check(a['status'] == 'Adopté' and a['avis_commission'] == 'Favorable' and a['avis_gouvernement'] == 'Favorable', f'fate and opinions: {a}')
    check(a['link'] == BASE + 'Amdt_I-2631.html', f'the amendment\'s own page: {a["link"]}')
    check(a['article'] == 'ARTICLE ADDITIONNEL APRÈS ARTICLE 19' and f.parl_article(a['article']) == "après l'article 19", 'the article it targets')
    check('SAUTAREL' in a['authors'] and 'réseau public de distribution' in a['dispositif'], 'authors and dispositif')
    check([x['num'] for x in am if x['status'].startswith('Adopt') and f.parl_energy(x)] == ['I-2631'],
          'only the adopted amendments on energy are kept (not the zero-rate loan for « protections solaires », not a rejected one)')
    check(f.parl_energy(am[2]), 'the rejected IFER amendment is about energy (left out for its fate only)')
    it = f.parl_item(a, 'Sénat', 'PLF 2027')
    check(it['title'] == 'Amendement adopté I-2631 · Encadrer l’exonération totale d’accise accordée aux opérations d’autoconsommation collective',
          f'title: the number and what the objet says the amendment does, without AI: {it["title"]}')
    check(it['snippet'].startswith('La loi de finances pour 2025 a instauré une exonération totale d’accise')
          and 'Une telle opération correspond' in it['snippet'] and 'Ainsi, cet amendement' not in it['snippet'],
          f'extract: the objet\'s first two sentences, verbatim: {it["snippet"]}')
    check(it['snippet'].endswith("· Adopté · avis commission : favorable · avis gouvernement : favorable · après l'article 19 · PLF 2027"),
          f'extract: fate, opinions, article and text: {it["snippet"]}')
check(f.parl_subject({'objet': 'Le présent amendement vise donc à supprimer la majoration de l’IFER. Elle pèse.', 'article': ''})
      == 'Supprimer la majoration de l’IFER', 'subject: « vise donc à » taken off')
check(f.parl_subject({'objet': 'En application de l’article L. 542-12-2 du code de l’environnement, un fonds est créé. Suite.', 'article': ''}).startswith(
      'En application de l’article L. 542-12-2 du code'), 'subject: « L. 542-12-2 » is not the end of a sentence')

# the reader: each page read at most once a Paris day; dated the day first seen adopted; a text's first read is backlog
import json as _json  # noqa: E402
import tempfile  # noqa: E402
_dir = tempfile.mkdtemp()
_state = os.path.join(_dir, 'seen.json')
_reads = []
_pages = {'jeu': JEU}


def _fetch(u):
    _reads.append(u)
    return _pages['jeu'].encode()


_src = {'name': 'Parlement', 'cls': 'official', 'reader': 'parliament', 'tags': ['fr', 'regulation', 'official', 'parliament'],
        'texts': [{'chamber': 'Sénat', 'label': 'PLF 2027', 'url': BASE + 'jeu_complet.html'}]}
d1 = datetime(2026, 12, 9, 4, 40, tzinfo=timezone.utc)          # 05:40 Paris: the day's first run
r1 = f.read_parliament(_src, d1, _fetch, _state)
check(len(_reads) == 1 and [i['link'] for i in r1] == [BASE + 'Amdt_I-2631.html'], f'first run: the page is read, the adopted energy amendment found: {r1}')
check(r1 and r1[0]['date'] == d1 and r1[0]['extra'].get('backlog') is True, 'a text\'s first read: dated at that run, marked backlog')
r2 = f.read_parliament(_src, datetime(2026, 12, 9, 15, 40, tzinfo=timezone.utc), _fetch, _state)
check(len(_reads) == 1 and [i['date'] for i in r2] == [d1], 'later the same day: the page is not read again, the item keeps its date')
# the next day the Senate has adopted the IFER amendment too: dated that day, not backlog
_pages['jeu'] = JEU.replace('<!-- debut_sort -->\n Rejeté', '<!-- debut_sort -->\n Adopté')
d3 = datetime(2026, 12, 10, 4, 40, tzinfo=timezone.utc)
r3 = {i['link'].rsplit('_', 1)[-1]: i for i in f.read_parliament(_src, d3, _fetch, _state)}
check(len(_reads) == 2, 'the next day: read again, once')
check(r3.get('I-1516.html') and r3['I-1516.html']['date'] == d3 and not r3['I-1516.html']['extra'].get('backlog'),
      'an amendment adopted after the first read: dated the day it was first seen adopted, not backlog')
check(r3.get('I-2631.html') and r3['I-2631.html']['date'] == d1, 'an amendment seen before keeps its first day, never moved')
_out = []
f.add_items(_out, list(r3.values()), _src, d3, 80)
_rec = next((r for r in _out if r['link'].endswith('I-1516.html')), {})
check(_rec.get('source') == 'Sénat' and _rec.get('cls') == 'official' and _rec.get('countries_strict') == ['FR']
      and {'official', 'parliament', 'regulation'} <= set(_rec.get('tags') or []) and _rec.get('parliament', {}).get('num') == 'I-1516',
      f'a news item: outlet « Sénat », official, France, the amendment\'s fields: {_rec}')
check(_json.loads(open(_state, encoding='utf-8').read())['texts'][BASE + 'jeu_complet.html']['read'] == '2026-12-10', 'the state file keeps the day of the read')
# a big backlog: only the highest numbers reach the feed
_many = {f'{BASE}Amdt_I-{n}.html': {'title': f'Amendement adopté I-{n} · x', 'link': f'{BASE}Amdt_I-{n}.html', 'snippet': '', 'chamber': 'Sénat',
                                     'text': 'PLF 2027', 'num': f'I-{n}', 'status': 'Adopté', 'article': '', 'authors': '', 'avis_commission': '',
                                     'avis_gouvernement': '', 'seen': d1.isoformat(), 'backlog': True} for n in range(1, 31)}
open(_state, 'w', encoding='utf-8').write(_json.dumps({'texts': {BASE + 'jeu_complet.html': {'read': '2026-12-10'}}, 'amendments': _many}))
r4 = f.read_parliament(_src, d3, _fetch, _state)
check(sorted(int(i['link'].rsplit('-', 1)[-1][:-5]) for i in r4) == list(range(21, 31)), 'a backlog: only its ten highest numbers go to the feed')
src = [p for p in f.load_config()['pages'] if p.get('reader') == 'parliament']
check(len(src) == 1 and src[0].get('cls') == 'official' and {'fr', 'regulation', 'official', 'parliament'} <= set(src[0]['tags'])
      and all(t.get('url', '').endswith('jeu_complet.html') and t.get('chamber') and t.get('label') for t in src[0].get('texts') or [None]),
      'the Parliament source: official, its followed texts with chamber, label and the Senate\'s full amendment page')

if errors:
    print('\n'.join('✗ ' + e for e in errors))
    sys.exit(1)
print('✓ news sources: CRE tenders, CRE dates, TED and Journal officiel filters, adopted amendments on energy')
