"""The News page's strict country filter (scripts/fetch_news.py › countries_strict), without network, on titles of
data/news.json and of its history labelled by hand (4 Dec. 2026).

The owner asked for a strict France filter that still keeps the European subjects that apply to France: an article is
tagged with the countries it is ABOUT, from its own words (title and extract), never from the outlet's language (a French
outlet's article on a Malaysian gas field is not French). EU-wide subjects (Commission, Parliament, ETS, gas storage, TTF)
are tagged EU, which the filter can add to every country.

- each case: (title, extract, publisher, countries that must be there, countries that must not);
- false friends: « Paris Agreement », « commission mixte paritaire », « Commission de régulation de l'énergie » (the CRE,
  France), « European Commission » (EU), « CRE » in lower case, « Grande-Bretagne » (not Bretagne), « EDF's Hinkley
  Point C » (the UK, not France), a Danish developer called « European Energy », Cadena SER (a press search never counts
  as a publisher).
"""
import os
import sys
import types

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
os.chdir(ROOT)
try:
    import requests  # noqa: F401
except ImportError:      # the CI's Python has no requests: nothing here reaches the network
    sys.modules['requests'] = types.SimpleNamespace(RequestException=OSError, get=None, post=None)
from fetch_news import countries_strict, merged_strict  # noqa: E402

