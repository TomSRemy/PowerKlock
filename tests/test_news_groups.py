"""The news watch's story groups (scripts/fetch_news.py › cluster_stories), without network and without AI: the owner,
4 Dec. 2026, « regroupe si l'article dit la même chose. Deux articles avec S21 par exemple peuvent traiter des choses très
différentes. Le meilleur article en vedette. »

- SAME: titles of data/news.json (1–4 Dec. 2026) that report one fact, at two outlets: grouped by the strict rule;
- DIFFERENT: titles that share a subject, a name or a code but report two facts (S21 and S06-S10, two tanker incidents
  two days apart, two market reports of the same day, a rumour and the deal…): never grouped;
- the article shown first: official, then press, then association, then the others; free before paid; a real extract;
- an AI stand-in checks that an article no AI step may read (noai, or an outlet of another level) is never sent, and that
  A~B, B~C without A~C does not make one group.
"""
import os
import sys
import tempfile
import types
from pathlib import Path

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
os.chdir(ROOT)
try:
    import requests  # noqa: F401
except ImportError:      # the CI's Python has no requests: nothing here reaches the network
    sys.modules['requests'] = types.SimpleNamespace(RequestException=OSError, get=None, post=None)
import fetch_news as f  # noqa: E402

errors = []
NOCACHE = Path(tempfile.gettempdir()) / 'pk_test_news_groups_none.json'
if NOCACHE.exists():
    NOCACHE.unlink()


def check(ok, msg):
    if not ok:
        errors.append(msg)


def rec(title, source, date='2026-12-02T10:00:00+00:00', **kw):
    r = {'title': title, 'source': source, 'link': f'https://{source.lower().replace(" ", "")}.example/{abs(hash(title + source))}',
         'date': date, 'snippet': kw.pop('snippet', ''), 'tags': [], 'countries': [], 'topics': [], 'impact': kw.pop('impact', 1.0),
         'cls': kw.pop('cls', 'feed')}
    r.update(kw)
    return r


# filler: real titles of other stories, so that the names of the tested titles are rare in the run as in a real file
FILL = ['Nordex and RWE team up to develop recyclable wind turbine blades', 'Iberdrola places EUR-1bn green hybrid bond',
        'Tunisia seals 100 MW solar agreement with Scatec and Aeolus', 'Paul Keurinck prend la présidence d’Enoé',
        'Brazil’s first battery capacity auction awards 2.17 GW', 'Harmony Energy met sous tension une batterie de 100 MW en Normandie',
        'Hungary says it is ready to ditch Russian gas by November 2027', 'Une torche à plasma d’hydrogène pour recycler le plastique',
        'Girasole Energies dépasse 200 MWc et vise près de 450 MWc', 'BP Sets Aside $6.1 Billion for Deepwater Horizon']


def groups(recs, **kw):
    run = [dict(r) for r in recs] + [rec(t, f'Filler {k}', f'2026-{k + 1:02d}-01T10:00:00+00:00') for k, t in enumerate(FILL)]
    out = f.cluster_stories(run, kw.pop('level', None), use_ai=kw.pop('use_ai', False), cache_path=kw.pop('cache_path', NOCACHE), **kw)
    return [[r['title']] + [o['title'] for o in r.get('other_sources') or []] for r in out], out