CASES = [
    # France, named or through its market's own words
    ("Le système électrique français aborde la saison froide avec confiance", "", "", {"FR"}, set()),
    ("Macron to announce potential sites for 8 new reactors next week", "", "", {"FR"}, set()),
    ("La CRE décide de faire évoluer la méthode de sélection des jours rouges Tempo", "", "", {"FR"}, set()),
    ("Électricité : pourquoi le versement nucléaire universel pourrait rester à zéro en 2027", "", "", {"FR"}, set()),
    ("Photovoltaïque : quels producteurs doivent transmettre leurs comptes à la Commission de régulation de l'énergie ?", "", "", {"FR"}, {"EU"}),
    ("Contrats photovoltaïques S06-S10 et S21 : au Sénat, la parole de l'État au cœur des débats", "", "", {"FR"}, set()),
    ("AO PPE3 super neutre – Publication de l'avis", "", "", {"FR"}, set()),
    ("La dernière turbine du parc éolien Dieppe-Le Tréport vient enfin d'être installée", "", "", {"FR"}, set()),
    ("Flamanville 3 reaches full power", "", "", {"FR"}, set()),
    ("Entech réalisera la batterie de 135 MWh de la centrale hybride de Voltalia en Guyane", "", "", {"FR"}, set()),
    ("Code de bonne conduite de NaTran", "", "", {"FR"}, set()),
    ("Un site de stockage d'électricité par batteries contesté dans cette commune de Loire-Atlantique", "", "", {"FR"}, set()),
    ("Les entrepôts exclus de fiches CEE", "", "", {"FR"}, set()),
    # a French text on French public life or a household's bill, naming no other country
    ("« Un carnage » : 34 organisations accusent l'Etat de casser la transition énergétique", "", "", {"FR"}, set()),
    ("Électricité : les offres à prix dynamiques obligatoires dès 2028", "", "", {"FR"}, set()),
    ("Quel est le meilleur fournisseur d'énergie en 2026 ? Comparatif complet électricité et gaz", "", "", {"FR"}, set()),
    ("Le gouvernement triple à 1,5 GW le volume de l'appel d'offres commun au solaire, à l'éolien et à l'hydroélectricité", "", "", {"FR"}, set()),
    # a public body's own feed: about its country even when the title does not say so
    ("Règles d'allocation de la capacité infrajournalière sur la frontière suisse", "", "CRE — Délibérations", {"FR", "CH"}, set()),
    ("Arrêté du 20 novembre 2026 modifiant l'agrément de 6 organismes", "Arrete · Ministère de la transition écologique", "Journal officiel", {"FR"}, set()),
    ("Getting authorised to report REMIT data", "", "ACER", {"EU"}, {"FR"}),
    # not France, even from a French outlet or with a French group's name
    ("TotalEnergies prend la décision finale d'investissement sur les champs de Teja et Pepulut en Malaisie", "", "", set(), {"FR"}),
    ("Engie va construire ses premières batteries au Brésil d'une capacité de 370 mégawatts", "", "", set(), {"FR"}),
    ("EDF's Hinkley Point C faces new delay", "", "", {"UK"}, {"FR"}),
    ("Solaire en Allemagne : la coalition réforme le raccordement au réseau", "", "", {"DE"}, {"FR"}),
    ("Le gouvernement britannique tranchera bientôt le projet pétrolier Rosebank en mer du Nord", "", "", {"UK"}, {"FR"}),
    ("Atelier sur le solaire en Grande-Bretagne : prix négatifs, CfD et co-implantation", "", "", {"UK"}, {"FR"}),
    ("Paris Agreement goals slip further out of reach, UN says", "", "", set(), {"FR"}),
    ("Nations renew pledges ten years after the Paris climate accord", "", "", set(), {"FR"}),
    ("Location des passoires thermiques : la commission mixte paritaire appelée à trancher", "", "", {"FR"}, {"EU"}),
    ("Selected cre ative projects", "", "", set(), {"FR"}),
    ("Le Pérou inaugure une centrale solaire de 94 MW", "", "", set(), {"FR"}),
    ("Elecciones: la Cadena SER entrevista al ministro", "", "", set(), {"FR"}),
    # Europe: institutions, EU-wide rules and benchmarks
    ("European Commission proposes grid package", "", "", {"EU"}, {"FR"}),
    ("La Commission envisage de proposer un cadre réglementaire pour la fusion nucléaire en 2028", "", "", {"EU"}, set()),
    ("EC drops gas storage targets in draft security proposals", "", "", {"EU"}, set()),
    ("EU Moves to Scrap Its 90% Gas Storage Mandate", "", "", {"EU"}, set()),
    ("Euro Markets: EUAs drop 1.5% on late selling", "", "", {"EU"}, set()),
    ("TTF retreats as winter gas risks build", "", "", {"EU"}, set()),
    ("Révision du marché du carbone : Peter Liese tente de rallier ses collègues du groupe de droite (PPE)", "", "", {"EU"}, {"FR"}),
    ("Europe : les stocks de gaz chutent au plus vite depuis 2016", "", "", {"EU"}, set()),
    ("Gaz : à Fos-sur-Mer, l'Europe guette les arrivées de méthaniers pour passer l'hiver", "", "", {"FR", "EU"}, set()),
    ("Accélération des procédures d'autorisation : accord entre Parlement européen et le Conseil", "", "", {"EU"}, set()),
    ("South Korea releases draft plan for ETS market stability reserve", "", "", set(), {"EU"}),
    ("European Energy targets early-2027 fin close on big Aussie solar farm", "", "", set(), {"EU"}),
    ("Swedish e-SAF project selects Siemens Energy", "The post Swedish e-SAF project selects Siemens Energy appeared first on Hydrogen Europe.", "", set(), {"EU"}),
    # other countries
    ("Bundesnetzagentur sets new grid fee rules", "", "", {"DE"}, {"FR"}),
    ("La Saxe autorise un stockage par batteries de 700 MW à Wegefarth", "", "", {"DE"}, {"FR"}),
    ("Elia prépare l'arrêt de Doel 4", "", "", {"BE"}, {"FR"}),
    ("Red Eléctrica blames voltage control for Iberian blackout", "", "", {"ES"}, set()),
    ("Terna awards MACSE storage auction", "", "", {"IT"}, set()),
    ("Ofgem approves NESO plan for AR7", "", "", {"UK"}, set()),
    ("Swissgrid and ElCom warn on winter adequacy", "", "", {"CH"}, set()),
    ("TenneT starts Hollandse Kust West connection", "", "", {"NL"}, set()),
]

errors = []
for title, snippet, source, must, must_not in CASES:
    got = set(countries_strict(title, snippet, source))
    if not must <= got or got & must_not:
        errors.append(f'« {title} »: {sorted(got)} (expected {sorted(must)}, never {sorted(must_not)})')
# one story told by several outlets: the countries any of them names, in the fixed order
if merged_strict([{"countries_strict": ["EU"]}, {"countries_strict": ["DE", "FR"]}]) != ["FR", "DE", "EU"]:
    errors.append('merged_strict: union in the fixed order expected (FR, DE, EU)')

if errors:
    print('\n'.join('✗ ' + e for e in errors))
    sys.exit(1)
print(f'✓ news countries: {len(CASES)} labelled titles tagged as expected')