SAME = [
    (('Le gouvernement dépose un amendement pour arrêter en 2027 les 222 000 contrats solaires de 2006 à 2010', 'Watts Else', '2026-12-01T09:49:00+00:00'),
     ('Le gouvernement dépose un amendement pour arrêter en 2027 les 222 000 contrats solaires de 2006 à 2010', "L'Écho du solaire", '2026-12-01T09:49:00+00:00')),
    (('Zelestra secures $754m for Texas solar projects', 'reNEWS', '2026-12-03T11:00:00+00:00'),
     ('Zelestra closes USD-754m financing for 489 MW of Texas solar', 'Renewables Now', '2026-12-03T10:00:00+00:00')),
    (('Le prix spot français atteint 212 €/MWh en novembre, record depuis 2022', 'energynews.pro', '2026-12-02T14:00:00+00:00'),
     ('En novembre 2026, le prix spot moyen atteint 212 €/MWh, un record depuis 2022', 'pv magazine France', '2026-12-03T08:00:00+00:00')),
    (('Grid bottlenecks push balancing costs to £740 million', 'Energy Live News', '2026-12-04T08:00:00+00:00'),
     ('Grid bottlenecks push balancing costs to £740 million in October', 'Solar Power Portal', '2026-12-02T18:23:00+00:00')),
    (('Oil falls as market weighs mounting supply and Gulf tanker attacks', 'CNBC', '2026-12-03T06:37:00+00:00'),
     ('Oil falls nearly $2 as market weighs mounting supply and Gulf tanker attacks', 'Reuters', '2026-12-03T19:01:00+00:00')),
    (('Russia says Ukraine\'s Black Sea truce offer is a non-starter after Crimean bridge attack', 'Marine News Magazine', '2026-12-02T16:20:00+00:00'),
     ('Russia dismisses Ukraine\'s Black Sea truce offer after Crimea bridge attack', 'Baird Maritime', '2026-12-02T17:28:00+00:00')),
]
DIFFERENT = [
    # the owner's example: S21 and S06-S10, a measure and the protest against it
    (('Tarifs d\'achats photovoltaïques : le gouvernement remet en cause les contrats S21 et propose un échelonnement', 'Gossement Avocats'),
     ('Contrat S21 : la CRE se penche sur l\'efficacité économique du soutien au photovoltaïque', 'pv magazine France')),
    (('Contrats photovoltaïques S06-S10 : quinze organisations demandent au Premier ministre de renoncer', 'Enerplan'),
     ('Le gouvernement dépose un amendement pour arrêter en 2027 les 222 000 contrats solaires de 2006 à 2010', 'Watts Else')),
    # two incidents, two days apart; two counts the same day
    (('Two oil tankers catch fire after hitting mines in Hormuz', 'Mehr News Agency', '2026-12-02T07:40:00+00:00'),
     ('Three Oil Tankers Catch Fire After Hitting Sea Mines in Strait of Hormuz', 'WANA News Agency', '2026-12-04T09:34:00+00:00')),
    (('Iran’s IRGC Navy Says Two Oil Tankers Exploded, Caught Fire After Striking Mines in Strait of Hormuz', 'gCaptain'),
     ('Oil Tanker Explodes East of Strait of Hormuz After Striking Sea Mine', 'Sabq')),
    # two market reports the same day, two oil moves two days apart
    (('Point Marché Hebdo du 1 déc. 2026', 'TotalEnergies Entreprises'), ('Rapport de marché du 1 déc. 2026', 'ElCom')),
    (('Oil prices rise amid Middle East tensions', 'WSJ', '2026-12-02T01:37:00+00:00'),
     ('Oil Prices Edge Up as US Supplies Rise, Middle East Tensions Loom', 'Global Banking & Finance Review', '2026-12-04T01:46:00+00:00')),
    # a step, then the next step
    (('HydrogenPro to file for bankruptcy after funding efforts fail', 'Renewables Now', '2026-12-02T08:26:00+00:00'),
     ('The Hydrogen Stream: HydrogenPro files for bankruptcy', 'pv magazine', '2026-12-04T12:06:00+00:00')),
    # the same actor, two announcements; two short generic titles
    (('Emmanuel Macron élargit le soutien public aux petits réacteurs nucléaires', 'Connaissance des Énergies'),
     ('Nucléaire : Macron s’apprête à officialiser la construction de 8 EPR2 supplémentaires', 'Watts Else')),
    (('November 2026 Maritime News Archive', 'Marine News Magazine'), ('maritime insurance Archives', 'gCaptain')),
    (('MN8 Energy completes $375m acquisition of Greenbacker', 'Energy Monitor'),
     ('BlackRock-led consortium completes US$10.7 billion AES acquisition', 'PV Tech')),
]
for a, b in SAME:
    g, _ = groups([rec(*a), rec(*b)])
    check(any(len(x) == 2 for x in g), f'same fact not grouped: {a[0]!r} / {b[0]!r}')
for a, b in DIFFERENT:
    g, _ = groups([rec(*a), rec(*b)])
    check(not any(len(x) > 1 for x in g), f'two facts grouped: {a[0]!r} / {b[0]!r}')

# one outlet never twice in a group; a group spans 72 h at most
t = 'Le gouvernement triple à 1,5 GW le volume de l’appel d’offres commun au solaire, à l’éolien et à l’hydroélectricité'
g, _ = groups([rec(t, 'Watts Else'), rec(t, 'Watts Else', '2026-12-02T11:00:00+00:00')])
check(not any(len(x) > 1 for x in g), 'one outlet grouped with itself')

# the article shown first
lvl = {'CRE': 'official', 'Reuters': 'press', 'Les Echos': 'press', 'Enerplan': 'association', 'Boursier.com': 'commercial'}
level = lambda r: lvl.get(r['source'], 'unverified')  # noqa: E731
t = 'Nucléaire : Macron va annoncer la construction de huit nouveaux réacteurs EPR'
_, out = groups([rec(t, 'Boursier.com', '2026-12-02T08:00:00+00:00', snippet='x' * 200, impact=9),
                 rec(t, 'Enerplan', '2026-12-02T09:00:00+00:00', snippet='x' * 200),
                 rec(t, 'Reuters', '2026-12-02T10:00:00+00:00', snippet='x' * 200)], level=level)
lead = next(r for r in out if r.get('other_sources'))
check(lead['source'] == 'Reuters', f'press before association and commercial: {lead["source"]}')
check([o['source'] for o in lead['other_sources']] == ['Enerplan', 'Boursier.com'], f'others by trust: {lead["other_sources"]}')
check(all(o.get('title') and o.get('date') for o in lead['other_sources']), 'others keep their title and date')
check(next(o for o in lead['other_sources'] if o['source'] == 'Boursier.com').get('noai') is True, 'a commercial outlet is noai under other_sources')
check(lead['impact'] >= 9, 'the group keeps the highest relevance')
_, out = groups([rec(t, 'Les Echos', '2026-12-02T08:00:00+00:00', snippet='x' * 200),
                 rec(t, 'Reuters', '2026-12-02T10:00:00+00:00', snippet='x' * 200)], level=level)
check(next(r for r in out if r.get('other_sources'))['source'] == 'Reuters', 'free press before paid press')
_, out = groups([rec(t, 'Les Echos', '2026-12-02T08:00:00+00:00', snippet='x' * 200),
                 rec(t, 'CRE', '2026-12-02T10:00:00+00:00')], level=level)
check(next(r for r in out if r.get('other_sources'))['source'] == 'CRE', 'official first')
_, out = groups([rec(t, 'Reuters', '2026-12-02T10:00:00+00:00', snippet=''),
                 rec(t, 'Le Monde', '2026-12-02T11:00:00+00:00', snippet='x' * 200, cls='feed')], level=lambda r: 'press')
check(next(r for r in out if r.get('other_sources'))['source'] == 'Le Monde', 'a real extract before an empty one')
_, out = groups([rec(t, 'Le Monde', '2026-12-02T11:00:00+00:00', snippet='x' * 200),
                 rec(t, 'Reuters', '2026-12-02T10:00:00+00:00', snippet='x' * 200)], level=lambda r: 'press')
check(next(r for r in out if r.get('other_sources'))['source'] == 'Reuters', 'the first published')

# group_n and the vetting step: the lead keeps its group
cfg = {'vetting': {}, 'feeds': [{'name': 'Reuters'}, {'name': 'Les Echos'}]}
v = f.vet_sources([dict(lead)], cfg)
check(v[0].get('group_n') == 3, f'group_n: {v[0].get("group_n")}')

# the AI stand-in: never given an article it may not read; A~B, B~C, not A~C: no group of three
seen = []
A = rec('Shell secures Vanguard offshore wind PPAs', 'reNEWS')
B = rec('Shell agrees PPAs for two huge UK offshore wind projects', 'Recharge News')
C = rec('Shell secures renewable power deal with UK offshore wind farms', 'Energy Live News')
D = rec('Shell inks 15-year offtake deal with Norfolk Vanguard offshore wind farm', 'BusinessGreen')
level = lambda r: 'unverified' if r['source'] == 'BusinessGreen' else 'press'  # noqa: E731


def fake(recs, pairs, system):
    seen.extend(recs[k]['source'] for p in pairs for k in p)
    name = lambda k: recs[k]['source']  # noqa: E731
    yes = {('reNEWS', 'Recharge News'), ('Recharge News', 'Energy Live News')}
    return {p for p in pairs if (name(p[0]), name(p[1])) in yes or (name(p[1]), name(p[0])) in yes}


cache = Path(tempfile.gettempdir()) / 'pk_test_news_groups_cache.json'
if cache.exists():
    cache.unlink()
g, _ = groups([A, B, C, D], level=level, use_ai=fake, cache_path=cache)
check(seen and 'BusinessGreen' not in seen, 'an unverified outlet was given to the AI')
check(not any(x.startswith('Filler') for x in seen), 'a pair with no tie was given to the AI')
check(max(len(x) for x in g) == 2, f'A~B and B~C made one group without A~C: {g}')
seen.clear()
g2, _ = groups([A, B, C, D], level=level, use_ai=fake, cache_path=cache)
check(not seen and g2 == g, 'cached pairs asked again or decided otherwise')


def broken(recs, pairs, system):
    raise OSError('proxy down')


g3, _ = groups([A, B, C, D], level=level, use_ai=broken, cache_path=NOCACHE)
g4, _ = groups([A, B, C, D], level=level)
check(g3 == g4, 'a failing proxy does not fall back to the rule')
for p in (cache, NOCACHE):
    if p.exists():
        p.unlink()

if errors:
    print('\n'.join('✗ ' + e for e in errors))
    sys.exit(1)
print(f'✓ news groups: {len(SAME)} same facts grouped, {len(DIFFERENT)} different facts kept apart, best article first, '
      f'no noai article given to the AI')
