#!/usr/bin/env python3
"""
Fetch energy-market news from public RSS/Atom feeds and write data/news.json.

Runs server-side (GitHub Actions) so the site needs no CORS proxy. Items are
stored as plain text (tags stripped, entities decoded); the frontend escapes
them again before rendering. Only http(s) links are kept.
"""
import html
import json
import math
import os
import re
import sys
import time
from urllib.parse import urljoin, urlparse
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

import requests

OUT = Path("data/news.json")
PER_SOURCE = 15
MAX_ITEMS = 700   # about 50 outlets and 100 press searches; 450 pushed out articles chosen for the newsletter between two runs (the owner, 3 Dec. 2026); older ones stay in the archive (news.article)
UA = {"User-Agent": "Mozilla/5.0 (PowerKlock news fetcher; +https://github.com/TomSRemy/PowerKlock)"}

CONFIG = Path("config/news_sources.json")
GNEWS = "https://news.google.com/rss/search"
PER_SEARCH = 8
DILA_JORF = "https://echanges.dila.gouv.fr/OPENDATA/JORF/"
EU_SPARQL = "https://publications.europa.eu/webapi/rdf/sparql"
# energy texts in the Journal officiel (title or ministry) and in EUR-Lex (English title)
JO_KEEP = re.compile(r"électricit|énergie|énergétique|\bCRE\b|commission de régulation|gaz naturel|biométhane|nucléaire|renouvelable|photovolta|éolien|hydroélectri|stockage d'énergie|réseau public de (transport|distribution)|tarif d'achat|complément de rémunération|capacité|hydrogène|carburant|chaleur renouvelable|appel d.offres portant sur la réalisation et l.exploitation|dialogue concurrentiel|soutien à la production", re.I)
# health texts that say « nucléaire » (the owner, 4 Dec. 2026: a decree on nuclear medicine pharmacies reached the newsletter)
JO_SKIP = re.compile(r"index nationaux du bâtiment|indice des prix|nomination|délégation de signature|avis de vacance|liste des emplois|tableau d'avancement|admission à la retraite|concours|"
                     r"médecine nucléaire|radiopharm|pharmacie|imagerie médicale|radiothérapie|dispositifs? médica|établissements? de santé", re.I)
EU_KEEP = r"electricit|energy|natural gas|gas (market|storage|supply)|renewable|hydrogen (?!peroxide)|nuclear|ACER|emission allowance|emissions trading|allowances surrendered|greenhouse gas|fuels"


def load_config():
    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    # sources added from the site (public.news_source, warehouse migration 012), when the database is reachable
    db = os.environ.get("SUPABASE_DB_URL")
    if db:
        try:
            import psycopg
            with psycopg.connect(db, connect_timeout=15) as conn, conn.cursor() as cur:
                cur.execute("select kind, name, url, query, tags from public.news_source where active order by created_at")
                rows = cur.fetchall()
            known = {f["url"] for f in cfg.get("feeds", [])} | {x["q"] for x in cfg.get("searches", [])}
            for kind, name, url, query, tags in rows:
                if (url if kind == "feed" else query) in known:
                    continue
                if kind == "feed":
                    cfg.setdefault("feeds", []).append({"name": name, "cls": "added", "url": url, "tags": list(tags or []), "added": True})
                else:
                    cfg.setdefault("searches", []).append({"q": query, "tags": list(tags or []), "added": True})
            print(f"  {len(rows)} source(s) added from the site")
        except Exception as e:   # the news must not depend on the database
            print("  site sources not read:", str(e)[:160])
    return cfg


# Keyword tagging on title + summary (word-ish boundaries, case-insensitive).
KEYWORDS = {
    # what moves prices or the renewable business (English and French)
    # support for renewables: complément de rémunération, obligation d'achat, tenders, negative prices, curtailment (important, not first)
    "support": r"\b(?:[ée]chelonnement|moratoire|compl[ée]ments? de r[ée]mun[ée]ration|obligations? d.achat|contrats? d.achat|tarifs? d.achat|tarif de rachat|arr[êe]t[ée]s? tarifaires?|guichet ouvert|prix n[ée]gatifs?|heures? (à prix )?n[ée]gatives?|negative (power )?prices?|negative hours|[ée]cr[êe]tement|curtail\\w*|modulation (de (la )?production|à la baisse)|\\bs21\\b|contrats? (pour|de) diff[ée]rence|contracts? for difference|\\bcfds?\\b|m[ée]canismes? de soutien|dispositifs? de soutien|soutien (public )?aux (énergies |énergies renouvelables|renouvelables|enr)|renewable support|support scheme|feed-in (tariffs?|premiums?)|appels? d.offres? (de la )?(cre|ppe)|\\bao (ppe|cre)\\b|\\bppe ?[23]\\b|ench[èe]res? (renouvelables|enr)|renewable auctions?|edf oa\\b|\\boa\\b)",
    "geopolitics": r"\b(russia\w*|russie|ukrain\w*|gazprom|sanction\w*|iran\w*|israel\w*|middle east|moyen-orient|qatar\w*|strait|détroit|hormuz|ormuz|red sea|mer rouge|opec|opep|houthi\w*|war|guerre|conflict|conflit|attack\w*|attaque\w*|embargo|tariff war|trade war|blockade|blocus|geopolit\w*|géopolit\w*|norway outage|supply disruption|force majeure)\b",
    "deal": r"\b(acqui\w*|rachat|rachète|rachete|cède|cede|cession|cèdent|takeover|buys?|bought|sells?|sold|stake|participation|merger|fusion|divest\w*|portfolio sale|deal|transaction|refinanc\w*|financing|financement|lève|raises? \S+ (m|bn)|joint venture|coentreprise)\b",
    "build": r"\b(commission(ed|ing)|mise en service|mis en service|inaugur\w*|energi[sz]ed|connected to the grid|raccord\w*|groundbreaking|first stone|première pierre|construction start\w*|starts? construction|breaks ground|enters? (commercial )?operation|comes? online|COD\b|repowering|permis de construire|building permit|consent\w* granted|approved|autoris\w*)\b",

    "gas": r"\b(gas|gaz|lng|gnl|ttf|pipeline|gazoduc|regasification|regazéification|storage level|stockages? de gaz|nbp|peg|grtgaz|terega|biométhane|biomethane)\b",
    "carbon": r"\b(carbon|co2|ets|eua|emission|decarboni[sz]|net[- ]zero|climate)\b",
    "regulation": r"\b(regulat\w*|réglement\w*|directive|commission de régulation|commission européenne|european commission|acer|cre|network code|code de réseau|tarifs? réglementés?|trve|tarif d.achat|tarif d.utilisation|loi|décret|decree|arrêté|consultation publique|public consultation|ministère de l.(énergie|économie)|auction design|appel d.offres|dialogue concurrentiel|tender|ppe\d?|arenh|vnu|turpe|accise|capacity mechanism|mécanisme de capacité|cfd|complément de rémunération|remit|ofgem|bundesnetzagentur)\b",
    "markets": r"\b(wholesale|prix de gros|marché de gros|trading|futures|forward|spot|day-ahead|intraday|ppas?|power purchase|prix (de l.électricité|du gaz|négatifs?)|negative prices?|power prices?|gas prices?|eex|epex|ttf|peg|cal(endar)? 2\d|baseload)\b",
    # reference reports: periodic studies, barometers, observatories, outlooks, residual mix
    # a published report, not any article with « report » in it (« -report » wire titles, « reported »): a report noun with
    # a publishing word or a publisher, or the named reference series
    "report": r"\b((publie|publient|publishes?|published|releases?|annual|annuel|nouveau|new|latest|dernier) (un |une |son |sa |its |a |the )?(rapport|report|étude|study)|(rapport|report|étude) (annuel|annual|de la CRE|de RTE|de l.ADEME|of the IEA|de l.AIE)|baromètres?|barometers?|observatoires?|panorama|bilan (électrique|prévisionnel)|bulletin trimestriel|(energy|electricity|gas) outlook|residual mix(es)?|mix résiduel|économie du système|[eé]clairage sur)\b",
    "power": r"\b(power (price|market|grid|plant|station|demand|supply)\w*|electricity|grid|nuclear|hydro|battery|batteries|bess|tso|électricité|(réseau|raccordement|mix|système|parc|production|consommation|demande) électrique|réseau (électrique|de transport|de distribution|public)|nucléaire|centrales? (nucléaire|électrique|à gaz|à charbon|solaire)\w*|batterie\w*|rte|enedis|edf)\b",
    # renewables: production, support schemes, PPAs, guarantees of origin, storage beside them (English and French)
    "renewables": r"\b(renewable\w*|renouvelable\w*|enr|solar|solaire\w*|photovolta\w*|pv|wind\w*|éolien\w*|offshore wind|agrivolta\w*|hydrogène vert|green hydrogen|hydroélectri\w*|ppas?|garanties? d.origine|guarantees? of origin|complément de rémunération|obligation d.achat|appel d.offres (cre|ppe\w*)|repowering|autoconsommation|self-consumption|agrégat\w*|aggregat\w*|capture (price|rate)|prix de capture|cannibali\w*)\b",
}


# which countries an article is about (title + summary)
COUNTRIES = {
    "FR": r"\b(france|french|français\w*|française\w*|edf|rte|cre|hexagon\w*|paris)\b",
    "DE": r"\b(german\w*|allemagne|allemand\w*|deutsch\w*|berlin|bundes\w*|rwe|eon|e\.on|enbw|uniper)\b",
    "ES": r"\b(spain|spanish|espagne|espagnol\w*|iberdrola|endesa|madrid)\b",
    "BE": r"\b(belgi\w*|elia|engie belgium|bruxelles|brussels)\b",
    "UK": r"\b(uk|britain|british|england|royaume-uni|ofgem|national grid)\b",
    "IT": r"\b(ital\w*|enel)\b",
    "NL": r"\b(netherlands|dutch|pays-bas|néerlandais\w*|tennet)\b",
    "EU": r"\b(eu|europe\w*|européen\w*|brussels|bruxelles|acer|entso-e|commission)\b",
}
# countries_strict: the countries an article is ABOUT, from its own words (title + extract), never from the outlet's
# language or tags (a French outlet's article on a Chinese factory is not French). The News page's strict country
# filter reads it; « countries » above stays as it was (looser: the impact score and the archive use it).
# Tiers, per country:
# - STRONG: a name only that country's market uses (regulators, grid operators, laws, plants, regions, ministers), in
#   English and French; acronyms in capitals only (« CRE », not « cre »);
# - WEAK: a name also used abroad (EDF, Engie, Paris, EPR, London, National Grid): counts only when the text names no
#   other country (« EDF » alone: the French group; « EDF's Hinkley Point C »: the UK);
# - FRENCH DOMESTIC: a French text on the State, Parliament, local councils, a tender or a household's bill that names
#   no other country is about France (« Électricité : les offres à prix dynamiques obligatoires dès 2028 »);
# - PUBLISHER: a French or EU public body (or national trade body) publishing its own texts (CRE, Journal officiel, RTE,
#   the ministry, SER, ACER, EUR-Lex): about its own country even when the title does not name it. A press outlet never counts.
# EU: European institutions and EU-wide rules or benchmarks (Commission, Parliament, Council, ACER, ENTSO-E, ETS, CBAM,
# TTF…) and « Europe »/« European » as a region: they concern every member state, and the filter can add them to each country.
CS_STRONG = {
    "FR": (r"\b(france|french|fran[cç]ais\w*|hexagon\w*|outre-mer|overseas territor\w*|zones? non interconnect[ée]es|"
           r"m[ée]tropolitaine?s?|en m[ée]tropole|corse|corsica|guadeloupe|martinique|guyane|french guiana|la r[ée]union|r[ée]union island|"
           r"guyanais\w*|smic|appels? d.offres? neutre|ao neutre|\w+-sur-(seine|loire|marne|rh[ôo]ne|sa[ôo]ne)|futurs [ée]nerg[ée]tiques|mayotte|nouvelle-cal[ée]donie|new caledonia|polyn[ée]sie|saint-pierre-et-miquelon|"
           r"enedis|natran|grtgaz|t[ée]r[ée]ga|storengy|grdf|elengy|ademe|caisse des d[ée]p[ôo]ts|banque des territoires|"
           r"compagnie nationale du rh[ôo]ne|orano|framatome|irsn|cig[ée]o|"
           r"commission de r[ée]gulation de l.[ée]nergie|m[ée]diateur national de l.[ée]nergie|"
           r"arenh|versement nucl[ée]aire universel|trve|tarifs? r[ée]glement[ée]s?( de vente)?|tarif bleu|"
           r"heures? creuses|heures? pleines|jours? rouges?|option tempo|offre tempo|tempo (rouge|blanc|bleu)|"
           r"ppe ?[1-3]|programmation pluriannuelle de l.[ée]nergie|cspe|accises? sur l.[ée]lectricit[ée]|ticfe|turpe|atrd|atrt|"
           r"certificats? d.[ée]conomies? d.[ée]nergie|maprim[ée]r[ée]nov|ch[eè]que [ée]nergie|bouclier tarifaire|prix rep[eè]re|"
           r"agrivolta[iï]sme|loi aper|loi climat|loi (de )?(finances|souverainet[ée])|projet de loi de finances|"
           r"minist[eè]re de la transition|minist[eè]re de l.(industrie|[ée]nergie|[ée]conomie)|minist[eè]re charg[ée] de l.[ée]nergie|"
           r"ministre (d[ée]l[ée]gu[ée]e? )?(de|à|charg[ée]e? de) l.(industrie|[ée]nergie|[ée]conomie)|ministre de la transition|"
           r"matignon|[ée]lys[ée]e|bercy|commission mixte paritaire|passoires? thermiques?|assembl[ée]e nationale|conseil d.[ée]tat|conseil constitutionnel|"
           r"cour des comptes(?! europ)|journal officiel(?! de l.union| of the eu)|l[ée]gifrance|"
           r"macron|lecornu|bayrou|barnier|pannier-runacher|lescure|ferracci|rassemblement national|"
           r"flamanville|penly|gravelines|tricastin|fessenheim|chinon|paluel|cattenom|bugey|blayais|golfech|civaux|"
           r"belleville-sur-loire|dampierre|saint-laurent-des-eaux|nogent-sur-seine|cruas|saint-alban|chooz|cordemais|"
           r"saint-avold|gardanne|fos-sur-mer|marseille[- ]fos|montoir|saint-nazaire|saint-brieuc|f[ée]camp|courseulles|"
           r"yeu-noirmoutier|dieppe-le tr[ée]port|ol[ée]ron|centre manche|golfe du lion|eolmed|provence grand large|"
           r"dunkerque|dunkirk|le havre|la hague|epr ?2|"
           r"auvergne|rh[ôo]ne-alpes|bourgogne|franche-comt[ée]|(?<!grande-)bretagne|brittany|normandie|normandy|occitanie|nouvelle-aquitaine|"
           r"hauts-de-france|[iî]le-de-france|pays de la loire|provence|paca|centre-val de loire|grand est|"
           r"lyon|marseille|toulouse|bordeaux|nantes|strasbourg|grenoble|montpellier|rennes|"
           r"charente\w*|creuse|gironde|vend[ée]e|bouches-du-rh[ôo]ne|haute-savoie|is[eè]re|vosges|moselle|loire-atlantique|maine-et-loire|"
           r"ille-et-vilaine|c[ôo]tes-d.armor|finist[eè]re|morbihan|manche|calvados|seine-maritime|pas-de-calais|aisne|"
           r"seine-et-marne|yvelines|essonne|hauts-de-seine|seine-saint-denis|val-de-marne|val-d.oise|eure-et-loir|loir-et-cher|"
           r"indre-et-loire|deux-s[eè]vres|haute-vienne|corr[eè]ze|dordogne|lot-et-garonne|pyr[ée]n[ée]es-\w+|haute-garonne|"
           r"tarn-et-garonne|aveyron|loz[eè]re|ard[eè]che|dr[ôo]me|vaucluse|alpes-de-haute-provence|hautes-alpes|alpes-maritimes|"
           r"h[ée]rault|pyr[ée]n[ée]es-orientales|puy-de-d[ôo]me|haute-loire|cantal|allier|ni[eè]vre|sa[ôo]ne-et-loire|c[ôo]te-d.or|"
           r"haute-sa[ôo]ne|haute-marne|meurthe-et-moselle|meuse|bas-rhin|haut-rhin|ardennes|marne|seine-et-oise|loire-atlantique|"
           r"n[ée]gawatt|amorce|cholet|rouen|caen|brest|lorient|dijon|metz|nancy|reims|amiens|clermont-ferrand|limoges|poitiers|"
           r"orl[ée]ans|perpignan|toulon|avignon|n[îi]mes|saint-[ée]tienne|le mans|angers|la rochelle|pau|bayonne)\b",
           r"\b(CRE|RTE(?! News| One| Player)|DGEC|EDF OA|ASNR?|NEBEF|PEG|SRD|VNU|AO ?PPE|ZNI|PLF ?20\d\d|PLFSS|ACC|DPE)\b|\b(fiches?|dispositif|programmes?|obligations?|primes?|march[ée]|les|des) CEE\b|(?<!\()(?<!groupe )\bPPE\b(?!\))"
           r"|(?:tarifs?|contrats?|arr[êe]t[ée]s?|guichet)\W+(?:\w+\W+){0,3}«?\s?S ?(?:0?6|10|17|21)\b|\bS ?(?:0?6|10|17|21)\b(?=.{0,40}(?:tarif|contrat|arr[êe]t[ée]|guichet|photovolta))"),
    "DE": (r"\b(germany|german\w*|allemagne|allemand\w*|deutschland|deutsche?n?(?! bank)|berlin|bundesnetzagentur|bnetza|"
           r"bundestag|bundesrat|bundesregierung|bundeskartellamt|wirtschaftsministerium|habeck|katherina reiche|merz|scholz|"
           r"ampel|l[äa]nder|bavaria|bayern|bavi[eè]re|baden-w[üu]rttemberg|north rhine|nordrhein|lower saxony|niedersachsen|basse-saxe|"
           r"saxony|saxe|sachsen|schleswig-holstein|hamburg|hambourg|munich|m[üu]nchen|frankfurt|francfort|brandenburg|"
           r"hesse|hessen|mecklenburg|rhineland|tennet (germany|deutschland|de)|50hertz|amprion|transnetbw|kwkg|enwg|"
           r"kraftwerksstrategie|energiewende|bdew|smard|rwe|e\.on|enbw|uniper|leag|steag|sefe|"
           r"trading hub europe|nord stream|brunsb[üu]ttel|wilhelmshaven|lubmin|neckarwestheim|emsland)\b",
           r"\b(EEG|BNetzA|EON|EWE|BMWK|BMWE)\b"),
    "BE": (r"\b(belgi\w*|belge\w*|engie electrabel|electrabel|doel|tihange|luminus|zeebrugge|princess elisabeth|princesse [ée]lisabeth|"
           r"flanders|flandres?|vlaanderen|wallonia|wallonie|antwerp|anvers|ghent|de croo|de wever|bihet|"
           r"fluvius|sibelga|cwape|brugel|febeg)\b",
           r"\b(Elia|CREG|VREG|ORES|Gand)\b"),
    "ES": (r"\b(spain|spanish|espagne|espagnol\w*|españa|iberia\w*|ib[ée]rique\w*|red el[ée]ctrica|redeia|cnmc|mibel|omie|miteco|"
           r"iberdrola|endesa|naturgy|repsol|acciona|solaria|madrid|barcelona|barcelone|catalonia|catalogne|catalu[nñ]a|"
           r"andalusia|andalousie|andaluc[ií]a|valencia|galicia|galice|extremadura|almaraz|cofrentes|"
           r"vandell[oó]s|aagesen)\b",
           r"\b(REE)\b"),
    "IT": (r"\b(ital\w*|terna|arera|enel|edison|snam|a2a|saras|milan|milano|sicil\w*|sardinia|sardaigne|sardegna|meloni|"
           r"pichetto|fer[ -]x|macse|conto energia|rimini|rome)\b",
           r"\b(GME|PUN|MASE|Eni|ERG)\b"),
    "NL": (r"\b(netherlands|dutch|pays-bas|n[ée]erlandais\w*|holland\w*|nederland\w*|tennet(?! (germany|deutschland|de)\b)|groningen|gasunie|"
           r"eneco|essent|rotterdam|amsterdam|eemshaven|borssele|ijmuiden|hollandse kust|den helder|maasvlakte)\b",
           r"\b(ACM|GTS)\b"),
    "UK": (r"\b(united kingdom|grande-bretagne|britain|british|royaume-uni|britanni\w*|england|angleterre|scotland|scottish|[ée]cosse|[ée]cossais\w*|wales|welsh|"
           r"pays de galles|northern ireland|ofgem|neso|elexon|desnz|miliband|starmer|rachel reeves|great british energy|gb energy|"
           r"allocation round|clean power 2030|hinkley|sizewell|dogger bank|hornsea|crown estate|drax|centrica|scottishpower|"
           r"ovo energy|octopus energy|teesside|uk ets|national wealth fund|livres? sterling)\b",
           r"\b(UK|U\.K\.|GB|SSE|REMA|CfD AR\d|AR[5-9])\b|£ ?\d"),
    "CH": (r"\b(switzerland|swiss|suisses?|schweiz\w*|helv[ée]ti\w*|swissgrid|elcom|alpiq|bkw|zurich|z[üu]rich|geneva|gen[eè]ve|"
           r"g[öo]sgen|leibstadt|beznau)\b", None),
    "EU": (r"\b(european union|union europ[ée]enne|european commission|commission europ[ée]enne|commission de l.ue|eu commission|"
           r"european parliament|parlement europ[ée]en|meps|eurod[ée]put[ée]s?|council of the eu|conseil de l.ue|european council|"
           r"conseil europ[ée]en|eu ministers|ministres europ[ée]ens|energy council|conseil [ée]nergie|"
           r"acer|entso-?e|entso-?g|eu ets|ets ?2|cbam|m[ée]canisme d.ajustement carbone aux fronti[eè]res|"
           r"carbon border adjustment|repowereu|fit for 55|green deal|pacte vert|clean industrial deal|affordable energy action plan|"
           r"electricity market design|r[ée]forme du march[ée] (europ[ée]en )?de l.[ée]lectricit[ée]|network codes?|codes? de r[ée]seau|"
           r"von der leyen|j[øo]rgensen|hoekstra|ribera|s[ée]journ[ée]|eurostat|eur-lex|eurelectric|"
           r"european investment bank|banque europ[ée]enne d.investissement|innovation fund|fonds pour l.innovation|hydrogen bank|"
           r"european court|cour de justice de l.union|cjeu|cjue|net-zero industry act|critical raw materials act|"
           r"renewable energy directive|directive (europ[ée]enne )?(sur les )?[ée]nergies renouvelables|red ?iii|"
           r"energy efficiency directive|epbd|taxonom\w*|state aid|aides? d.[ée]tat|market coupling|couplage des march[ée]s|"
           r"single day-ahead coupling|sdac|sidc|ttf|gas storage targets?|eua|euas|march[ée] (europ[ée]en )?du carbone|r[ée]vision du march[ée] du carbone|bruxelles|brussels|europe|european|europ[ée]en\w*)\b",
           r"\b(EU|UE|EC|REMIT|JOUE|NZIA|DG ENER|DG COMP)\b"),
}
CS_WEAK = {
    "FR": r"\b(edf(?! (energy|renewables?|power solutions|luminus|en|re)\b)|engie(?! (electrabel|brasil|chile|north america|impact)\b)|"
          r"totalenergies|bpifrance|paris(?![- ](agreement|accord|climate|club|saint|hilton|aligned|goals?|targets?|olymp\w*)\b)|s[ée]nat|epr)\b",
    "UK": r"\b(london|londres|national grid)\b",
    # « la Commission » / « the Commission » with a capital and no national body after it (« Commission de régulation »,
    # « commission mixte paritaire », « Commission des finances »): the European Commission, in a text naming no country
    "EU": r"(?-i:\bETS\b)|(?-i:\b(La|la|The|the) Commission\b)(?! (de|des|du|d.|mixte|juridique|nationale|r[ée]gionale|parlementaire|d[ée]partementale|locale|for|on|of)\b)",
}
# a French text on French public life (State, Parliament, local councils), or on a household's bill or a tender, that names
# no other country: about France. Public life counts beside an EU cue (« le gouvernement transpose la directive »), the
# bill and tenders only alone (« les prix du gaz européen » is the EU's)
CS_FR_PUBLIC = re.compile(
    r"\b(gouvernement|l.[ée]tat|[ée]lus|[ée]lections?|pr[ée]sidentielles?|municipales|d[ée]put[ée]s?|s[ée]nateurs?|parlementaires|"
    r"amendements?|projet de loi|proposition de loi|d[ée]crets?|arr[êe]t[ée]s?|premi[eè]re? ministre|ministre|pr[ée]fets?|pr[ée]fecture|"
    r"collectivit[ée]s?|communes?|mairies?|maires?|d[ée]partements?|intercommunalit[ée]s?|enqu[êe]te publique|consultation locale|d[ée]bat public|permis de construire|concertation)\b", re.I)
CS_FR_HOME = re.compile(
    r"\b(r[ée]gions?|factures?|fournisseurs? (d.[ée]lectricit[ée]|d.[ée]nergie|alternatifs?)|consommateurs|m[ée]nages|foyers|particuliers|"
    r"prix (de l.[ée]lectricit[ée]|du gaz|de l.[ée]nergie|du kwh)|ce qui change (au|en|d[eè]s)|"
    r"offres? (de march[ée]|de gaz|d.[ée]lectricit[ée]|à prix fixe|à prix dynamique)|prix (fixes?|dynamiques?)|appels? d.offres?|guichet|"
    r"tarifs?|payer|obligation d.achat|compl[ée]ment de r[ée]mun[ée]ration|autoconsommation|raccordement|r[ée]sidentiel\w*|installateurs?|"
    r"logements?|copropri[ée]t\w*|chaleur renouvelable|fonds chaleur|r[ée]novation [ée]nerg[ée]tique)\b", re.I)
# places outside the countries above: a weak or domestic cue does not hold in a text about elsewhere
CS_ELSEWHERE = re.compile(
    r"\b(united states|u\.s\.|usa|america\w*|am[ée]ricain\w*|[ée]tats-unis|washington|texas|california|californie|new york|trump|biden|"
    r"canad\w*|qu[ée]bec\w*|mexi\w*|brazil\w*|br[ée]sil\w*|chile\w*|chili\w*|argentin\w*|colombi\w*|peru|p[ée]rou|"
    r"chin\w*|japan\w*|japon\w*|kore\w*|cor[ée]e\w*|india\w*|inde|indien\w*|pakistan\w*|bangladesh\w*|vietnam\w*|viet nam|indon[ée]si\w*|"
    r"philippin\w*|malaysia\w*|malaisie|thai\w*|australi\w*|new zealand|nouvelle-z[ée]lande|"
    r"saudi|saoudi\w*|arabie|russe\w*|moldav\w*|guin[ée]\w*|s[ée]n[ée]gal\w*|c[ôo]te d.ivoire|ivory coast|camero\w*|ghana\w*|emirat\w*|uae|qatar\w*|oman|kuwait|iran\w*|iraq\w*|irak\w*|isra[ëe]l\w*|egypt\w*|[ée]gypt\w*|morocc\w*|maroc\w*|"
    r"alg[ée]ri\w*|tunisi\w*|niger\w*|kenya\w*|south africa|afrique du sud|turk\w*|turqu\w*|turc|t[üu]rkiye|"
    r"russi\w*|ukrain\w*|norw\w*|norv[eè]g\w*|swed\w*|su[eè]de|su[ée]dois\w*|finland\w*|finlande|finnish|finlandais\w*|denmark|danish|danemark|danois\w*|"
    r"ireland|irish|irlande|irlandais\w*|poland|polish|pologne|polonais\w*|czech|tch[eè]qu\w*|slovak\w*|hungar\w*|hongr\w*|"
    r"romania\w*|roumani\w*|bulgari\w*|greece|greek|gr[eè]ce|grec\w*|portugal|portugu\w*|austria\w*|autrich\w*|"
    r"croati\w*|serbi\w*|slov[ée]ni\w*|baltic|baltique|eston\w*|latvi\w*|lithuan\w*|kazakh\w*|uzbek\w*|azerba\w*|singapo\w*|taiwan\w*)\b", re.I)
CS_PUBLISHER = {"FR": re.compile(r"^(CRE\b|Journal officiel|RTE( France)?$|SDES$|TotalEnergies Entreprises|Op[ée]ra [ÉE]nergie|Minist[eè]re |TED \(|Enedis|SER$|UFE$|AFIEG|UNIDEN|ANODE|FNCCR|"
                                 r"Observ.ER|GIMELEC|France Hydrog[eè]ne|SFEN|Enerplan|[ÉE]nergie Partag[ée]e|n[ée]gaWatt|Amorce$)"),
                "EU": re.compile(r"^(ACER|EUR-Lex|ENTSO|GIE$|European Commission|Commission europ)"),
                "CH": re.compile(r"^ElCom"), "DE": re.compile(r"^SMARD")}
_CS = {c: (re.compile(i, re.I), re.compile(s) if s else None) for c, (i, s) in CS_STRONG.items()}
# a feed's footer names the outlet (« The post … appeared first on Hydrogen Europe »); a Danish developer is called
# « European Energy »
_CS_BOILER = re.compile(r"(the post .{0,300}? appeared first on .*$|\bEuropean Energy(?= [a-z]+s\b))", re.I)
_CW = {c: re.compile(i, re.I) for c, i in CS_WEAK.items()}
_FR_WORDS = re.compile(r"\b(?:(?:le|la|les|des|du|de|un|une|et|est|à|en|sur|pour|dans|avec|qui|aux|au|ce|cette|ces|votre|vos|nos|leur|sont|selon|d[èe]s|par)\b|[dlj][’'](?=\w))", re.I)


def countries_strict(title, snippet="", source=""):
    """the countries an article is about (title + extract; see CS_STRONG), in a fixed order, EU last"""
    text = _CS_BOILER.sub('', f"{title or ''} · {snippet or ''}")
    found = {c for c, (ci, cs) in _CS.items() if ci.search(text) or (cs and cs.search(text))}
    found |= {c for c, rx in CS_PUBLISHER.items() if rx.search(source or "")}
    if not found - {"EU"} and not CS_ELSEWHERE.search(text):
        found |= {c for c, rx in _CW.items() if rx.search(text)}
        if not found - {"EU"} and len(_FR_WORDS.findall(text)) >= 2 and (
                CS_FR_PUBLIC.search(text) or ("EU" not in found and CS_FR_HOME.search(text))):
            found.add("FR")
    return [c for c in CS_STRONG if c in found]


def merged_strict(recs):
    """one story told by several outlets: the countries any of them names"""
    got = {c for r in recs for c in r.get("countries_strict") or []}
    return [c for c in CS_STRONG if c in got]


# the subjects shown on the News page, most telling first (an article about a CfD tender is « Régulation » before « Électricité »)
TOPIC_ORDER = ["regulation", "support", "renewables", "markets", "gas", "deal", "build", "geopolitics", "carbon", "power"]
# how much a category moves prices or the renewable business; readers' votes add to it (data/news_prefs.json)
CAT_W = {"geopolitics": 3.0, "support": 2.5, "regulation": 2.0, "deal": 2.0, "build": 1.5, "gas": 1.5, "renewables": 1.5, "markets": 1.0, "carbon": 1.0, "power": 0.5}
PREFS = Path(__file__).resolve().parent.parent / "data" / "news_prefs.json"
STOP = set("the a an of to in on for and with at by from is are was were be as its it this that new over after into more than les des une un du de la le et en au aux pour par sur dans avec est sont qui que plus son ses leur".split())


def words(t):
    return [w for w in re.findall(r"[a-zà-ÿ0-9]+", (t or "").lower()) if len(w) > 3 and w not in STOP]


def followed(cfg_db, limit=30):
    """the readers' keywords (public.news_keyword, « ★ Mots-clés »): each becomes a press search, so a subject a reader
    follows is looked for across the press, not only in the outlets read; only the words, no reader identity"""
    if not cfg_db:
        return []
    try:
        import psycopg
        with psycopg.connect(cfg_db, connect_timeout=15) as conn, conn.cursor() as cur:
            cur.execute("select lower(trim(keyword)), count(*) from public.news_keyword where length(trim(keyword)) >= 3 group by 1 order by 2 desc, 1 limit %s", (limit,))
            return [k for k, _ in cur.fetchall()]
    except Exception as e:
        print("  followed keywords not read:", str(e)[:160])
        return []


def learn_prefs(cfg_db):
    """readers' votes (public.news_vote) → weights of sources, categories and title words (no reader identity kept)"""
    if not cfg_db:
        return None
    try:
        import psycopg
        with psycopg.connect(cfg_db, connect_timeout=15) as conn, conn.cursor() as cur:
            cur.execute("select title, source, tags, vote from public.news_vote")
            rows = cur.fetchall()
    except Exception as e:
        print("  votes not read:", str(e)[:160])
        return None
    agg = {"sources": {}, "cats": {}, "words": {}}
    for title, source, tags, vote in rows:
        for key, vals in (("sources", [source or ""]), ("cats", list(tags or [])), ("words", set(words(title)))):
            for v in vals:
                a = agg[key].setdefault(v, [0, 0]); a[0] += vote; a[1] += 1
    prefs = {"updated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "votes": len(rows),
             "method": "weight = sum of votes ÷ (votes + 3), per source, category and title word (words seen in 2 votes or more, strongest 80)"}
    for key in ("sources", "cats"):
        prefs[key] = {k: round(a[0] / (a[1] + 3), 3) for k, a in agg[key].items() if k}
    wl = [(k, a[0] / (a[1] + 3)) for k, a in agg["words"].items() if a[1] >= 2]
    prefs["words"] = {k: round(w, 3) for k, w in sorted(wl, key=lambda x: -abs(x[1]))[:80]}
    PREFS.write_text(json.dumps(prefs, ensure_ascii=False, separators=(",", ":")))
    print(f"  {len(rows)} reader votes learnt")
    return prefs


# The major yearly publications of the sector. An article that names one is tagged "major": a strong boost, no penalty
# for a world-wide subject, and every article on it within a week becomes ONE story, led by the publisher's own page
# (the real report) when it was collected. "hint": the words of outlets that report on it without naming it
# (« l'AIE prévient »), counted only when an article naming it is in the same week. "pages": where the report itself
# lives ({y}: its year, {q}: its quarter); the first that answers becomes the story's "report_link". "href": the address
# of the report itself, looked for first in the articles on it (outlets link to the report they write about).
MAJOR = [
    {"key": "weo", "href": r"iea\.org/reports/world-energy-outlook-20\d\d", "pages": ["https://www.iea.org/reports/world-energy-outlook-{y}", "~https://www.iea.org/topics/world-energy-outlook"], "name": "World Energy Outlook (IEA)", "pub": r"iea\.org|international energy agency",
     "re": r"world energy outlook|\bweo ?20\d\d|perspectives [ée]nerg[ée]tiques mondiales", "hint": r"\b(aie|iea|agence internationale de l.[ée]nergie|international energy agency)\b.{0,80}\b(pr[ée]vient|pr[ée]dit|projette|anticipe|warns?|predicts?|projects?|says|rapport annuel|annual report|sc[ée]narios?)"},
    {"key": "iea-electricity", "href": r"iea\.org/reports/electricity-(20\d\d|mid-year-update)", "pages": ["https://www.iea.org/reports/electricity-{y}"], "name": "Electricity (IEA)", "pub": r"iea\.org|international energy agency",
     "re": r"\b(iea|aie)\b.{0,40}\belectricity (20\d\d|mid-year update)|electricity mid-year update"},
    {"key": "iea-renewables", "href": r"iea\.org/reports/renewables-20\d\d", "pages": ["https://www.iea.org/reports/renewables-{y}"], "name": "Renewables (IEA)", "pub": r"iea\.org|international energy agency",
     "re": r"\b(iea|aie)\b.{0,40}\b(renewables 20\d\d|renouvelables 20\d\d)|^renewables 20\d\d"},
    {"key": "iea-gas", "href": r"iea\.org/reports/gas-market-report", "pages": ["https://www.iea.org/reports/gas-market-report-q{q}-{y}"], "name": "Gas Market Report (IEA)", "pub": r"iea\.org|international energy agency", "re": r"gas market report"},
    {"key": "rte-bp", "href": r"rte-france\.com/[^\s\"'<>]*bilan-previsionnel", "pages": ["https://www.rte-france.com/analyses-tendances-et-prospectives/bilan-previsionnel"], "name": "Bilan prévisionnel (RTE)", "pub": r"rte-france|\brte\b", "re": r"bilan pr[ée]visionnel"},
    {"key": "rte-be", "href": r"rte-france\.com/[^\s\"'<>]*bilan-electrique", "pages": ["https://analysesetdonnees.rte-france.com/bilan-electrique-synthese", "https://www.rte-france.com/analyses-tendances-et-prospectives/bilan-electrique"], "name": "Bilan électrique (RTE)", "pub": r"rte-france|\brte\b", "re": r"bilan [ée]lectrique"},
    {"key": "cre-surv", "href": r"cre\.fr/[^\s\"'<>]*surveillance", "pages": ["https://www.cre.fr/documents/rapports-et-etudes.html"], "name": "Surveillance des marchés de gros (CRE)", "pub": r"cre\.fr|\bcre\b",
     "re": r"(rapport de )?surveillance (du fonctionnement )?des march[ée]s de gros|wholesale market monitoring"},
    {"key": "acer-mmr", "href": r"acer\.europa\.eu/[^\s\"'<>]*(monitoring|mmr|market-monitoring)", "pages": ["https://www.acer.europa.eu/monitoring/MMR"], "name": "Market Monitoring Report (ACER)", "pub": r"acer\.europa|\bacer\b", "re": r"\bacer\b.{0,60}market monitoring report|market monitoring report.{0,60}\bacer\b"},
    {"key": "eraa", "href": r"entsoe\.eu/[^\s\"'<>]*eraa", "pages": ["https://www.entsoe.eu/outlooks/eraa/"], "name": "ERAA (ENTSO-E)", "pub": r"entsoe|entso-e", "re": r"\beraa\b|european resource adequacy assessment"},
    {"key": "ember-eer", "href": r"ember-energy\.org/[^\s\"'<>]*(european|global)-electricity-review", "pages": ["https://ember-energy.org/latest-insights/european-electricity-review-{y}/", "https://ember-energy.org/latest-insights/global-electricity-review-{y}/"], "name": "European Electricity Review (Ember)", "pub": r"ember", "re": r"european electricity review|global electricity review"},
    {"key": "irena-weto", "href": r"irena\.org/[^\s\"'<>]*world-energy-transitions-outlook", "pages": ["~https://www.irena.org/Energy-Transition/Outlook"], "name": "World Energy Transitions Outlook (IRENA)", "pub": r"irena", "re": r"world energy transitions outlook"},
    {"key": "eurelectric", "href": r"eurelectric\.org/[^\s\"'<>]*power-barometer", "name": "Power Barometer (Eurelectric)", "pub": r"eurelectric", "re": r"power barometer"},
]


_page_ok = {}
_robots = {}


def robots_ok(url):
    """this fetcher may read the page (the site's robots.txt; RFC 9309: a missing file allows, a server error does not)"""
    import urllib.robotparser
    from urllib.parse import urlparse
    host = "{0.scheme}://{0.netloc}".format(urlparse(url))
    if host not in _robots:
        rp = urllib.robotparser.RobotFileParser()
        try:
            r = requests.get(host + "/robots.txt", headers=UA, timeout=10)
            rp.parse([] if 400 <= r.status_code < 500 else r.text.splitlines() if r.ok else ["User-agent: *", "Disallow: /"])
        except requests.RequestException:
            rp.parse(["User-agent: *", "Disallow: /"])
        _robots[host] = rp
    return _robots[host].can_fetch(UA["User-Agent"], url)


def report_from_articles(m, links, limit=6):
    """the report's own address, as the outlets writing about it link to it: their pages are read (robots.txt
    respected, paid outlets and Google News redirects skipped) and only the link to the report is kept"""
    if not m.get("href"):
        return None
    found = {}
    for u in [x for x in links if x and "news.google." not in x and not PAYWALL.search(x)][:limit]:
        try:
            if not robots_ok(u):
                continue
            h = requests.get(u, headers=UA, timeout=15).text[:800_000]
        except requests.RequestException:
            continue
        for href in re.findall(r'href="(https?://[^"#]+)"', h):
            if re.search(m["href"], href, re.I):
                href = html.unescape(href).split("?")[0].rstrip("/")
                found[href] = found.get(href, 0) + 1
    return max(found, key=lambda k: (found[k], -len(k))) if found else None   # the link most outlets give, the shortest on a tie


# servers that refused scripts (HTTP 403 even on robots.txt, checked 12 Dec. 2026: IEA, IRENA). Asked again on the
# owner's decision (12 Dec. 2026: block no source); a 403 answer is simply not used. Put a host here to stop asking it
REFUSE_SCRIPTS = set()


def report_page(m, when):
    """the publisher's page of the report: the first candidate (this year's, then last year's) that answers"""
    for y in (when.year, when.year - 1):
        for u in m.get("pages") or []:
            # "~": the publisher's stable page on the report (no year in it); its site refuses robots (403: IEA, IRENA),
            # which says the page is there; a year's own page must answer 200
            stable = u.startswith("~")
            u = u.lstrip("~").format(y=y, q=(when.month - 1) // 3 + 1)
            if urlparse(u).hostname in REFUSE_SCRIPTS:
                # a server that refuses scripts is not read: its stable page is linked without asking, a year's own
                # page is not checked
                _page_ok[u] = stable
            if u not in _page_ok:
                try:
                    r = requests.get(u, headers=UA, timeout=15, allow_redirects=True)
                    _page_ok[u] = r.status_code == 200 or (stable and r.status_code == 403)
                except Exception:
                    _page_ok[u] = False
            if _page_ok[u]:
                return u
    return None


def tag_major(out):
    """mark the articles on a major publication (rec["major"] = its key), before the scores are computed"""
    named = {}
    for rec in out:
        blob = (rec["title"] + " " + (rec.get("snippet") or "")).lower()
        for m in MAJOR:
            if re.search(m["re"], blob):
                rec["major"] = m["key"]
                named.setdefault(m["key"], []).append(datetime.fromisoformat(rec["date"]))
                break
    for rec in out:
        if rec.get("major"):
            continue
        blob = (rec["title"] + " " + (rec.get("snippet") or "")).lower()
        d = datetime.fromisoformat(rec["date"])
        for m in MAJOR:
            if m.get("hint") and m["key"] in named and re.search(m["hint"], blob) and any(abs((d - x).days) <= 7 for x in named[m["key"]]):
                rec["major"] = m["key"]
                break
    for rec in out:
        if rec.get("major"):
            rec["tags"] = list(dict.fromkeys(rec["tags"] + ["report", "major"]))


def group_major(out):
    """one story per major publication and week: the publisher's own page leads (the link to the real report), the
    outlets that reported on it go under other_sources"""
    by = {}
    for rec in out:
        if rec.get("major"):
            by.setdefault(rec["major"], []).append(rec)
    drop = set()
    for key, recs in by.items():
        m = next(x for x in MAJOR if x["key"] == key)
        recs.sort(key=lambda r: r["date"])
        while recs:                     # the articles of one week around the first one form one story
            first = datetime.fromisoformat(recs[0]["date"])
            week = [r for r in recs if (datetime.fromisoformat(r["date"]) - first).days <= 7]
            recs = [r for r in recs if r not in week]
            own = [r for r in week if re.search(m["pub"], (r["source"] + " " + r["link"]).lower())]
            primary = max(own or week, key=lambda r: (len(r.get("snippet") or "") > 40, r["impact"], r["date"]))
            others = [r for r in week if r is not primary]
            primary["report_name"] = m["name"]
            if primary in own and "news.google." not in primary["link"]:
                primary["report_link"] = primary["link"]     # the publisher's own page: the report itself
            else:
                links = [r["link"] for r in week] + [o["link"] for r in week for o in r.get("other_sources") or []]
                primary["report_link"] = report_from_articles(m, links) or report_page(m, datetime.fromisoformat(primary["date"]))
            if not others:
                continue
            if len(primary.get("snippet") or "") < 40:      # the publisher's page often comes without an extract
                best = max(others, key=lambda r: len(r.get("snippet") or ""))
                primary["snippet"] = best.get("snippet") or primary.get("snippet") or ""
            primary["tags"] = list(dict.fromkeys(primary["tags"] + [t for r in others for t in r["tags"]]))
            primary["topics"] = sorted(set(primary.get("topics") or []) | {t for r in others for t in r.get("topics") or []}, key=TOPIC_ORDER.index)
            primary["countries"] = list(dict.fromkeys(primary["countries"] + [c for r in others for c in r["countries"]]))
            primary["countries_strict"] = merged_strict([primary] + others)
            seen = {primary["link"]}
            os_ = []
            for r in others:
                for o in [_other(r)] + list(r.get("other_sources") or []):
                    if o["link"] not in seen:
                        seen.add(o["link"]); os_.append(o)
                drop.add(id(r))
            primary["other_sources"] = list(primary.get("other_sources") or []) + [o for o in os_ if o["link"] not in {x["link"] for x in primary.get("other_sources") or []}]
            primary["impact"] = round(max(r["impact"] for r in week) + 0.9 * math.log2(1 + len(primary["other_sources"])), 2)
    return [r for r in out if id(r) not in drop]


# a followed keyword is searched with energy words, and an article is kept only when it or its outlet is about energy
ENERGY_Q = "énergie OR électricité OR électrique OR photovoltaïque OR solaire OR éolien OR CRE OR gaz OR tarif OR raccordement"
ENERGY_OUTLET = r"green|watt|power|renew|environ|[ée]nergi|energy|solar|solaire|wind|[ée]olien|\bgaz\b|[ée]lectri|smartgrid|montel|contexte"
ENERGY_RE = r"[ée]nergi|[ée]lectri|photovolta|solaire|[ée]olien|\bcre\b|\bgaz\b|tarif|raccordement|\brte\b|enedis|nucl[ée]aire|hydro|batter|stockage|ppa\b|\bppe\b|biom[ée]thane|r[ée]seau"
# what makes a followed keyword's article off-topic even with an energy word in it (the owner, 14 Dec. 2026: a bank card's
# « tarifs » and electric cars' crash tests reached the newsletter through the followed « Crédit Agricole »): bank
# products, cars and consumer tech; and the generic words alone (tarif, réseau, stockage, électrique) no longer suffice
ENERGY_STRICT_RE = (r"[ée]nergie|[ée]lectricit[ée]|photovolta|solaire|[ée]olien|\bcre\b|\bgaz\b|tarifs? (d.achat|r[ée]glement|de l.[ée]lectricit|du gaz|bleu|d.utilisation)|turpe|"
                    r"raccordement|\brte\b|enedis|nucl[ée]aire|hydro[ée]lectri|stockage (d.[ée]nergie|d.[ée]lectricit|par batteries)|"
                    r"\bppa\b|\bppe\b|biom[ée]thane|r[ée]seau ([ée]lectrique|de transport|de distribution|de chaleur)|centrale")
OFF_TOPIC_RE = r"carte (bancaire|mastercard|visa)|\bcr[ée]dit (immobilier|conso)|livret|\bsuv\b|voiture|crash.test|euro ncap|berline|smartphone|assurance (auto|habitation)"

def load_prefs():
    try:
        return json.loads(PREFS.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def impact(rec, prefs):
    """market impact score of an article: its categories, plus what readers liked or not"""
    tags = rec["tags"]
    ws = sorted((CAT_W[t] for t in tags if t in CAT_W), reverse=True)
    s = (ws[0] + 0.5 * sum(ws[1:])) if ws else 0.0          # the strongest category, the others at half weight
    if "official" in tags:
        s += 1.0                                   # an energy text in the Journal officiel, EUR-Lex or from the CRE: on topic by construction
    elif not any(t in tags for t in ("power", "gas", "carbon", "markets", "geopolitics")):
        s -= 1.5                                   # off-topic for an energy market reader
    if rec.get("major"):
        s += 4.0                                   # a major yearly publication of the sector (MAJOR): not to be missed
    cs = rec.get("countries", [])
    s += 1.0 if rec.get("major") and not cs else 1.5 if "FR" in cs else 1.0 if any(c in cs for c in ("EU", "DE", "BE", "ES", "NL", "IT", "UK")) else (0 if "geopolitics" in tags else -1.0)   # the European market first
    s += 2.0 * prefs.get("sources", {}).get(rec["source"], 0)
    s += sum(prefs.get("cats", {}).get(t, 0) for t in tags)
    s += max(-3.0, min(3.0, sum(prefs.get("words", {}).get(w, 0) for w in set(words(rec["title"])))))
    return round(s, 2)


def text_of(el):
    return "".join(el.itertext()).strip() if el is not None else ""


def clean(s, limit=None):
    s = html.unescape(re.sub(r"<[^>]+>", " ", s or ""))
    s = re.sub(r"\s+", " ", s).strip()
    if limit and len(s) > limit:
        s = s[:limit].rsplit(" ", 1)[0] + "…"
    return s


def parse_date(s):
    if not s:
        return None
    s = s.strip()
    try:
        d = parsedate_to_datetime(s)
    except (TypeError, ValueError):
        try:
            d = datetime.fromisoformat(s.replace("Z", "+00:00"))
        except ValueError:
            # Drupal feeds (ACER): "Fri, 11/20/2026 - 15:03", month first, Brussels time
            m = re.search(r"(\d{1,2})/(\d{1,2})/(\d{4})(?:\s*-\s*(\d{1,2}):(\d{2}))?", s)
            if not m:
                return None
            from zoneinfo import ZoneInfo
            mo, dd, y, hh, mi = (int(x) if x else 0 for x in m.groups())
            d = datetime(y, mo, dd, hh, mi, tzinfo=ZoneInfo("Europe/Brussels"))
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.astimezone(timezone.utc)


def local(tag):
    return tag.rsplit("}", 1)[-1]


def parse_feed(xml_bytes):
    root = ET.fromstring(xml_bytes)
    items = []
    for el in root.iter():
        name = local(el.tag)
        if name not in ("item", "entry"):
            continue
        f = {local(c.tag): c for c in el}
        link = ""
        if "link" in f:
            link = f["link"].get("href") or text_of(f["link"])
        for c in el:
            if local(c.tag) == "link" and c.get("rel", "alternate") == "alternate" and c.get("href"):
                link = c.get("href")
                break
        date = None
        for k in ("pubDate", "published", "updated", "date"):
            if k in f:
                date = parse_date(text_of(f[k]))
                if date:
                    break
        summary = text_of(f.get("description")) or text_of(f.get("summary")) or text_of(f.get("encoded"))
        items.append({"title": clean(text_of(f.get("title")), 220), "link": link.strip(),
                      "date": date, "snippet": clean(summary, 240)})
    return items


BROWSER_UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
              "Accept": "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/html;q=0.8"}


def read_feed(url, r):
    """A feed; when the address gives a web page instead: the feed the page announces (<link rel="alternate">),
    else one more try as a browser (some sites serve a bot check to automated readers)."""
    try:
        return parse_feed(r.content)
    except ET.ParseError:
        page = r.content.decode("utf-8", "ignore")
        if "<html" not in page[:2000].lower():
            raise
    m = re.search(r'<link[^>]+type="application/(?:rss|atom)\+xml"[^>]*>', page, re.I)
    href = re.search(r'href="([^"]+)"', m.group(0)) if m else None
    if href:
        r2 = requests.get(urljoin(url, html.unescape(href.group(1))), headers=UA, timeout=25)
        r2.raise_for_status()
        return parse_feed(r2.content)
    r3 = requests.get(url, headers=BROWSER_UA, timeout=25)
    r3.raise_for_status()
    try:
        return parse_feed(r3.content)
    except ET.ParseError:
        raise ValueError("the address gives a web page, not a feed (or a bot check for automated readers)")


def _cre_cards(content):
    """the cards of a CRE listing: link, title, labels and the dates printed under each (« Date du document »,
    « Date de mise en ligne » or « Mis à jour »)"""
    s = content.decode("utf-8", "ignore") if isinstance(content, bytes) else content
    cards = []
    for blk in s.split('data-document-url="')[1:]:
        url = blk.split('"', 1)[0]
        t = re.search(r"<h3[^>]*>\s*<a[^>]*>(.*?)</a>", blk, re.S)
        if not t:
            continue
        times = {}
        for label, when in re.findall(r"([^<>]{0,80})<time datetime=\"([^\"]+)\"", blk):
            label = clean(label).lower()
            key = "online" if "en ligne" in label else "updated" if "mis à jour" in label else "doc"
            times.setdefault(key, parse_date(when))
        cards.append({"title": clean(t.group(1), 220), "link": urljoin("https://www.cre.fr/", url),
                      "labels": [clean(x) for x in re.findall(r'<span class="label[^"]*">([^<]*)</span>', blk)], "times": times})
    return cards


def _cre_date(times):
    """the day a CRE document reached the site: its « mise en ligne », unless it is a document of long ago moved to the
    new site (2024 reports put online again in Nov. 2026). A délibération goes online one to three weeks after its vote:
    dated by its vote, the CRE's opinion on the PPE3 « neutre » tender (voted 5 Nov., online 16 Nov. 2026) came in
    eleven days old, below the day's news"""
    doc, online = times.get("doc"), times.get("online")
    if online and (not doc or online - doc <= timedelta(days=31)):
        return online
    return doc or online


def read_cre(content):
    """CRE news listing (no RSS): title, link and publication time of each card."""
    return [{"title": c["title"], "link": c["link"], "date": _cre_date(c["times"]), "snippet": ""} for c in _cre_cards(content)]


def read_cre_consultations(content):
    """CRE consultations publiques listing (no RSS): title, link, status label and publication time of each card."""
    return [{"title": c["title"], "link": c["link"], "date": _cre_date(c["times"]), "snippet": clean((c["labels"] or [""])[0], 60)}
            for c in _cre_cards(content)]


# CRE tenders (« Appels d'offres »): one page per tender, which the CRE completes period after period (cahier des charges
# and its changes, the notice in the EU Official Journal, questions and answers, results). The listing gives the day a
# tender page was created and the day it was last changed; a page changed in the last days is opened (one or two pages a
# day; robots.txt allows /documents/, the sorted or paged listing is not read: « Disallow: /*?tx_solr* ») and each dated
# line of those days becomes an item. The owner expected the PPE3 « neutre » tender (1.5 GW, Nov. 2026) the day it came out
CRE_TENDER_DAYS = 10
_CRE_DMY = r"(\d{2})/(\d{2})/(\d{4})"
_CRE_DATED = re.compile(r"^(?:MAJ\s+)?" + _CRE_DMY + r"(?:\s*\(maj\))?\s*[:\-–]?\s*(.*)$", re.I)   # « 24/09/2026 : Un cahier des charges modificatif… », « MAJ 02/12/2026 - »
_CRE_PUBLISHED = re.compile(r"\b(?:publiée?s?|rendues? publiques?|mise? en ligne)\s+le\s+" + _CRE_DMY, re.I)   # « Avis … au JOUE, publié le 06/10/2026 »
_CRE_NOT_NEWS = re.compile(r"page mise à jour|date limite|d.ici le|fixée? au|à compter du|date du document|date de mise en ligne", re.I)


def _paris_noon(y, m, d):
    from zoneinfo import ZoneInfo
    return datetime(int(y), int(m), int(d), 12, tzinfo=ZoneInfo("Europe/Paris")).astimezone(timezone.utc)


def cre_tender_updates(page, since):
    """the dated lines of a CRE tender page from the day `since` on: {"YYYY-MM-DD": [what was published that day]}"""
    s = page.decode("utf-8", "ignore") if isinstance(page, bytes) else page
    a, b = s.find("<main"), s.find("</main>")
    body = re.sub(r"<(script|style)\b.*?</\1>", " ", s[max(a, 0): b if b > a else len(s)], flags=re.S)
    lines = [ln for ln in (clean(x) for x in re.split(r"<[^>]+>", body)) if ln]
    found = {}
    for i, ln in enumerate(lines):
        if _CRE_NOT_NEWS.search(ln):
            continue
        day, text = None, ""
        m = _CRE_DATED.match(ln)
        if m:
            day, text = (m.group(3), m.group(2), m.group(1)), m.group(4).strip(" -–:")
            if len(text) < 12 and i + 1 < len(lines) and not re.match(_CRE_DMY, lines[i + 1]):
                text = (text + " " + lines[i + 1]).strip(" -–:")      # the date on its own line, what changed on the next
        elif _CRE_PUBLISHED.search(ln):
            m = _CRE_PUBLISHED.search(ln)
            day, text = (m.group(3), m.group(2), m.group(1)), ln
        else:
            m = re.search(r"délibération du " + FR_DATE, ln, re.I)     # the results: « délibération du 15 octobre 2026 relative à la … période »
            if m and m.group(3):
                day, text = (m.group(3), FR_MONTHS[m.group(2).lower()], m.group(1)), ln
        if not day or not text:
            continue
        try:
            when = _paris_noon(*day)
        except ValueError:
            continue
        if when.date() >= since.date():
            texts = found.setdefault(when.date().isoformat(), [])
            if text not in texts:
                texts.append(text)
    return found


def _tender_short(title):
    """« Appel d'offres portant sur la réalisation et l'exploitation d'Installations de production d'électricité à partir de
    l'énergie solaire … » → « Appel d'offres à partir de l'énergie solaire … »: the subject, without the words they all share"""
    return re.sub(r"\s*portant sur la réalisation et l.exploitation d.[iI]nstallations de production (?:d.électricité\s*)?", " ", title).strip()


def read_cre_tenders(content, fetch=None, now=None):
    """CRE tenders listing (no RSS): each tender page on the day it was created, and what was added to a page changed in
    the last days (its dated lines: cahier des charges, period opened, EU notice, questions and answers, results)"""
    now = now or datetime.now(timezone.utc)
    fetch = fetch or (lambda u: requests.get(u, headers=UA, timeout=25).content if robots_ok(u) else b"")
    since = now - timedelta(days=CRE_TENDER_DAYS)
    today = now.date().isoformat()
    out = []
    for c in _cre_cards(content):
        doc, upd = c["times"].get("doc") or c["times"].get("online"), c["times"].get("updated")
        snippet = " · ".join(x for x in c["labels"] if x)
        out.append({"title": c["title"], "link": c["link"], "date": doc or upd, "snippet": snippet})
        # opened: changed in the last days, after the day it was created (offshore tenders only show « Mis à jour »)
        if not (upd and since <= upd <= now + timedelta(hours=1) and (not doc or upd - doc > timedelta(hours=12))):
            continue
        try:
            found = {k: v for k, v in cre_tender_updates(fetch(c["link"]), since).items() if k <= today}
        except requests.RequestException:
            found = {}
        if not found and doc:      # changed, but nothing dated on the page: the tender, on the day of the change
            out.append({"title": c["title"], "link": c["link"] + "#maj-" + upd.date().isoformat(), "date": upd, "snippet": snippet})
        for day, texts in found.items():
            when = upd if upd.date().isoformat() == day else _paris_noon(*day.split("-"))
            out.append({"title": clean(_tender_short(c["title"]) + " : " + " ; ".join(texts), 220),
                        "link": c["link"] + "#maj-" + day, "date": when, "snippet": clean(" ; ".join(texts) + " · " + snippet, 400)})
    return out


READERS = {"cre": read_cre, "cre_consultations": read_cre_consultations, "cre_tenders": read_cre_tenders}


# ---- French Parliament: the adopted amendments on energy (the owner, 9 Dec. 2026) --------------------------------------
# The Senate publishes the whole set of amendments of a text on one page (« jeu complet », 46 MB for the PLF 2027:
# both parts, about 6,000 amendments, each with its fate, authors, article, the commission's and the government's
# opinions, the « dispositif » and the « objet »), with no ETag nor Last-Modified. The news job runs every hour, so each
# followed text (config/news_sources.json › pages › « Parlement », « texts ») is read at most once a Paris day, at the
# first run of the day (05:40, before the morning brief: the evening's votes are in). robots.txt allows /amendements/.
# The amendments kept (adopted, and about energy) are remembered in data/news_parliament_seen.json with the day the
# reader first saw them adopted: that is their date, never earlier, and the hourly runs in between give them again from
# that file. The first read of a text finds its whole backlog (the PLF 2027 first part was voted on 9 Dec. 2026): those
# are dated at that run too, but marked « backlog »; only the PARL_BACKLOG highest numbers (the last examined) of each
# text go to the feed, the rest stay in the state file, so a new text never floods the latest news.
# The Assemblée nationale: see PARLIAMENT_AN below.
PARLIAMENT_STATE = Path("data/news_parliament_seen.json")
PARLIAMENT_BACKLOG = 10
PARLIAMENT_KEEP_DAYS = 120          # an amendment leaves the state file four months after it was seen (the text is law by then)
# energy, strictly: on the dispositif (its tables of credits left out: they list every programme, « Sûreté nucléaire »
# included) and the first 1,500 characters of the objet. Words alone that are too broad are not in it: « énergie »
# (rénovation énergétique, éco-PTZ), « solaire » (« protections solaires » of the summer-comfort works), « centrale »
# (administrations centrales), « capacité », « IFER » (also telecoms) or « électrique » (vehicles)
PARL_ENERGY = re.compile(
    r"électricité|photovolta|(?:énergie|panneaux?|installations?|centrales?|parcs?|production) solaires?|éolien|"
    r"nucléaire|(?-i:\bEDF\b)|Électricité de France|(?-i:\bCRE\b)|Commission de régulation de l.énergie|gaz naturels?|"
    r"biométhane|biogaz|(?<!sulfure d.)hydrogène(?! sulfuré)|autoconsommation|(?-i:\bCSPE\b)|charges? de service public de l.énergie|(?-i:\bARENH\b)|"
    r"(?-i:\bVNU\b)|versement nucléaire universel|réseaux? publics? de (?:transport|distribution)|obligation d.achat|"
    r"tarifs? d.achat|complément de rémunération|(?-i:\bS ?(?:06|10|21)\b)|stockage d.(?:électricité|énergie)|"
    r"hydroélectri|redevance hydraulique|concessions? hydrauliques?|mécanisme de capacité|garanties? de capacité|"
    r"imposition forfaitaire sur les entreprises de réseaux.{0,120}(?:centrale|installation|production)|"
    r"(?-i:\bIFER\b).{0,120}(?:centrale|installation|production)", re.I | re.S)
# an energy word in passing: the objet's subject is elsewhere (each one met in the PLF 2027 set: the ONF and the
# forest communes, nitrous oxide, Île-de-France Mobilités, the chambers of commerce, the overseas investment credits,
# the zero-rate loans and the mortgage-free loans for housing works, the airports' security tax)
PARL_NOISE = re.compile(
    r"office national des forêts|\bONF\b|protoxyde d.azote|île-de-france mobilités|\bIDFM\b|chambres? de commerce|"
    r"\bCCI\b|investissements? (?:productifs? )?(?:dans les|en) outre-mer|prêt à taux zéro|\bPTZ\b|éco-PTZ|"
    r"sûreté aéroportuaire|taxe d.aéroport", re.I)
_PARL_FIELD = {k: re.compile(r"<!-- debut_%s -->(.*?)<!-- fin_%s -->" % (k, k), re.S) for k in
               ("sort", "avis_commission", "avis_gouvernement", "signataires", "aunomde", "subdivision", "sous_subdivision", "dispositif", "objet")}


def _parl_text(s):
    """the text of an HTML fragment, paragraphs kept apart by a space"""
    import unicodedata
    # NFC: some objets are typed with decomposed accents (« hydroélectriques » as e + U+0301), which no regex finds
    return unicodedata.normalize("NFC", clean(re.sub(r"</p>|<br\s*/?>", " ", s or "")))


def senate_amendments(page, base):
    """the amendments of a Senate « jeu complet » page: [{num, status, authors, article, avis_commission,
    avis_gouvernement, objet, dispositif, link}] (base: the page's folder, for each amendment's own page)"""
    s = page.decode("utf-8", "ignore") if isinstance(page, bytes) else page
    out = []
    for blk in s.split('<div id="contenu"')[1:]:
        num = re.search(r"<!-- numero_amdt_sans_rect=(\S+) -->", blk)
        if not num:
            continue
        f = {k: (rx.search(blk).group(1) if rx.search(blk) else "") for k, rx in _PARL_FIELD.items()}
        disp = re.sub(r"<table\b.*?</table>", " ", f["dispositif"], flags=re.S)     # the credits' tables
        out.append({"num": num.group(1), "status": _parl_text(f["sort"]), "authors": _parl_text(f["signataires"]),
                    "on_behalf": _parl_text(f["aunomde"]),
                    "article": " ".join(x for x in (_parl_text(f["subdivision"]), _parl_text(f["sous_subdivision"])) if x),
                    "avis_commission": _parl_text(f["avis_commission"]), "avis_gouvernement": _parl_text(f["avis_gouvernement"]),
                    "objet": _parl_text(f["objet"]), "dispositif": _parl_text(disp),
                    "link": urljoin(base, "Amdt_" + num.group(1) + ".html")})
    return out


# the names of budget programmes and of the nuclear safety authority, a power bill as a proof of address: a credits
# amendment takes its money from « l'action 15 « Charges nucléaires de long terme… » » to pay teachers (II-2469), funds the
# ASNR's lease (II-996); the PLFSS's health cover after a stay abroad asks for « des factures d'un fournisseur d'électricité »
PARL_NAMES = re.compile(r"(?:programmes?|actions?)\s+(?:n°\s*)?\d+\s*«[^»]{0,160}»|autorité de sûreté (?:du )?nucléaire(?: et de radioprotection)?|"
                        r"factures? d.(?:un |son )?fournisseur d.électricité|"
                        r"sûreté nucléaire et (?:de )?radioprotection", re.I)


def parl_energy(a):
    """an amendment about energy: an energy word in its dispositif or at the head of its objet, and not only in passing"""
    head = a["objet"][:1500]
    if not PARL_ENERGY.search(PARL_NAMES.sub(" ", a["dispositif"] + " " + head)):
        return False
    return not PARL_NOISE.search(a["objet"][:400])


def parl_article(article):
    """« ARTICLE ADDITIONNEL APRÈS ARTICLE 19 » → « après l'article 19 », « ARTICLE 9 » → « article 9 »"""
    t = article.lower() if article.isupper() else article     # « Article 58 (crédits de la mission) État B » stays as written
    m = re.match(r"article additionnel (avant|après) (?:l.)?article (.+)", t, re.I)
    if m:
        return f"{m.group(1).lower()} l'article {m.group(2)}"
    return t[:1].lower() + t[1:]


_PARL_ADV = r"(?:(?:donc|ainsi|notamment|également|aussi|simplement|en conséquence)\s+)?"
# « Le présent amendement vise (donc) à supprimer… » → « Supprimer… »; « Cet amendement supprime… » → « Supprime… »
_PARL_VERB = re.compile(r"(?:(?:le présent|cet|ce|l.)\s*(?:sous-)?amendement\b[^.]{0,90}?\s(?:"
                        r"(?:vise|tend|vient)\s+" + _PARL_ADV + r"(?:à|a)\s+|(?:a pour (?:objet|objectif|but)|propose|permet|se propose)\s+" + _PARL_ADV + r"(?:de|d’|d')\s*|"
                        r"(?=(?:prévoit|supprime|crée|instaure|ouvre|étend|précise|rétablit|modifie|complète|porte|abaisse|relève|réduit|augmente|minore|majore|corrige|exclut|ajoute)\b))|"
                        r"l.objet (?:de cet|du présent|de ce) (?:sous-)?amendement est (?:de|d’|d'))\s*", re.I)
_ABBREV = re.compile(r"(?:\b[A-Z]|\bart|\bn°|\bp|\bM|\bMM|\bal|\bcf)\.$")


def _sentences(t, n):
    parts = re.split(r"(?<=[.!?…])\s+(?=[A-ZÀÂÉÈÊÎÔÙÇ«])", t.strip())
    return " ".join(parts[:n]).strip()


def parl_subject(a, limit=110):
    """the amendment's subject in a few words, without AI: what its objet says it does (« Le présent amendement vise à
    supprimer la majoration de l'IFER… » → « Supprimer la majoration de l'IFER… »), cut at its first clause; else the
    objet's first sentence; else the article"""
    obj = a["objet"]
    m = _PARL_VERB.search(obj)
    t = obj[m.end():] if m else _sentences(obj, 1)
    for m in re.finditer(r"[.;:](?=\s)", t):         # the first sentence end that is not « L. 312-17 » nor « art. 5 »
        if not _ABBREV.search(t[:m.end()]):
            t = t[:m.start()]
            break
    t = t.rstrip(".;: ")
    if len(t) > limit:
        cut = min([i for i in (t.find(x, 70) for x in (" afin ", ", ", " en vue ", " dans le cadre ")) if 0 < i <= limit] or [0])
        t = t[:cut] if cut else clean(t, limit).rstrip("…") + "…"
    t = t.strip() or parl_article(a["article"])
    # « Supprimer cette majoration », « Le supprimer »: what « cette », « le » is, from the objet's head
    if m and len(t) < 50 and re.search(r"^(?:le|la|les|l’|l')\s*\w+$|\b(?:cette|ces|cet|ce)\b", t, re.I):
        head = re.split(r"(?<=[.;:])\s", obj, 1)[0].rstrip(".;: ")
        if head and not head.lower().startswith(t.lower()[:20]):
            t = clean(head, max(40, limit - len(t) - 3)) + " → " + t[:1].lower() + t[1:]
    return t[:1].upper() + t[1:]


def parl_item(a, chamber, label):
    """an adopted amendment as a news item: its number and subject in the title; the objet's first two sentences, its
    fate, the commission's and the government's opinions and the article it targets in the extract"""
    opin = lambda x: x.lower().strip() or "—"  # noqa: E731
    snippet = " · ".join(x for x in (
        clean(_sentences(a["objet"], 2), 420), a["status"],
        "avis commission : " + opin(a["avis_commission"]), "avis gouvernement : " + opin(a["avis_gouvernement"]),
        parl_article(a["article"]), label) if x)
    return {"title": clean(f"Amendement {a['status'].lower()} {a['num']} · {parl_subject(a)}", 220), "link": a["link"],
            "snippet": snippet, "chamber": chamber, "text": label, "num": a["num"], "status": a["status"],
            "article": parl_article(a["article"]), "authors": a["authors"], "avis_commission": a["avis_commission"],
            "avis_gouvernement": a["avis_gouvernement"]}


def _num_key(num):
    """I-2631 → (1, 2631): the order of examination within a text, roughly"""
    m = re.match(r"([A-Z]*)-?(\d+)", num)
    return ({"I": 1, "II": 2}.get(m.group(1), 0), int(m.group(2))) if m else (0, 0)


def read_parliament(src, now=None, fetch=None, state_path=None):
    """the adopted amendments on energy of the followed texts (config: « texts »: [{chamber, url, label}]); each page
    read at most once a Paris day, the amendments kept remembered with the day they were first seen adopted"""
    from zoneinfo import ZoneInfo
    now = now or datetime.now(timezone.utc)
    state_path = Path(state_path or PARLIAMENT_STATE)
    def get(u):
        if not robots_ok(u):
            return b""
        r = requests.get(u, headers=UA, timeout=120)
        r.raise_for_status()
        return r.content
    fetch = fetch or get
    today = now.astimezone(ZoneInfo("Europe/Paris")).date().isoformat()
    try:
        state = json.loads(state_path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        state = {}
    texts, seen = state.setdefault("texts", {}), state.setdefault("amendments", {})
    changed = False
    for t in src.get("texts") or []:
        url, chamber, label = t["url"], t.get("chamber", "Sénat"), t.get("label", "")
        st = texts.get(url) or {}
        if st.get("read") == today:
            continue
        first = not st.get("read")
        try:
            page = fetch(url)
        except requests.RequestException as e:
            st["error"] = str(e)[:120]
            texts[url] = st
            changed = True
            continue
        amdts = senate_amendments(page, url.rsplit("/", 1)[0] + "/") if page else []
        kept = [a for a in amdts if a["status"].lower().startswith("adopt") and parl_energy(a)]
        for a in kept:
            rec = parl_item(a, chamber, label)
            old = seen.get(a["link"])
            rec["seen"] = old["seen"] if old else now.isoformat(timespec="seconds")
            rec["backlog"] = old.get("backlog", False) if old else first
            seen[a["link"]] = rec
        texts[url] = {"read": today, "label": label, "amendments": len(amdts),
                      "adopted": sum(a["status"].lower().startswith("adopt") for a in amdts), "energy": len(kept)}
        changed = True
    # forget what was seen long ago, and texts no longer followed
    old = (now - timedelta(days=PARLIAMENT_KEEP_DAYS)).isoformat(timespec="seconds")
    for k in [k for k, v in seen.items() if v.get("seen", "") < old]:
        del seen[k]
        changed = True
    if changed:
        state_path.parent.mkdir(parents=True, exist_ok=True)
        state_path.write_text(json.dumps(state, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    items, backlog = [], {}
    for rec in seen.values():
        if rec.get("backlog"):
            backlog.setdefault(rec.get("text"), []).append(rec)
        else:
            items.append(rec)
    for recs in backlog.values():
        items += sorted(recs, key=lambda r: _num_key(r["num"]), reverse=True)[:PARLIAMENT_BACKLOG]
    out = []
    for rec in items:
        extra = {"parliament": {k: rec[k] for k in ("chamber", "text", "num", "status", "article", "authors", "avis_commission", "avis_gouvernement")},
                 "official": True, "countries_strict": ["FR"]}
        if rec.get("backlog"):
            extra["backlog"] = True
        out.append({"title": rec["title"], "link": rec["link"], "snippet": rec["snippet"], "date": datetime.fromisoformat(rec["seen"]),
                    "domain": rec["chamber"], "extra": extra})
    return out


# The Assemblée nationale (17th legislature): its open data (data.assemblee-nationale.fr › Travaux parlementaires ›
# Amendements, Licence Ouverte) is one zip of every amendment of the legislature (Amendements.json.zip, 384 MB on 9 Dec.
# 2026, rebuilt each night, with an ETag and a Last-Modified; no robots.txt), one JSON file per amendment with its fate
# (« sort »), authors, article, dispositif and « exposé sommaire ». A conditional read once a night would fit these rules,
# but not the news job (hourly, 30 minutes at most, 7 GB runner disk): it needs its own nightly job that streams the zip,
# keeps the followed texts' adopted amendments (by « texteLegislatifRef ») and writes them into the same state file with
# chamber « Assemblée nationale » (parl_item and the filter above apply as they are). Not needed for the PLF and PLFSS
# 2027 now: the Assemblée's reading ended before the Senate's, its amendments are in the text the Senate examines; the
# Assemblée comes back at the CMP and the new reading.
PARLIAMENT_AN = "https://data.assemblee-nationale.fr/travaux-parlementaires/amendements/tous-les-amendements"
READERS["parliament"] = read_parliament       # its own pages (« texts »): main() calls it with the source, not a page


def gnews(q, lang="fr"):
    """Press search over the last 7 days (Google News RSS: titles and links only, no article text is kept)."""
    loc = {"fr": dict(hl="fr", gl="FR", ceid="FR:fr"), "en": dict(hl="en-GB", gl="GB", ceid="GB:en")}[lang]
    for wait in (0, 20, 45):     # Google throttles bursts: wait and try again
        time.sleep(wait)
        r = requests.get(GNEWS, params=dict(q=q + " when:7d", **loc), headers=UA, timeout=25)
        if r.status_code != 429:
            break
    r.raise_for_status()
    items = []
    for el in ET.fromstring(r.content).iter("item"):
        src = el.find("source")
        name = (src.text or "").strip() if src is not None else ""
        if name.startswith("http"):   # some outlets have no name in the feed: their site instead
            name = urlparse(name).netloc.removeprefix("www.")
        title = clean(el.findtext("title"), 300)
        if name and title.endswith(" - " + name):      # Google appends " - Outlet" to every title
            title = title[: -len(name) - 3]
        site = urlparse((src.get("url") or "") if src is not None else "").netloc.removeprefix("www.")
        items.append({"title": clean(title, 220), "link": (el.findtext("link") or "").strip(), "date": parse_date(el.findtext("pubDate")),
                      "snippet": "", "domain": name or "Google News", "site": site})
    return items


# The press searches (the owner, 12 Dec. 2026): Google News for now, an alternative alongside (scripts/fetch_news_alt.py:
# the GDELT DOC API and outlets' feeds, data/news_alt.json), measured against it each run (scripts/news_compare.py →
# data/news_compare.json, Data status). config/news_sources.json › press_search chooses what the site shows:
#   "google" (default): Google News feeds the site; the alternative is only measured;
#   "alt": the alternative feeds the site; Google News still runs, as a challenger, only for the comparison;
#   "both": both feed the site (the same article twice is kept once).
# Every Google News answer (not only the PER_SEARCH articles the site keeps) goes into data/news_gn.json, the last 7
# days with the time each was first captured: the challenger's side of the comparison. No Google link is kept there.
PRESS_MODES = ("google", "alt", "both")
GN_POOL = Path("data/news_gn.json")
ALT_FILE = Path("data/news_alt.json")
POOL_DAYS = 7


def press_mode(cfg):
    m = str(cfg.get("press_search") or "google").strip().lower()
    return m if m in PRESS_MODES else "google"


def _search_src(s):
    return {"name": "Search", "cls": "search", "tags": s.get("tags", []) + ["watch"], "require": s.get("require")}


FOLLOW_SRC = {"name": "Search", "cls": "search", "tags": ["watch", "follow"], "require_text": ENERGY_STRICT_RE, "reject_text": OFF_TOPIC_RE}


def alt_answers(path=ALT_FILE):
    """the alternative's articles of each search (data/news_alt.json), as a press search returns them"""
    try:
        items = json.loads(path.read_text(encoding="utf-8")).get("items") or []
    except (OSError, ValueError, AttributeError):
        return {}
    by_q = {}
    for r in items:
        d = parse_date(r.get("date"))
        if not (isinstance(r, dict) and r.get("query") and r.get("title") and d):
            continue
        it = {"title": r["title"], "link": r.get("link") or "", "date": d, "snippet": r.get("snippet") or "", "domain": r.get("source") or "",
              "site": r.get("site") or "", "extra": {"via": r.get("via") or "alt"} | ({"noai": True} if r.get("noai") else {})}
        by_q.setdefault(r["query"], []).append(it)
    return by_q


def gn_pool_write(pool, now, path=GN_POOL, days=POOL_DAYS):
    """this run's Google News answers with the earlier runs' of the last 7 days, each with the time first captured
    (an article is one outlet and one title: Google's links change from one answer to the next)"""
    since = (now - timedelta(days=days)).isoformat(timespec="seconds")
    key = lambda r: ((r.get("site") or r.get("source") or "").lower(), _fold(r.get("title") or ""))  # noqa: E731
    try:
        prev = json.loads(path.read_text(encoding="utf-8")).get("items") or []
    except (OSError, ValueError, AttributeError):
        prev = []
    old = {key(r): r for r in prev if isinstance(r, dict) and str(r.get("date") or "") >= since}
    out = {}
    for r in pool:
        if r["date"] < since:
            continue
        rec = {k: r[k] for k in ("title", "source", "site", "date", "query", "lang", "topics", "countries") if r.get(k) not in (None, "")}
        rec["first_seen"] = (old.pop(key(r), None) or {}).get("first_seen") or now.isoformat(timespec="seconds")
        out.setdefault(key(r), rec)
    for k, r in old.items():           # an article Google no longer returns stays its 7 days
        out.setdefault(k, r)
    items = sorted(out.values(), key=lambda r: r["date"], reverse=True)
    path.write_text(json.dumps({"updated": now.isoformat(timespec="seconds"), "window_days": days, "items": items},
                               ensure_ascii=False, separators=(",", ":")))
    print(f"  Google News answers of the last {days} days (challenger, data/news_gn.json): {len(items)}")


def press_search(out, cfg, now, status, db=None, gn=None, alt_path=ALT_FILE, pool_path=GN_POOL):
    """the press searches: Google News and/or the alternative, as config/news_sources.json › press_search says"""
    mode, gn = press_mode(cfg), gn or gnews
    db = db if db is not None else os.environ.get("SUPABASE_DB_URL")
    site_gn, site_alt = mode in ("google", "both"), mode in ("alt", "both")
    alt = alt_answers(alt_path) if site_alt else {}
    pool = []
    runs = []
    for s in cfg.get("searches", []):
        if re.match(r"^https?://", s["q"]):   # a press search follows a phrase, not a web address (add those as an RSS feed instead)
            status.append({"name": s["q"], "kind": "search", "ok": False, "error": "not a search phrase (looks like a web address)", "added": bool(s.get("added"))})
            continue
        runs.append((s["q"], s.get("lang", "fr"), _search_src(s), s["q"], s["q"], bool(s.get("added"))))
    # the subjects readers follow (their keywords): one press search each, titles and links only;
    # in the energy press only: « échelonnement » alone also finds debt reschedulings and harvests
    have = {x["q"].lower() for x in cfg.get("searches", [])}
    for kw in followed(db):
        if kw not in have:
            runs.append((f'"{kw}" ({ENERGY_Q})', "fr", FOLLOW_SRC, kw, f"suivi : {kw}", None))
    for q, lang, src, label, name, added in runs:
        st = {"name": name, "kind": "search"}
        if added is not None:
            st["added"] = added
        n = 0
        if site_alt:
            n += add_items(out, alt.get(label, []), src, now, PER_SEARCH, {"query": label})
        time.sleep(3)
        try:
            res = gn(q, lang)
            add_items(pool, res, src, now, 10 ** 6, {"query": label, "lang": lang})
            if site_gn:
                n += add_items(out, res, src, now, PER_SEARCH, {"query": label})
            status.append(st | {"ok": True, "n": n})
        except Exception as e:
            status.append(st | ({"ok": True, "n": n, "note": "Google News: " + str(e)[:100]} if site_alt else {"ok": False, "error": str(e)[:120]}))
    try:
        gn_pool_write(pool, now, pool_path)
    except OSError as e:
        print("  Google News answers not written:", e)


def jorf(days=7):
    """Energy texts of the Journal officiel (DILA open data, Licence Ouverte): the daily archives of the last days."""
    import io
    import tarfile
    listing = requests.get(DILA_JORF, headers=UA, timeout=30).text
    since = (datetime.now(timezone.utc).date().toordinal() - days)
    names = [n for n in sorted(set(re.findall(r'href="(JORF_(\d{8})-\d+\.tar\.gz)"', listing)))
             if datetime.strptime(n[1], "%Y%m%d").date().toordinal() >= since]
    items, seen = [], set()
    for name, _ in names:
        r = requests.get(DILA_JORF + name, headers=UA, timeout=60)
        r.raise_for_status()
        with tarfile.open(fileobj=io.BytesIO(r.content), mode="r:gz") as tar:
            for m in tar.getmembers():
                if not (m.isfile() and "/texte/version/" in m.name and m.name.endswith(".xml")):
                    continue
                root = ET.fromstring(tar.extractfile(m).read())
                tid = root.findtext(".//ID") or ""
                title = clean(text_of(root.find(".//TITREFULL")), 400)
                ministry = clean(root.findtext(".//MINISTERE"))
                published = parse_date(root.findtext(".//DATE_PUBLI"))
                if (not tid.startswith("JORFTEXT") or tid in seen or not published or published.date().toordinal() < since
                        or JO_SKIP.search(title) or not JO_KEEP.search(title)):   # the title: the ministry of the economy also signs everything else
                    continue
                seen.add(tid)
                nature = (root.findtext(".//NATURE") or "").capitalize()
                items.append({"title": clean(title, 220), "link": "https://www.legifrance.gouv.fr/jorf/id/" + tid,
                              "date": published,
                              "snippet": " · ".join(x for x in (nature, ministry, clean(root.findtext(".//ORIGINE_PUBLI"))) if x)})
    return items


def eurlex(days=30):
    """EU acts on energy published in the last days (EUR-Lex / Cellar SPARQL, free reuse): French title when there is one."""
    since = datetime.fromordinal(datetime.now(timezone.utc).date().toordinal() - days).strftime("%Y-%m-%d")
    q = f"""PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>
SELECT DISTINCT ?celex ?date ?en ?fr WHERE {{
  ?work cdm:resource_legal_id_celex ?celex ; cdm:work_date_document ?date .
  ?e cdm:expression_belongs_to_work ?work ; cdm:expression_title ?en ;
     cdm:expression_uses_language <http://publications.europa.eu/resource/authority/language/ENG> .
  OPTIONAL {{ ?f cdm:expression_belongs_to_work ?work ; cdm:expression_title ?fr ;
     cdm:expression_uses_language <http://publications.europa.eu/resource/authority/language/FRA> . }}
  FILTER(?date >= "{since}"^^xsd:date) FILTER(REGEX(?celex, "^3")) FILTER(REGEX(?en, "{EU_KEEP}", "i")) FILTER(!REGEX(?en, "biocid|plant protection|food|feed additive|harmonised standards|statement of revenue|Joint Committee|corrigendum|correcting certain language|excise duty|safeguard measure|2024/573|fluorinated", "i"))
}} ORDER BY DESC(?date) LIMIT 40"""
    r = requests.get(EU_SPARQL, params={"query": q}, headers=dict(UA, Accept="application/sparql-results+json"), timeout=60)
    r.raise_for_status()
    items, seen = [], set()
    for b in r.json()["results"]["bindings"]:
        celex = b["celex"]["value"]
        if celex in seen:
            continue
        seen.add(celex)
        title = (b.get("fr") or b["en"])["value"]
        items.append({"title": clean(title, 220), "link": "https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:" + celex,
                      "date": parse_date(b["date"]["value"] + "T12:00:00+00:00"), "snippet": "CELEX " + celex})
    return items


# the State's support tenders as published in the EU Official Journal (TED, the EU public-procurement notices: free search
# API, no key, reuse allowed): each period of a French tender (solar, onshore wind, « neutre », hydro, biomethane,
# hydrogen, offshore) opens with a notice, the same day as the CRE page. The ministry's own press releases are not read:
# presse.economie.gouv.fr forbids its feed (« Disallow: /feed/ ») and www.economie.gouv.fr answers scripts with a bot check
TED_API = "https://api.ted.europa.eu/v3/notices/search"
TED_BUYER = re.compile(r"minist|DGEC|énergie et du climat", re.I)        # the ministry in charge of energy, under its successive names
TED_KEEP = re.compile(r"appel d.offres|\bAO\b|mise en concurrence|dialogue concurrentiel|soutien à la production", re.I)
TED_SKIP = re.compile(r"assistance à maîtrise|maîtrise d.(?:œ|oe)uvre|accord-cadre|travaux|nettoyage|maintenance|logiciel|étude", re.I)


def ted_title(title):
    """« France – Énergie solaire – Appel d'offres portant sur … » → « Appel d'offres portant sur … » (country and CPV label off)"""
    parts = re.split(r"\s+[–-]\s+", title or "", maxsplit=2)
    return parts[2] if len(parts) == 3 and parts[0] == "France" else title or ""


def ted_items(notices):
    """TED search results → items: the French State's energy tenders only"""
    items = []
    for n in notices:
        buyers = (n.get("buyer-name") or {}).get("fra") or sum((v for v in (n.get("buyer-name") or {}).values()), [])
        title = ted_title(((n.get("notice-title") or {}).get("fra") or ""))
        num = n.get("publication-number") or ""
        if not (num and title and any(TED_BUYER.search(b) for b in buyers) and TED_KEEP.search(title)) or TED_SKIP.search(title):
            continue
        items.append({"title": clean(title, 220), "link": f"https://ted.europa.eu/fr/notice/-/detail/{num}",
                      "date": parse_date((n.get("publication-date") or "")[:10] + "T09:00:00+01:00"),
                      "snippet": " · ".join(x for x in (clean(buyers[0], 90) if buyers else "", "JOUE " + num) if x)})
    return items


def ted(days=10):
    since = datetime.fromordinal(datetime.now(timezone.utc).date().toordinal() - days).strftime("%Y%m%d")
    names = " OR ".join(f'buyer-name~"{b}"' for b in ("transition écologique", "transition énergétique", "chargé de l Energie", "énergie et du climat"))
    q = {"query": f"buyer-country=FRA AND publication-date>={since} AND ({names})",
         "fields": ["publication-number", "publication-date", "notice-title", "buyer-name", "notice-type"], "limit": 100}
    r = requests.post(TED_API, json=q, headers=UA, timeout=60)
    r.raise_for_status()
    return ted_items(r.json().get("notices") or [])


CONSULT = Path("data/consultations.json")
MIN_ENERGY = "https://www.consultations-publiques.developpement-durable.gouv.fr/"


# theme of a consultation from its title, the first that matches (energy savings first: their titles also say « tarif »)
CONS_THEMES = [
    ("support", r"[ée]chelonnement|compl[ée]ments? de r[ée]mun[ée]ration|obligations? d.achat|contrats? d.achat|tarifs? d.achat|arr[êe]t[ée]s? tarifaires?|guichet ouvert|prix n[ée]gatifs?|[ée]cr[êe]tement|\bS21\b|m[ée]canismes? de soutien|dispositifs? de soutien"),
    ("cee", r"certificats? d.économies d.énergie|\bCEE\b|fiches? d.opérations? standardisées?|bonification|audit énergétique|précarité énergétique|programme PRO-"),
    ("tariffs", r"TURPE|ATR[DT]|\btarifs?\b|TRVE|péréquation|\bFPE\b|CRCP|dotation|prestations annexes"),
    ("grid", r"raccordement|ligne électrique|poste électrique|liaison|réseau public|\bRP[DT]\b|accès au réseau|SDDR|interconnexion|gestionnaires? de réseau|contrat d.accès|schéma décennal"),
    ("renewables", r"appel d.offres|\bAO\b|\bPPE\d?\b|photovolta|éolien|biométhane|biogaz|hydrogène|complément de rémunération|garanties d.origine|renouvelable"),
    ("market", r"capacité|équilibre|réserves?|marché|enchères?|ARENH|parc nucléaire|production nucléaire|hydroélectri|flexibilit|effacement|stockage"),
    ("gas", r"\bgaz\b|GRTgaz|Teréga|NaTran|GRDF|méthane"),
]


def cons_theme(title):
    for key, rx in CONS_THEMES:
        if re.search(rx, title, re.I):
            return key
    return "other"


FR_MONTHS = {"janvier": 1, "février": 2, "fevrier": 2, "mars": 3, "avril": 4, "mai": 5, "juin": 6, "juillet": 7, "août": 8, "aout": 8,
             "septembre": 9, "octobre": 10, "novembre": 11, "décembre": 12, "decembre": 12}
FR_DATE = r"(\d{1,2})(?:er)?\s+(" + "|".join(FR_MONTHS) + r")(?:\s+(\d{4}))?"


def rte_consultations(now, days=75):
    """RTE's public consultations and concertations (grid projects, offshore connections, regional schemes): the site's
    sitemap gives each page and its last change; the page gives the end date, from its title (« du 17 août au 28
    septembre ») or else the first « jusqu'au … » of its text. Results and reviews of past concertations are left out."""
    sm = requests.get("https://www.rte-france.com/sitemap.xml", headers=BROWSER_UA, timeout=30).text
    since = datetime.fromordinal(now.date().toordinal() - days).strftime("%Y-%m-%d")
    out = []
    for loc, lastmod in re.findall(r"<loc>([^<]+)</loc><lastmod>([^<]+)</lastmod>", sm):
        slug = loc.rsplit("/", 1)[-1]
        if lastmod[:10] < since or not re.search(r"concertation|consultation|enquete-publique|participez|contribution", slug) \
                or re.search(r"bilan|avis|resultat|instance|reunion|carrieres|garant|/formulaire-concertation/", loc):   # forms repeat the news page
            continue
        page = html.unescape(requests.get(loc, headers=BROWSER_UA, timeout=30).text)
        title = re.sub(r"\s*\|\s*RTE\s*$", "", clean((re.findall(r"<title>(.*?)</title>", page, re.S) or [""])[0]))
        text = clean(re.sub(r"<script.*?</script>|<style.*?</style>", " ", page, flags=re.S))

        def iso(m, year=None):
            return f"{m.group(3) or year or now.year}-{FR_MONTHS[m.group(2).lower()]:02d}-{int(m.group(1)):02d}"
        m = (re.search(r"\bau\s+" + FR_DATE, title, re.I) or re.search(r"\bdu\s+" + FR_DATE + r"\s+au\s+" + FR_DATE, text, re.I)
             or re.search(r"(?:jusqu.au|avant le|prendra fin le|se termine le)\s+(?:\w+\s+)?" + FR_DATE, text, re.I))
        if m and m.re.pattern.startswith("\\bdu"):     # « du 1er octobre au 22 novembre 2026 »: the end date is the second
            m = re.search(FR_DATE + r"\s*$", m.group(0), re.I)
        out.append({"source": "RTE", "title": clean(title, 260), "link": loc, "opened": lastmod[:10], "deadline": iso(m) if m else None})
    return out


def consultations(now):
    """Public consultations with their deadline: the CRE (listing, then the deadline written on each open consultation's
    page) and the ministry's « Énergies et climat » consultations (period on the listing, two pages). Both sites have no
    feed with the dates; their listings are official pages republished in the same form."""
    out, errors = [], []
    try:
        s = requests.get("https://www.cre.fr/documents/consultations-publiques.html", headers=BROWSER_UA, timeout=30).text
        for url, title, status, when in re.findall(r'data-document-url="([^"]+)".*?<h3[^>]*>\s*<a[^>]*>(.*?)</a>.*?<span class="label[^"]*">([^<]*)</span>.*?<time datetime="([^"]+)"', s, re.S):
            if "cours" not in status.lower():
                continue
            link = "https://www.cre.fr" + url if url.startswith("/") else url
            page = html.unescape(requests.get(link, headers=BROWSER_UA, timeout=30).text)
            m = re.search(r"Date limite de dépôt des réponses\W*(?:<[^>]+>\W*)*(\d{2})/(\d{2})/(\d{4})", page)
            out.append({"source": "CRE", "title": clean(title, 260), "link": link, "opened": (parse_date(when) or now).date().isoformat(),
                        "deadline": f"{m.group(3)}-{m.group(2)}-{m.group(1)}" if m else None})
    except Exception as e:
        errors.append("CRE: " + str(e)[:100])
    try:
        for start in (0, 8):
            s = html.unescape(requests.get(MIN_ENERGY + "energies-et-climat-r4.html" + (f"?debut_listearticles={start}" if start else ""), headers=BROWSER_UA, timeout=30).text)
            for url, title, a, b in re.findall(r'<a href="([^"]+a\d+\.html)" class="fr-card__link">(.*?)</a>.*?Consultation du (\d{2}/\d{2}/\d{4}) au (\d{2}/\d{2}/\d{4})', s, re.S):
                iso = lambda d: "-".join(reversed(d.split("/")))
                out.append({"source": "Ministère · Énergies et climat", "title": clean(title, 260), "link": urljoin(MIN_ENERGY, url),
                            "opened": iso(a), "deadline": iso(b)})
    except Exception as e:
        errors.append("ministry: " + str(e)[:100])
    try:
        out += rte_consultations(now)
    except Exception as e:
        errors.append("RTE: " + str(e)[:100])
    today = now.astimezone(timezone.utc).date().isoformat()
    seen, keep = set(), []
    for c in out:
        if c["link"] in seen:
            continue
        seen.add(c["link"])
        c["open"] = c["deadline"] >= today if c["deadline"] else c["opened"] >= datetime.fromordinal(now.date().toordinal() - 45).strftime("%Y-%m-%d")
        c["theme"] = cons_theme(c["title"])
        keep.append(c)
    keep.sort(key=lambda c: (not c["open"], c["deadline"] or "9999"))
    return keep, errors


def rte_news(now, days=14):
    """RTE's national publications (reports, market and grid analyses, press releases) from its dated sitemap; local
    works news (worksites, roads, archaeology, drills) are left out. One page read per item, for its title."""
    sm = requests.get("https://www.rte-france.com/sitemap.xml", headers=BROWSER_UA, timeout=30).text
    since = datetime.fromordinal(now.date().toordinal() - days).strftime("%Y-%m-%d")
    keep = re.compile(r"rapport|panorama|observatoire|marche|prix|bilan|barometre|consommation|production|hiver|ete-|ecowatt|nucleaire|interconnex|flexibilit|stockage|"
                      r"raccordement|previsionnel|futurs|analyse|equilibre|capacite|europe|record|export|negatif|tarif|investiss|obligataire|schema|surete", re.I)
    skip = re.compile(r"travaux|chantier|archeolog|pompier|plage|riverain|route|circulation|deviation|formation|recrut|carrieres|concertation|enquete", re.I)
    items = []
    for loc, lastmod in re.findall(r"<loc>([^<]+)</loc><lastmod>([^<]+)</lastmod>", sm):
        path = loc.replace("https://www.rte-france.com", "")
        if lastmod[:10] < since or not path.startswith(("/actualites/", "/donnees-publications/")) or skip.search(path) \
                or not (path.startswith("/donnees-publications/") or keep.search(path)):
            continue
        page = requests.get(loc, headers=BROWSER_UA, timeout=30).text
        title = re.sub(r"\s*\|\s*RTE\s*$", "", clean(html.unescape((re.findall(r"<title>(.*?)</title>", page, re.S) or [""])[0])))
        desc = clean(html.unescape((re.findall(r'<meta name="description" content="([^"]*)"', page) or [""])[0]), 240)
        if title:
            items.append({"title": clean(title, 220), "link": loc, "date": parse_date(lastmod.replace("Z", ":00+00:00")), "snippet": desc})
    return items


def eex_news(now):
    """EEX newsroom (press releases and customer information on power, gas, guarantees of origin, ETS): the data alerts
    and technical notices of the exchange are left out."""
    s = html.unescape(requests.get("https://www.eex.com/en/newsroom/news", headers=BROWSER_UA, timeout=30).text)
    items = []
    for d, title, href in re.findall(r'<time itemprop="datePublished" datetime="([^"]+)">.*?<a title="([^"]+)" href="([^"]+)"', s, re.S):
        if re.search(r"data alert|data amendment|reminder|T7|C7|datasource|maintenance|trading calendar|holiday", title, re.I):
            continue
        if not re.search(r"press release|guarantee|origin|\bGOs?\b|auction|french|france|power|electricity|gas|ETS|emission|PPA|capacity|renewable|volumes", title, re.I):
            continue
        items.append({"title": clean(title, 220), "link": urljoin("https://www.eex.com", href), "date": parse_date(d + "T12:00:00+00:00"), "snippet": ""})
    return items


MODO_SITEMAP = "https://modoenergy.com/research/sitemap.xml"
MODO_CACHE = Path("data/news_modo.json")
# Modo Energy's research articles about France and the rest of Europe (their slug names the market); US, Australian and
# other markets are left out. robots.txt allows every reader; their terms forbid copying or framing the content, so only
# the title (from the page's <title>) and the link are kept, as for every outlet.
MODO_EUROPE = re.compile(r"france|french|europe|european|germany|german|spain|spanish|iberia|italy|italian|belgium|belgian|netherlands|dutch|"
                         r"nordic|poland|polish|austria|switzerland|swiss|\bgb\b|great-britain|britain|entso|\beu\b", re.I)


def modo_news(now, days=21, max_pages=12):
    """Modo Energy research: the research sitemap (every article with its last change), the French version of each recent
    European article; the page is read once for its title and publication date (cached in data/news_modo.json)."""
    try:
        cache = json.loads(MODO_CACHE.read_text())
    except (OSError, ValueError):
        cache = {}
    r = requests.get(MODO_SITEMAP, headers=UA, timeout=40)
    r.raise_for_status()
    since = (now - timedelta(days=days)).isoformat()
    recent = []
    for loc, mod in re.findall(r"<loc>(https://modoenergy\.com/research/fr/[^<]+)</loc>\s*<lastmod>([^<]+)</lastmod>", r.text):
        slug = loc.rsplit("/", 1)[-1]
        if mod >= since and MODO_EUROPE.search(slug.replace("-", " ")):
            recent.append((mod, loc))
    items, fetched = [], 0
    for mod, loc in sorted(recent, reverse=True):
        c = cache.get(loc)
        if not c and fetched < max_pages:
            fetched += 1
            time.sleep(1)
            try:
                page = requests.get(loc, headers=UA, timeout=30).text
                title = html.unescape((re.search(r"<title>([^<]+)</title>", page) or [None, ""])[1]).split(" - Research | Modo")[0].strip()
                pub = (re.search(r'article:published_time" content="([^"]+)"', page) or [None, mod])[1]
                c = cache[loc] = {"title": title, "date": pub}
            except requests.RequestException:
                continue
        if c and c.get("title"):
            items.append({"title": clean(c["title"], 220), "link": loc, "date": parse_date(c["date"]), "snippet": ""})
    MODO_CACHE.write_text(json.dumps({k: v for k, v in cache.items() if any(k == x[1] for x in recent)}, ensure_ascii=False, separators=(",", ":")))
    return items


OPERA_INDEX = "https://opera-energie.com/sitemap_index.xml"
OPERA_CACHE = Path("data/news_opera.json")
# Opéra Énergie (energy broker for businesses): its weekly « Notes d'analyse » on French power and gas prices, a page
# each Monday with the analysis as a PDF. robots.txt allows the sitemap and the pages (only its feeds are closed to
# scripts); the title and link go into the feed, the note itself into the market notes (scripts/fetch_market_notes.py).


def opera_notes(days=21):
    """[(lastmod, url)] of the recent weekly notes, from the media sitemaps"""
    idx = requests.get(OPERA_INDEX, headers=BROWSER_UA, timeout=30)
    idx.raise_for_status()
    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    out = []
    for sm in re.findall(r"<loc>(https://opera-energie\.com/opera_media-sitemap\d*\.xml)</loc>", idx.text):
        t = requests.get(sm, headers=BROWSER_UA, timeout=30).text
        for loc, mod in re.findall(r"<loc>(https://opera-energie\.com/media/notes-analyse-prix-[^<]+)</loc>\s*<lastmod>([^<]+)</lastmod>", t):
            if mod >= since:
                out.append((mod, loc))
    return sorted(out, reverse=True)


def opera_news(now, max_pages=6):
    """Opéra Énergie's weekly notes: title (the page's og:title) and link; the page is read once (data/news_opera.json)"""
    try:
        cache = json.loads(OPERA_CACHE.read_text())
    except (OSError, ValueError):
        cache = {}
    recent, items, fetched = opera_notes(), [], 0
    for mod, loc in recent:
        c = cache.get(loc)
        if not c and fetched < max_pages:
            fetched += 1
            time.sleep(1)
            try:
                page = requests.get(loc, headers=BROWSER_UA, timeout=30).text
                title = html.unescape((re.search(r'og:title" content="([^"]+)"', page) or [None, ""])[1]).split(" - Opéra")[0].strip()
                c = cache[loc] = {"title": f"Note d’analyse hebdo : {title}" if title else "", "date": mod}
            except requests.RequestException:
                continue
        if c and c.get("title"):
            items.append({"title": clean(c["title"], 220), "link": loc, "date": parse_date(c["date"]), "snippet": ""})
    OPERA_CACHE.write_text(json.dumps({k: v for k, v in cache.items() if any(k == x[1] for x in recent)}, ensure_ascii=False, separators=(",", ":")))
    return items


# Kpler (commodity analytics): its blog feed, gas, LNG, power and carbon posts only (most are about crude and freight).
# The feed's title joins the page title and the headline (« EU carbon CTA selling hits… Largest one-day Trend CTA… |
# Kpler - Nov 17 »): the headline is the part that matches the link's words.
KPLER_FEED = "https://www.kpler.com/blog/rss.xml"
KPLER_KEEP = re.compile(r"\b(ttf|lng|gas|natural gas|power|electricity|carbon|eua|coal|nuclear|wind|solar|batter(y|ies))\b", re.I)


def _kpler_title(title, link):
    t = re.sub(r"\s*\|\s*Kpler\b.*$", "", html.unescape(title)).strip()
    slug = [w for w in re.split(r"[^a-z0-9]+", link.rstrip("/").rsplit("/", 1)[-1].lower()) if w]
    toks = t.split()
    for i in range(1, len(toks) // 2 + 1):          # the headline twice, the first time cut
        if i >= 3 and toks[i:2 * i] == toks[:i]:
            return " ".join(toks[i:])
    for i in range(len(toks)):
        words = [w for w in re.split(r"[^a-z0-9]+", " ".join(toks[i:]).lower()) if w]
        if words and slug and words[:len(slug)] == slug[:len(words)] and len(words) >= min(4, len(slug)):
            return " ".join(toks[i:])
    return t


def kpler_news(now, days=21):
    r = requests.get(KPLER_FEED, headers=UA, timeout=40)
    r.raise_for_status()
    items = []
    for it in re.findall(r"(?s)<item>(.*?)</item>", r.text):
        g = lambda tag: html.unescape((re.search(rf"(?s)<{tag}>(.*?)</{tag}>", it) or [None, ""])[1]).strip()
        title, link, d = g("title"), g("link"), parse_date(g("pubDate"))
        if not (title and link and d) or (now - d).days > days or not KPLER_KEEP.search(title):
            continue
        items.append({"title": clean(_kpler_title(title, link), 220), "link": link, "date": d, "snippet": ""})
    return items


ALEASOFT_INDEX = "https://aleasoft.com/sitemap_index.xml"
ALEASOFT_CACHE = Path("data/news_aleasoft.json")
# AleaSoft (forecasting for European power markets): its robots.txt closes its feeds to every script and refuses AI
# crawlers, but lets other readers see its pages and points to its sitemap. The French version of each recent article
# is found in the post sitemaps and read once for its title; its items are marked noai: shown in the feed, never given
# to the AI that writes the brief, the newsletter, the week's context or Ask's answers.


def aleasoft_news(now, days=14, max_pages=10):
    try:
        cache = json.loads(ALEASOFT_CACHE.read_text())
    except (OSError, ValueError):
        cache = {}
    idx = requests.get(ALEASOFT_INDEX, headers=BROWSER_UA, timeout=30)
    idx.raise_for_status()
    maps = re.findall(r"<loc>(https://aleasoft\.com/post-sitemap\d*\.xml)</loc>", idx.text)
    maps.sort(key=lambda u: int((re.search(r"(\d+)\.xml$", u) or [0, "1"])[1]))
    since = (now - timedelta(days=days)).isoformat()
    recent = []
    for sm in maps[-2:]:                                   # the newest posts are in the last sitemaps
        t = requests.get(sm, headers=BROWSER_UA, timeout=30).text
        for u in re.findall(r"(?s)<url>(.*?)</url>", t):         # each entry lists its language versions before its date
            loc, mod = re.search(r"<loc>([^<]+)</loc>", u), re.search(r"<lastmod>([^<]+)</lastmod>", u)
            if loc and mod and loc.group(1).startswith("https://aleasoft.com/fr/") and mod.group(1) >= since:
                recent.append((mod.group(1), loc.group(1)))
    items, fetched = [], 0
    for mod, loc in sorted(recent, reverse=True):
        c = cache.get(loc)
        if not c and fetched < max_pages:
            fetched += 1
            time.sleep(1)
            try:
                page = requests.get(loc, headers=BROWSER_UA, timeout=30).text
                title = html.unescape((re.search(r'og:title" content="([^"]+)"', page) or [None, ""])[1]).split(" - AleaSoft")[0].split(" | AleaSoft")[0].strip()
                pub = (re.search(r'article:published_time" content="([^"]+)"', page) or [None, mod])[1]
                c = cache[loc] = {"title": title, "date": pub}
            except requests.RequestException:
                continue
        if c and c.get("title") and not re.match(r"Newsletter semaine", c["title"], re.I):   # their newsletter's own pages
            items.append({"title": clean(c["title"], 220), "link": loc, "date": parse_date(c["date"]), "snippet": ""})
    ALEASOFT_CACHE.write_text(json.dumps({k: v for k, v in cache.items() if any(k == x[1] for x in recent)}, ensure_ascii=False, separators=(",", ":")))
    return items


# TotalEnergies « Point Marché Hebdo », ElCom « Rapport de marché », Axpo « European Energy Markets Monthly »: found by
# scripts/market_sources.py (dated PDF, report page, sitemap); the title and link go into the feed, their text into the
# market notes (scripts/fetch_market_notes.py)
def _market_source(finder, prefix=""):
    def news(now):
        import market_sources
        return [{"title": clean(prefix + (i["title"] or ""), 220), "link": i["url"], "date": parse_date(i["date"] + "T09:00:00+00:00"), "snippet": ""}
                for i in getattr(market_sources, finder)()]
    return news


# ── Research: recent papers on power markets from open scholarly APIs (OpenAlex, arXiv, HAL), titles and links only,
# plus the paper alerts received by e-mail (Academia.edu…) in the team mailbox ──
# a paper is kept when its title speaks of a market (prices, contracts, auctions, market design…) AND of power
RESEARCH_MKT = re.compile(r"market|pric(e|es|ing)|tariff|\bppas?\b|purchase agreement|auction|tender|bidding|trading|arbitrage|day-ahead|intraday|"
                          r"balancing|ancillary|capacity (market|mechanism|remuneration|payment)|merit.order|contracts? for difference|\bcfds?\b|"
                          r"subsid|cannibali|capture (price|rate)|wholesale|retail|revenue|investment|hedg|"
                          r"march[ée]|prix|tarif|ench[èe]re|appel d.offres|soutien|r[ée]mun[ée]ration|contrat", re.I)
RESEARCH_PWR = re.compile(r"electric|power|renewable|solar|photovolta|wind|storage|batter|grid|nuclear|hydro|flexib|demand response|"
                          r"[ée]lectri|[ée]nergie|renouvelable|[ée]olien|solaire|stockage|r[ée]seau", re.I)


def research_ok(title):
    return bool(RESEARCH_MKT.search(title) and RESEARCH_PWR.search(title))


RESEARCH_DAYS = 45


def _authors(names, n=3):
    names = [x for x in names if x]
    return ", ".join(names[:n]) + (" et al." if len(names) > n else "")


def openalex_research(now):
    """OpenAlex (open catalogue of scholarly works, CC0): articles of the last weeks on power markets"""
    since = (now - timedelta(days=RESEARCH_DAYS)).date().isoformat()
    items = []
    for q in ("electricity market", "electricity prices", "power purchase agreement", "day-ahead market", "capacity market electricity", "battery arbitrage electricity"):
        r = requests.get("https://api.openalex.org/works", headers=UA, timeout=40,
                         params={"search": q, "filter": f"from_publication_date:{since},type:article", "sort": "publication_date:desc", "per-page": 50,
                                 "select": "title,publication_date,doi,primary_location,authorships,open_access"})
        r.raise_for_status()
        for w in r.json().get("results") or []:
            loc = w.get("primary_location") or {}
            link = (w.get("open_access") or {}).get("oa_url") or loc.get("landing_page_url") or w.get("doi")
            venue = ((loc.get("source") or {}).get("display_name")) or ""
            who = _authors([(a.get("author") or {}).get("display_name") for a in w.get("authorships") or []])
            d = parse_date(w.get("publication_date"))
            if w.get("title") and link and d and d <= now and research_ok(w["title"]):   # an issue dated in the future is left out
                items.append({"title": clean(w["title"], 220), "link": link, "date": d,
                              "snippet": " · ".join(x for x in (who, venue) if x), "domain": venue or "OpenAlex"})
        time.sleep(1)
    return items


def arxiv_research(now):
    """arXiv (open preprints): economics, systems and finance categories, on power markets"""
    q = ('(cat:econ.GN OR cat:econ.EM OR cat:eess.SY OR cat:q-fin.GN OR cat:q-fin.ST OR cat:math.OC) AND '
         '(abs:"electricity market" OR abs:"power market" OR abs:"electricity price" OR abs:"energy storage" OR abs:"power purchase agreement" OR abs:"balancing market")')
    r = requests.get("https://export.arxiv.org/api/query", headers=UA, timeout=60,
                     params={"search_query": q, "sortBy": "submittedDate", "sortOrder": "descending", "max_results": 40})
    r.raise_for_status()
    ns = {"a": "http://www.w3.org/2005/Atom"}
    items, since = [], now - timedelta(days=RESEARCH_DAYS)
    for e in ET.fromstring(r.content).findall("a:entry", ns):
        d = parse_date(text_of(e.find("a:published", ns)))
        title = clean(text_of(e.find("a:title", ns)), 220)
        link = text_of(e.find("a:id", ns))
        if d and d >= since and title and link and research_ok(title):
            who = _authors([text_of(a.find("a:name", ns)) for a in e.findall("a:author", ns)])
            items.append({"title": title, "link": link, "date": d, "snippet": who + " · arXiv (prépublication)", "domain": "arXiv"})
    return items


def hal_research(now):
    """HAL (French open archive): recent papers and theses on electricity markets"""
    r = requests.get("https://api.archives-ouvertes.fr/search/", headers=UA, timeout=40,
                     params={"q": '"marché de l\'électricité" OR "electricity market" OR "prix de l\'électricité" OR "electricity prices" OR "power purchase agreement" OR "stockage d\'électricité"',
                             "fq": f"producedDate_tdate:[NOW-{RESEARCH_DAYS}DAYS/DAY TO NOW]", "fl": "title_s,uri_s,producedDate_tdate,journalTitle_s,authFullName_s",
                             "sort": "producedDate_tdate desc", "rows": 30, "wt": "json"})
    r.raise_for_status()
    items = []
    for d in (r.json().get("response") or {}).get("docs") or []:
        t = (d.get("title_s") or [""])[0]
        if t and d.get("uri_s") and research_ok(t):
            who = _authors(d.get("authFullName_s") or [])
            items.append({"title": clean(t, 220), "link": d["uri_s"], "date": parse_date(d.get("producedDate_tdate")),
                          "snippet": " · ".join(x for x in (who, d.get("journalTitle_s") or "HAL") if x), "domain": "HAL"})
    return items


def mail_alerts(now, cfg):
    """paper alerts and newsletters received in the team mailbox (config "mail_alerts": sender, link pattern): the title and
    link of each paper they list; the mail itself is neither kept nor shown. Needs GO_GMAIL_USER / GO_GMAIL_APP_PASSWORD."""
    import email as email_lib
    import imaplib
    from email.utils import parsedate_to_datetime
    user, pw = os.environ.get("GO_GMAIL_USER"), os.environ.get("GO_GMAIL_APP_PASSWORD")
    if not user or not pw or not cfg:
        return []
    im = imaplib.IMAP4_SSL("imap.gmail.com")
    im.login(user, pw)
    im.select("INBOX", readonly=True)
    since = (now - timedelta(days=14)).strftime("%d-%b-%Y")
    items = []
    for a in cfg:
        typ, data = im.search(None, f'(FROM "{a["from"]}" SINCE {since})')
        for num in (data[0].split() if typ == "OK" and data and data[0] else [])[-30:]:
            typ, msg = im.fetch(num, "(RFC822)")
            m = email_lib.message_from_bytes(msg[0][1])
            try:
                d = parsedate_to_datetime(m.get("Date"))
            except (TypeError, ValueError):
                d = now
            for part in m.walk():
                if part.get_content_type() != "text/html":
                    continue
                h = part.get_payload(decode=True).decode(part.get_content_charset() or "utf-8", "ignore")
                for href, txt in re.findall(r'(?is)<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', h):
                    t = clean(txt, 220)
                    if re.search(a["link"], href) and len(t) >= 25 and not re.search(r"(?i)unsubscribe|désinscri|settings|param[èe]tres|view in browser", t + href):
                        items.append({"title": t, "link": html.unescape(href), "date": d, "snippet": a["name"] + " (alerte e-mail)", "domain": a["name"]})
    im.logout()
    seen, out = set(), []
    for i in items:
        if i["title"].lower() not in seen:
            seen.add(i["title"].lower()); out.append(i)
    return out


PUBLISHERS = {"rte": ("RTE", "rte", rte_news, ["fr", "power", "markets"]), "eex": ("EEX", "eex", eex_news, ["markets"]),
              "modo": ("Modo Energy", "modo", modo_news, ["power", "markets"]),
              "opera": ("Opéra Énergie", "opera", opera_news, ["fr", "power", "gas", "markets"]),
              "totalenergies": ("TotalEnergies Entreprises", "totalenergies", _market_source("totalenergies_issues"), ["fr", "power", "gas", "markets"]),
              "elcom": ("ElCom", "elcom", _market_source("elcom_issues"), ["power", "markets"]),
              "axpo": ("Axpo", "axpo", _market_source("axpo_issues", "European Energy Markets Monthly : "), ["power", "gas", "markets"]),
              "kpler": ("Kpler", "kpler", kpler_news, ["gas", "markets"]),
              "aleasoft": ("AleaSoft", "aleasoft", aleasoft_news, ["power", "markets"], {"noai": True})}


OFFICIAL = {"jorf": ("Journal officiel", jorf, ["fr", "regulation", "official"]), "eurlex": ("EUR-Lex", eurlex, ["regulation", "official"]),
            "ted": ("TED (Union européenne)", ted, ["fr", "regulation", "official"])}


_PREV_DATES = None


def _prev_date(link):
    """the date an article had in the previous data/news.json (None if it was not there)"""
    global _PREV_DATES
    if _PREV_DATES is None:
        try:
            _PREV_DATES = {i["link"]: i["date"] for i in json.loads(OUT.read_text(encoding="utf-8")).get("items") or []}
        except (OSError, ValueError):
            _PREV_DATES = {}
    d = _PREV_DATES.get(link)
    return datetime.fromisoformat(d) if d else None


# feeds that republish other outlets' articles under the same title: the original wins a tie (add_items)
AGGREGATORS = {"wattselse"}


# an adopted amendment's subjects from its own words (the owner, 10 Dec. 2026: the generic subject rules gave the ASNR's
# budget « Transactions »): support contracts, renewables, gas, carbon, power; regulation always first
PARL_TOPICS = [
    ("support", r"S0?6|S10|S21|tarifs? d.achat|obligation d.achat|compl[ée]ment de r[ée]mun[ée]ration|charges de service public|CSPE|soutien"),
    ("renewables", r"photovolta|solaire|[ée]olien|hydro[ée]lectri|redevance hydraulique|renouvelable|agrivolta|g[ée]othermi"),
    ("gas", r"\bgaz\b|biom[ée]thane|biogaz|m[ée]thanisation|hydrog[èe]ne"),
    ("carbon", r"carbone|\bCO2\b|quotas d.[ée]mission|SEQE|ETS\b"),
    ("power", r"[ée]lectricit[ée]|nucl[ée]aire|ASNR?\b|EDF|r[ée]seau public|accise|IFER|stockage|capacit[ée]"),
]


def parliament_topics(text):
    found = [k for k, rx in PARL_TOPICS if re.search(rx, text, re.I)]
    return ["regulation"] + found[:3]


def add_items(out, items, src, now, limit, extra=None):
    kept = 0
    seen = {i["link"] for i in out} | {i["title"].lower() for i in out}
    for it in sorted([i for i in items if i["title"] and i["link"].startswith(("http://", "https://")) and i["date"]],
                     key=lambda i: i["date"], reverse=True):
        if kept >= limit:
            break
        if it["link"] in seen:
            continue
        if it["title"].lower() in seen:
            # the same title already kept from an aggregator that republishes other outlets' articles under their own
            # title (Watts Else): the original outlet takes its place, the aggregator stays among the other sources
            # (the owner, 9 Dec. 2026: pv magazine France's « Eviter un Tchernobyl solaire » was only in the feed as
            # Watts Else's copy, read first)
            old = None if src.get("cls") in AGGREGATORS else next(
                (r for r in out if r["title"].lower() == it["title"].lower() and r.get("cls") in AGGREGATORS), None)
            if old:
                old.setdefault("other_sources", []).append({"source": old["source"], "link": old["link"], "title": old["title"], "date": old["date"]})
                old.update(source=it.get("domain") or src["name"], link=it["link"], cls=src.get("cls", "search"))
                if it.get("site"):
                    old["site"] = it["site"]
                seen.add(it["link"])
            continue
        if src.get("exclude") and re.search(src["exclude"], it["title"], re.I):
            continue                    # a site's layout pages that its feed lists as articles (config: « exclude »)
        if it["date"] > now:            # some feeds date an item by its event (négaWatt: the day of a conference):
            prev = _prev_date(it["link"])   # dated when first seen, and kept so: not « now » at every run (top of the feed)
            it["date"] = prev if prev and prev <= now else now
        blob = (it["title"] + " " + it["snippet"]).lower()
        # general-interest feeds ("require": a regex on the title, in config): keep only the energy-market articles
        if src.get("require") and not re.search(src["require"], it["title"].lower()):
            continue
        # a followed keyword: the outlet or the article must be about energy (its title, extract or the outlet's name)
        if src.get("require_text") and not (re.search(src["require_text"], blob) or re.search(ENERGY_OUTLET, (it.get("domain") or "").lower())):
            continue
        if src.get("reject_text") and re.search(src["reject_text"], blob):
            continue
        found = [t for t, rx in KEYWORDS.items() if re.search(rx, blob)]
        tags = list(dict.fromkeys(src.get("tags", []) + found))
        countries = [c for c, rx in COUNTRIES.items() if re.search(rx, blob)]
        if "fr" in src.get("tags", []) and "FR" not in countries:
            countries.insert(0, "FR")
        source = it.get("domain") or src["name"]
        rec = {"source": source, "cls": src.get("cls", "search"), "title": it["title"], "link": it["link"],
               "snippet": it["snippet"], "date": it["date"].isoformat(timespec="seconds"), "tags": tags, "countries": countries,
               # the countries the article is about, from its own words (the News page's strict country filter); a public
               # body's own feed counts as its country, a press search's outlet never does
               "countries_strict": countries_strict(it["title"], it["snippet"], "" if src.get("cls", "search") == "search" else source),
               # the article's own subjects, from its words only (not the outlet's), most telling first: the subject pills
               # and the sections of the News page
               "topics": sorted((t for t in found if t in TOPIC_ORDER), key=TOPIC_ORDER.index)}
        if it.get("site"):
            rec["site"] = it["site"]       # the outlet's web address (press searches), for the sorting of new outlets
        if extra:
            rec.update(extra)
        if it.get("extra"):
            rec.update(it["extra"])     # an item's own fields (the Parliament reader: the amendment's number, fate, opinions)
        if rec.get("parliament"):
            rec["topics"] = parliament_topics(rec["title"] + " " + (rec.get("snippet") or ""))
        out.append(rec)
        seen.add(it["link"]); seen.add(it["title"].lower())
        kept += 1
    return kept


VETTING = {"blocked": re.compile("$^")}   # the blocked outlets, also left out of the free alternatives


VETTING_AUTO = Path("data/news_vetting.json")          # outlets sorted by the morning task (Claude), by name and address only
VETTING_QUEUE = Path("data/news_vetting_queue.json")   # unknown outlets waiting for it
# « official » for an institution met through the press searches (the owner, 5 Dec. 2026: the Commission and the Council
# of the EU showed « presse »), for the morning task and the owner's choice on the site (warehouse migration 048)
LEVELS = ("official", "press", "state", "activist", "commercial", "association", "unverified")


def vetting_verdicts(db):
    """the level of each outlet sorted outside config/news_sources.json: the owner's choice on the site (public.news_vetting,
    warehouse migration 047) first, then the morning task's (data/news_vetting.json). Keys are lower-case outlet names."""
    auto = {}
    try:
        for name, v in (json.loads(VETTING_AUTO.read_text(encoding="utf-8")).get("outlets") or {}).items():
            if v.get("level") in LEVELS:
                auto[name.strip().lower()] = v["level"]
    except (OSError, ValueError):
        pass
    owner = {}
    if db:
        try:
            import psycopg
            with psycopg.connect(db, connect_timeout=15) as conn, conn.cursor() as cur:
                cur.execute("select outlet, level from public.news_vetting")
                owner = {o.strip().lower(): lv for o, lv in cur.fetchall() if lv in LEVELS}
        except Exception as e:   # the news must not depend on the database
            print("  owner's source levels not read:", str(e)[:160])
    return owner, auto


def vetting_queue(kept, auto, owner, now):
    """the outlets still unverified that neither the morning task nor the owner has sorted, with their address and the
    number of articles: the morning task sorts them (name and address only: the articles are never given to it)"""
    try:
        prev = {x["outlet"].lower(): x for x in json.loads(VETTING_QUEUE.read_text(encoding="utf-8")).get("outlets") or []}
    except (OSError, ValueError):
        prev = {}
    seen = {}
    for rec in kept:
        if rec.get("trust") != "unverified":
            continue
        k = rec["source"].strip().lower()
        if not k or k in auto or k in owner:
            continue
        x = seen.setdefault(k, {"outlet": rec["source"].strip(), "site": rec.get("site") or "", "n": 0,
                                "first_seen": (prev.get(k) or {}).get("first_seen") or now.date().isoformat()})
        x["n"] += 1
        x["site"] = x["site"] or rec.get("site") or ""
    q = sorted(seen.values(), key=lambda x: (-x["n"], x["outlet"].lower()))
    VETTING_QUEUE.write_text(json.dumps({"updated": now.isoformat(timespec="seconds"), "outlets": q}, ensure_ascii=False, indent=1) + "\n")
    print(f"  vetting queue: {len(q)} unknown outlet(s) for the morning task")


def trust_levels(cfg, verdicts=({}, {})):
    """the trust level of an outlet (see vet_sources) and the blocked outlets' pattern"""
    v = cfg.get("vetting") or {}
    rx = lambda key, extra=(): re.compile("|".join(list(v.get(key) or []) + list(extra)) or "$^", re.I)  # noqa: E731
    blocked, state, activist, commercial, assoc = rx("blocked"), rx("state"), rx("activist"), rx("commercial"), rx("association")
    names = [r"(?<!\w)" + re.escape(x["name"].lower()) + r"(?!\w)" for x in (cfg.get("feeds") or []) + (cfg.get("pages") or []) if x.get("name")]
    trusted = rx("trusted", names)
    owner, auto = verdicts

    def level(o):
        if "official" in (o.get("tags") or []) or o.get("cls") == "official":
            return "official"
        src = o.get("source") or ""
        mine = owner.get(src.strip().lower())
        if mine:
            return mine
        if state.search(src):
            return "state"
        if activist.search(src):
            return "activist"
        if commercial.search(src):
            return "commercial"
        if assoc.search(src):
            return "association"
        if o.get("cls") not in ("search", "", None) or trusted.search(src):
            return "press"
        return auto.get(src.strip().lower(), "unverified")
    return level, blocked


AI_LEVELS = ("official", "press", "association")   # the only levels an AI step may read


def vet_sources(out, cfg, verdicts=({}, {})):
    """the press searches' outlets sorted (the owner, 28 Nov. 2026, config/news_sources.json › vetting): a blocked outlet
    (off-topic, forum, social network) is never kept; every article gets a trust level, « official » (the official
    texts), « press » (a configured feed or trusted press), « state » (a government or state outlet), « activist » (militant
    or with a very marked political line), « commercial » (comparison sites, brokers, stock-market and data vendors),
    « association » (associations, NGOs, think tanks and trade bodies) or « unverified » (anything else). All but press
    and official show a badge; all but these and association are noai: never given to an AI step. An outlet the owner
    sorted on the site takes the owner's level; one in no list takes the morning task's (data/news_vetting.json).
    When a press outlet covers the same story it leads, and a paid lead gives way to a free press outlet."""
    level, blocked = trust_levels(cfg, verdicts)
    press = lambda o: level(o) in AI_LEVELS  # noqa: E731
    kept, dropped = [], 0
    for rec in out:
        others = [o for o in rec.get("other_sources") or [] if not blocked.search(o.get("source") or "")]
        if blocked.search(rec.get("source") or "") or not press(rec):
            lead = next((o for o in others if press(o)), None)
            if lead:            # a press outlet of the same story leads, with its own title and extract when it has them
                old = _other(rec, level)
                others = [o for o in others if o is not lead] + ([] if blocked.search(rec.get("source") or "") else [old])
                rec = dict(rec, source=lead["source"], link=lead["link"], cls=lead.get("cls") or "search", site=lead.get("site") or "",
                           title=lead.get("title") or rec["title"], snippet=lead.get("snippet", ""), date=lead.get("date") or rec["date"])
                if lead.get("noai"):
                    rec["noai"] = True
                else:
                    rec.pop("noai", None)
            elif blocked.search(rec.get("source") or ""):
                dropped += 1
                continue
        if PAYWALL.search(rec["source"] + " " + rec["link"]):
            free = next((o for o in others if press(o) and not PAYWALL.search(o["source"] + " " + o["link"])), None)
            if free:
                others = [o for o in others if o is not free] + [_other(rec, level)]
                rec = dict(rec, source=free["source"], link=free["link"], cls=free.get("cls") or "search", site=free.get("site") or "",
                           title=free.get("title") or rec["title"], snippet=free.get("snippet") or rec.get("snippet") or "", date=free.get("date") or rec["date"])
                if free.get("noai"):
                    rec["noai"] = True
        rec["other_sources"] = others
        rec["trust"] = level(rec)
        if rec["trust"] in ("state", "activist", "commercial", "unverified"):
            rec["noai"] = True
        if others:
            rec["group_n"] = 1 + len(others)     # the articles of the story, the one shown first included
        else:
            rec.pop("group_n", None)
        kept.append(rec)
    VETTING["blocked"] = blocked
    n = __import__("collections").Counter(r["trust"] for r in kept)
    print(f"  vetting: {dropped} article(s) of blocked outlets left out; trust levels {dict(n)}")
    return kept


# Story groups (the owner, 4 Dec. 2026: « regroupe si l'article dit la même chose. Deux articles avec S21 par exemple
# peuvent traiter des choses très différentes. Le meilleur article en vedette. »): articles are grouped only when they
# report the same fact (one announcement, one decision, one price move, one deal), not when they share a subject or a word.
# 1. candidate pairs: two outlets, published within 72 h, with close titles (4–5-gram cosine ≥ 0.25, dates left out) or a
#    distinctive name, code or number in common (one written in few titles of the run: « EDF » alone ties nothing);
# 2. the decision: the proxy's model reads date, outlet, title and extract of both and lists the pairs that report the
#    same fact (batches of AI_BATCH pairs, at most MAX_AI_PAIRS a run, the closest first); a second, stricter reading
#    checks the pairs it kept (the first alone merged two acquisitions, a vote and the law's signing). A pair needs both;
#    published more than 30 h apart it also needs nearly the same words. The answers are cached in data/news_groups.json
#    (keyed by the two links) so a pair is asked once. An article of an outlet an AI step may not read (noai, or a level
#    other than official, press, association) is never sent: its pairs, the pairs over the limit and all pairs when the
#    proxy fails follow the strict rule same_fact_rule(), not cached.
#    The AI reading is OFF unless the job sets NEWS_GROUPS_AI=1: the proxy runs on Workers AI's free allocation (10,000
#    neurons a day, shared with the newsletter, the digest and Ask), which a few hundred pairs used up on 4 Dec. 2026,
#    and the model still kept a few pairs that were only the same subject (S21 and S06-S10, a vote and the law's
#    signing). Without it, every pair follows the strict rule;
# 3. a group joins two groups only when each article of one was judged the same fact as more than half of the other
#    (A~B and B~C do not put C with A unless A~C too), never two articles of one outlet, all within 72 h;
# 4. the article shown first is the best one: official, then press, then association, then the others; free before paid;
#    a real extract; the first published; the most relevant. The others stay under other_sources with title, date and
#    extract, and the lead gets group_n (the number of articles).
GROUPS_CACHE = Path("data/news_groups.json")
GROUP_HOURS = 72          # a group spans at most 72 h
MAX_AI_PAIRS = 60         # pairs asked a run (about 15 runs a day); the rest wait for the next run, the rule meanwhile
AI_BATCH = 30             # pairs per call: on longer lists the model got careless toward the end (4 Dec. 2026)
TRUST_RANK = {"official": 3, "press": 2, "association": 1}
GROUPS_PROXY = "https://powerklock-ai.tom-s-remy.workers.dev"   # the AI proxy of the newsletter (scripts/news_digest.py)
GROUPS_ASK = """Tu tries les articles d'une veille énergie. Pour chaque paire [id, a, b], dis si les deux articles rapportent
LE MÊME FAIT précis : la même annonce, la même décision, le même mouvement de prix du même jour, le même contrat, la même
opération, le même rapport publié, éventuellement dans deux langues ou avec d'autres mots. C'est le même fait seulement si les
acteurs principaux (entreprise, autorité, projet) ET l'événement sont les mêmes.
Pas le même fait : deux articles qui partagent seulement un sujet, un pays ou un mot-clé ; deux acquisitions, deux financements
ou deux contrats d'entreprises différentes ; une même entreprise qui annonce deux choses ; deux bilans de marché de deux jours
différents. Exemple : deux articles sur le tarif S21, l'un sur sa révision et l'autre sur un recours en justice, sont deux
faits différents. Dans le doute : différents.
Réponds uniquement en JSON, sans texte autour : {"same": ["p1", "p7"]} avec les seuls identifiants des paires qui rapportent
le même fait ({"same": []} si aucune)."""
GROUPS_CHECK = """Tu vérifies des regroupements d'articles d'une veille énergie. Pour chaque paire [id, a, b], réponds « même
fait » seulement si les deux articles racontent exactement le même événement : le même acteur fait la même chose (la même
annonce, la même décision, le même accord, la même opération, le même chiffre publié, le même mouvement de prix le même
jour), éventuellement dans deux langues. Un lecteur qui a lu l'un n'apprendrait rien de nouveau sur l'événement principal en
lisant l'autre.
Pas le même fait : deux décisions ou annonces différentes d'un même acteur (Macron annonce 8 EPR2 / Macron soutient les petits
réacteurs) ; deux étapes d'un même dossier (le vote d'une assemblée puis la signature de la loi ; un projet puis la décision ;
une annonce puis une réaction, un éloge ou une protestation à son sujet) ; deux projets, deux financements, deux textes ou
deux accords différents ; deux pays différents ; un article général et un article précis.
Réponds uniquement en JSON : {"same": ["p1", "p4"]} avec les seuls identifiants des paires qui racontent le même fait
({"same": []} si aucune)."""


def _fold(t):
    import unicodedata
    return unicodedata.normalize("NFKD", (t or "").lower()).encode("ascii", "ignore").decode()


# dates in a title (« Point Marché Hebdo du 1 déc. 2026 », « Rapport de marché du 1 déc. 2026 ») tell nothing of the fact
_MONTHS = r"(?:janv|janvier|f[ée]vr|f[ée]vrier|mars|avr|avril|mai|juin|juil|juillet|ao[uû]t|sept|septembre|oct|octobre|nov|novembre|d[ée]c|d[ée]cembre|" \
          r"jan|january|feb|february|mar|march|apr|april|may|june?|july?|aug|august|sep|september|october|november|dec|december)"
_DATE_RE = re.compile(r"\b(?:\d{1,2}(?:er|st|nd|rd|th)?\s+" + _MONTHS + r"\b\.?(?:\s+(?:19|20)\d\d)?|" + _MONTHS + r"\b\.?\s+\d{1,2}(?:,?\s+(?:19|20)\d\d)?|(?:19|20)\d\d)", re.I)
# a market move (« Oil falls as… », « Le pétrole en baisse… »): such headlines come back every day in nearly the same words
_MARKET = re.compile(r"\b(oil|crude|brent|wti|gas|ttf|lng|power|electricity|prices?|stocks?|p[ée]trole|baril|brut|gaz|gnl|prix|[ée]lectricit[ée]|cours|bourse)\b", re.I)
_MOVE = re.compile(r"\b(rise[sn]?|rising|fall(s|en)?|jumps?|drops?|gains?|surges?|slips?|rebounds?|retreats?|extends?|edges?|climbs?|tumbles?|settles?|"
                   r"soars?|sinks?|steady|hausse|baisse|recule|grimpe|chute|monte|bondit|repli|flamb\w*|d[ée]gringol\w*)\b|%", re.I)


def _plain(t):
    return re.sub(r"\s+", " ", _DATE_RE.sub(" ", t or "")).strip()


def market_move(t):
    return bool(_MARKET.search(t or "") and _MOVE.search(t or ""))


def _title_vectors(titles):
    """TF-IDF of the titles' character 4–5-grams over the run (sublinear tf, smooth idf, unit length), as sklearn's
    TfidfVectorizer(analyzer="char_wb", ngram_range=(4, 5), sublinear_tf=True) makes them (no sklearn needed)"""
    from news_digest import _chargrams
    grams = [_chargrams(_fold(_plain(t))) for t in titles]
    df = {}
    for g in grams:
        for k in g:
            df[k] = df.get(k, 0) + 1
    n, vecs = len(titles), []
    for g in grams:
        v = {k: (1 + math.log(c)) * (math.log((1 + n) / (1 + df[k])) + 1) for k, c in g.items()}
        norm = math.sqrt(sum(x * x for x in v.values())) or 1.0
        vecs.append({k: x / norm for k, x in v.items()})
    return vecs


def _cos(a, b):
    if len(a) > len(b):
        a, b = b, a
    return sum(x * b[k] for k, x in a.items() if k in b)


def _key_tokens(title):
    """the title's names and codes (« Macron », « RTE », « S21 », « PPE3 ») and its numbers (« 900 »; a year is left
    out): what can tie two titles about the same fact, read as news_digest.same_story reads them"""
    from news_digest import _STOP, _words
    out = set()
    for w, name in _words(title):
        if w in _STOP or re.fullmatch(r"(19|20)\d\d", w):
            continue
        if re.fullmatch(r"\d+", w):
            if int(w) >= 10:
                out.add(w)
        elif name and (len(w) > 2 or re.search(r"\d", w)):
            out.add(w)
    return out


# (not « one », « un », « first », « premier »: too common in other senses)
_NUMWORDS = {"two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
             "third": 3, "fourth": 4, "fifth": 5, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "huit": 8, "dix": 10,
             "deuxième": 2, "troisième": 3}


def _numbers(t):
    """the numbers a title gives (« Two tankers », « 3rd tanker », « 1,5 GW », « $754m »), years and dates left out"""
    t = _plain(t).lower()
    got = {re.sub(r"[,.]", "", n).lstrip("0") for n in re.findall(r"\d+(?:[.,]\d+)?", t)}
    got |= {str(v) for w, v in _NUMWORDS.items() if re.search(r"\b" + w + r"\b", t)}
    return {n for n in got if n}


def same_fact_rule(ta, tb, cos=None, hours=0.0):
    """the strict rule, for the articles no AI step may read and when the proxy fails: nearly the same words (cosine of
    the titles' 4–5-grams, dates left out, ≥ 0.5), or the same story by news_digest.same_story with a number or code in
    common and a second distinctive word (« S21 » alone, « EDF » alone, a place or the sector's words never suffice). A market move (« Oil
    falls… ») comes back every day in the same words: only the same headline (≥ 0.7) within 24 h. More than 30 h apart
    (a new tanker hit in Hormuz, « to file for bankruptcy » then « files for bankruptcy »): only the same headline (≥ 0.8).
    A short title (« Energy security of supply », « maritime insurance Archives ») says too little: nearly the same words.
    Two titles giving numbers with none in common (« Two oil tankers catch fire » two days before « Three oil tankers
    catch fire ») tell two facts, unless the headline is the same; a number in one title only asks for close words."""
    from news_digest import chargram_cos, same_story
    cos = chargram_cos(_fold(_plain(ta)), _fold(_plain(tb))) if cos is None else cos
    na, nb = _numbers(ta), _numbers(tb)
    if na and nb and not na & nb and cos < 0.9:
        return False
    if bool(na) != bool(nb) and cos < 0.7:   # « Two oil tankers… » and « Oil tanker explodes… »: one count only
        return False
    if market_move(ta) or market_move(tb):
        return cos >= 0.7 and hours <= 24
    if hours > 30:
        return cos >= 0.8
    if min(len(_plain(ta).split()), len(_plain(tb).split())) < 5:
        return cos >= 0.9
    if cos >= 0.5:
        return True
    common = _key_tokens(ta) & _key_tokens(tb)
    num = {w for w in common if re.search(r"\d", w)}
    return bool(num) and same_story(ta, tb)     # same_story asks for a second distinctive word besides the number


def best_article(recs, level):
    """the article of a story shown first: trust (official, press, association, the others), free to read, with a real
    extract, the first published, the most relevant"""
    def key(r):
        sn = len(r.get("snippet") or "")
        return (TRUST_RANK.get(level(r), 0), not PAYWALL.search((r.get("source") or "") + " " + (r.get("link") or "")),
                2 if sn >= 120 else 1 if sn >= 40 else 0, -datetime.fromisoformat(r["date"]).timestamp(), r.get("impact") or 0)
    return max(recs, key=key)


def _other(r, level=None):
    """an article under other_sources: enough for the site to list it (title, outlet, link, date)"""
    o = {"source": r["source"], "link": r["link"], "cls": r.get("cls", ""), "title": r.get("title") or "", "date": r.get("date") or ""}
    if r.get("snippet"):
        o["snippet"] = r["snippet"][:300]
    if level:
        o["trust"] = level(r)
    if r.get("noai") or (level and level(r) not in AI_LEVELS):
        o["noai"] = True
    return o


def _pair_key(a, b):
    return "\n".join(sorted((a["link"], b["link"])))


def ask_same_facts(recs, pairs, system=GROUPS_ASK):
    """one call to the proxy: the pairs [(i, j)] of recs it says report the same fact (a set of (i, j)). Raises on any
    failure, so the caller falls back to the rule. Never given a record an AI step may not read (the caller sorts them)."""
    import urllib.request
    ids = {}
    for i, j in pairs:
        for k in (i, j):
            ids.setdefault(k, f"a{len(ids) + 1}")
    arts = [{"id": ids[k], "date": recs[k]["date"][:10], "media": recs[k]["source"], "titre": recs[k]["title"],
             "extrait": (recs[k].get("snippet") or "")[:160]} for k in ids]
    pid = {f"p{n + 1}": p for n, p in enumerate(pairs)}
    payload = {"articles": arts, "paires": [[q, ids[i], ids[j]] for q, (i, j) in pid.items()]}
    msg = {"max_tokens": 600, "system": system, "messages": [{"role": "user", "content": json.dumps(payload, ensure_ascii=False)}]}
    req = urllib.request.Request(GROUPS_PROXY, data=json.dumps(msg).encode(), headers={"Content-Type": "application/json", "User-Agent": "PowerKlock-news-groups"})
    r = json.load(urllib.request.urlopen(req, timeout=90))
    parts = [b.get("text") for b in r.get("content", []) if b.get("type") == "text"]
    ans = next((x for x in parts if isinstance(x, dict)), None)   # the proxy sometimes hands back the JSON already parsed
    if ans is None:
        m = re.search(r"\{.*\}", "".join(x for x in parts if isinstance(x, str)), re.S)
        if not m:
            raise ValueError("no JSON in the answer")
        ans = json.loads(m.group(0))
    same = ans.get("same")
    if not isinstance(same, list):
        raise ValueError("no « same » list in the answer")
    return {pid[str(q)] for q in same if str(q) in pid}


def ai_same_facts(recs, pairs, ask=ask_same_facts):
    """{pair: "yes" | "no"} for the pairs the AI could judge (a failed batch leaves its pairs out): "yes" when
    kept by the first reading AND by the check, "no" otherwise (the check also turned down true pairs: not a veto)"""
    first, out = set(), {}
    for k in range(0, len(pairs), AI_BATCH):
        batch = pairs[k:k + AI_BATCH]
        try:
            yes = ask(recs, batch, GROUPS_ASK)
        except Exception as e:
            print(f"  story groups: AI reading failed ({str(e)[:100]})")
            continue
        out.update({p: "no" for p in batch if p not in yes})
        first |= yes
    first = sorted(first)
    for k in range(0, len(first), AI_BATCH):
        batch = first[k:k + AI_BATCH]
        try:
            yes = ask(recs, batch, GROUPS_CHECK)
        except Exception as e:
            print(f"  story groups: AI check failed ({str(e)[:100]})")
            continue
        out.update({p: "yes" if p in yes else "no" for p in batch})
    return out


def cluster_stories(out, level=None, use_ai=True, now=None, cache_path=GROUPS_CACHE):
    """Group the records that report the same fact (see above). The best record stays, the others go under
    other_sources, so one card shows "+N sources" instead of near-duplicates. use_ai: False for the rule alone (tests),
    or a function standing for ask_same_facts."""
    level = level or (lambda r: "press")
    now = now or datetime.now(timezone.utc)
    if len(out) < 2:
        return out
    vecs = _title_vectors([r["title"] for r in out])
    toks = [_key_tokens(r["title"]) for r in out]
    df = {}
    for t in toks:
        for w in t:
            df[w] = df.get(w, 0) + 1
    rare = max(3, len(out) // 100)          # a name in more titles than this ties nothing by itself
    dates = [datetime.fromisoformat(r["date"]).timestamp() for r in out]
    readable = [not r.get("noai") and level(r) in AI_LEVELS for r in out]
    cands = {}
    for a in range(len(out)):
        for b in range(a + 1, len(out)):
            h = abs(dates[a] - dates[b]) / 3600
            if out[a]["source"] == out[b]["source"] or h > GROUP_HOURS:
                continue
            shared = {w for w in toks[a] & toks[b] if df[w] <= rare}
            c = _cos(vecs[a], vecs[b])
            if c >= 0.25 or shared:
                cands[(a, b)] = (c, c + 0.15 * len(shared), h)
    # the decision for each candidate pair: True (same fact) or False, and the pairs surely different (veto): turned down
    # by the AI's check, or a day or more apart with other words
    try:
        cache = json.loads(cache_path.read_text(encoding="utf-8")).get("pairs") or {}
    except (OSError, ValueError, AttributeError):
        cache = {}
    decided, veto, to_ask = {}, set(), []

    def rule(p):
        c, _, h = cands[p]
        ta, tb = out[p[0]]["title"], out[p[1]]["title"]
        decided[p] = same_fact_rule(ta, tb, c, h)
        if not decided[p] and h > 30 and (c < 0.7 or market_move(ta) or market_move(tb)):
            veto.add(p)
    for (a, b), (c, score, h) in cands.items():
        k = _pair_key(out[a], out[b])
        if not (readable[a] and readable[b]):
            rule((a, b))
        elif k in cache:
            decided[(a, b)] = bool(cache[k].get("same"))
            if cache[k].get("veto"):
                veto.add((a, b))
        else:
            to_ask.append(((a, b), score))
    to_ask.sort(key=lambda x: -x[1])
    asked = [p for p, _ in to_ask[:MAX_AI_PAIRS]] if use_ai else []
    judged = ai_same_facts(out, asked, use_ai if callable(use_ai) else ask_same_facts) if asked else {}
    for p, said in judged.items():
        c, _, h = cands[p]
        move = market_move(out[p[0]]["title"]) or market_move(out[p[1]]["title"])
        no = h > 30 and c < 0.7     # a day or more apart: a new step or a new move, unless the same words
        # the same headline at two outlets is the same fact, whatever the model said (it missed « Grid bottlenecks push
        # balancing costs to £740 million » twice), except a market move, told every day in the same words
        same = (said == "yes" and not no) or (c >= 0.8 and h <= 30 and not move)
        decided[p] = same
        if no and not same:
            veto.add(p)
        cache[_pair_key(out[p[0]], out[p[1]])] = {"same": same, "veto": p in veto, "at": now.isoformat(timespec="seconds")}
    for p, _ in to_ask:
        if p not in decided:            # over the call's limit, or the proxy failed: the strict rule, not cached
            rule(p)
    if use_ai:
        links = {r["link"] for r in out}
        keep = {k: v for k, v in cache.items() if all(x in links for x in k.split("\n"))}
        try:
            cache_path.write_text(json.dumps({"updated": now.isoformat(timespec="seconds"), "pairs": keep}, ensure_ascii=False, separators=(",", ":")))
        except OSError:
            pass
    # groups: the surest pairs first; two groups join only when no pair across them is surely different, each article of
    # one was judged the same fact as more than half the articles of the other (A and B the same, B and C the same: C
    # joins A and B only if also judged the same as A; a group of three takes a fourth judged the same as two of them),
    # no outlet comes twice and all stay within 72 h of each other
    group = {k: [k] for k in range(len(out))}
    of = list(range(len(out)))
    for a, b in sorted((p for p, ok in decided.items() if ok), key=lambda p: -cands[p][1]):
        ga, gb = of[a], of[b]
        if ga == gb:
            continue
        A, B = group[ga], group[gb]
        same = lambda x, y: decided.get((min(x, y), max(x, y)), False)  # noqa: E731
        if any((min(x, y), max(x, y)) in veto for x in A for y in B):
            continue
        if any(2 * sum(same(x, y) for y in B) <= len(B) for x in A) or any(2 * sum(same(x, y) for x in A) <= len(A) for y in B):
            continue
        if {out[x]["source"] for x in A} & {out[y]["source"] for y in B}:
            continue
        if max(dates[x] for x in A + B) - min(dates[x] for x in A + B) > GROUP_HOURS * 3600:
            continue
        group[ga] = A + B
        for y in B:
            of[y] = ga
        del group[gb]
    merged = []
    for g in sorted(group.values(), key=min):
        if len(g) == 1:
            merged.append(out[g[0]])
            continue
        recs = [out[k] for k in g]
        primary = best_article(recs, level)
        others = sorted((r for r in recs if r is not primary), key=lambda r: (-TRUST_RANK.get(level(r), 0), r["date"]))
        primary["tags"] = list(dict.fromkeys(primary["tags"] + [t for r in others for t in r["tags"]]))
        primary["countries"] = list(dict.fromkeys(primary["countries"] + [c for r in others for c in r["countries"]]))
        primary["countries_strict"] = merged_strict(recs)
        topics = set(primary.get("topics") or []) | {t for r in others for t in r.get("topics") or []}
        primary["topics"] = sorted(topics, key=lambda t: TOPIC_ORDER.index(t) if t in TOPIC_ORDER else len(TOPIC_ORDER))
        primary["impact"] = round(max(r["impact"] for r in recs) + 0.9 * math.log2(len(recs)), 2)   # covered by several outlets: the real story of the day (5 outlets: +2.1)
        primary["other_sources"] = [_other(r, level) for r in others]
        merged.append(primary)
    n = [r for r in merged if r.get("other_sources")]
    print(f"  story groups: {len(cands)} candidate pairs, {len(judged)} of {len(asked)} judged by the AI, "
          f"{sum(decided.values())} judged the same fact; {len(n)} groups of {sum(1 + len(r['other_sources']) for r in n)} articles")
    return merged


# Paid outlets: for each of their recent articles, the same story at outlets readable for free (titles and links only).
# First the outlets already collected (the story groups), else one press search on the title's key words; a result must
# share two key words with the title. Cached in data/news_free.json, so an article is searched again at most once after 12 h.
PAYWALL = re.compile(r"greenunivers|montel|wind ?power ?monthly|les echos|lesechos|contexte|recharge ?news|rechargenews|carbon ?pulse|carbon-pulse|"
                     r"financial times|\bft\.com|bloomberg|aef ?info|usine ?nouvelle|usinenouvelle", re.I)
# words too common in energy news to tie two articles together, and words a search does not need
GENERIC = set("wind power energy energie energetique solar solaire eolien eolienne eoliennes offshore france francais francaise french "
              "project projet projects projets prix price prices market marche marches electricite electricity says nouveau nouvelle "
              "first chief week semaine mwh eur gw mw year annee transition".split())
QUERY_SKIP = set("malgre comment pourquoi apres avant entre selon face aussi encore toujours amid after before over how why what "
                 "will could would should faces".split())
# recurring columns of the paid outlets: nothing to look for elsewhere
COLUMNS = re.compile(r"agenda de la transition|documents de la semaine|^round-up|^wind power patents|^montel news$|^l.essentiel", re.I)
FREE_CACHE = Path("data/news_free.json")
MAX_FREE_SEARCHES = 20


def _norm_words(t):
    import unicodedata
    t = unicodedata.normalize("NFKD", re.sub(r"\b(?:qu|[cdjlmnst])['’]", "", (t or "").lower())).encode("ascii", "ignore").decode()
    return {w for w in re.findall(r"[a-z0-9]+", t) if len(w) > 3 and w not in STOP and w not in GENERIC} | set(re.findall(r"\b[a-z]*\d[a-z0-9]+\b", t))


def _key_query(title):
    """the title's names and key words (capitalised words, then the longest), at most four: more would find nothing"""
    t = re.sub(r"\b(?:[Qq]u|[CDJLMNSTcdjlmnst])['’]", "", re.sub(r"\s*\[[^\]]*\]?\s*$", "", title or ""))   # elisions; a trailing [Marchés] tag
    toks = [w.strip("«»“”\"'’:,.()[]") for w in re.split(r"[\s/–]+", t)]
    plain = lambda w: (w.isupper() and w.lower() not in GENERIC) or (_norm_words(w) and not _norm_words(w) <= QUERY_SKIP)  # noqa: E731
    toks = [w for w in toks if len(w) > 2 and w.lower() not in STOP and not re.fullmatch(r"[\d.,%]+", w) and plain(w)
            and not re.fullmatch(r"\[?[A-Z]{1,2}\]?", w)]
    # names: a capital letter, except the first word of the title unless it is an acronym or has a digit
    caps = [w for k, w in enumerate(toks) if (w[:1].isupper() and (k or w.isupper() or len(toks) < 3)) or any(c.isdigit() for c in w)]
    rest = sorted((w for w in toks if w not in caps), key=len, reverse=True)
    return " ".join(list(dict.fromkeys(caps + rest))[:4])


def free_coverage(out, now):
    try:
        cache = json.loads(FREE_CACHE.read_text())
    except (OSError, ValueError):
        cache = {}
    searches = 0
    for rec in out:
        if not PAYWALL.search(rec["source"] + " " + rec["link"]) or COLUMNS.search(rec["title"]):
            continue
        found = [{"source": o["source"], "link": o["link"]} for o in rec.get("other_sources") or [] if not PAYWALL.search(o["source"] + " " + o["link"])]
        c = cache.get(rec["link"]) or {}
        age = (now - datetime.fromisoformat(rec["date"])).total_seconds() / 3600
        due = age <= 96 and (not c or (c.get("tries", 0) < 2 and (now - datetime.fromisoformat(c["at"])).total_seconds() > 12 * 3600))
        if not found and due and searches < MAX_FREE_SEARCHES:
            q, key = _key_query(rec["title"]), _norm_words(rec["title"])
            res = []
            if q:
                searches += 1
                time.sleep(3)
                try:
                    lang = "en" if re.search(r"montel|windpower", rec["source"], re.I) and not re.search(r"[éèàçù]", rec["title"]) else "fr"
                    for it in gnews(q, lang):
                        if PAYWALL.search(it["domain"] + " " + it["link"]) or VETTING["blocked"].search(it["domain"] or "") or len(key & _norm_words(it["title"])) < 2:
                            continue
                        if it["domain"] not in {r["source"] for r in res}:
                            res.append({"source": it["domain"], "link": it["link"], "title": it["title"]})
                except Exception as e:
                    print(f"  free coverage: {q!r}: {str(e)[:80]}")
            c = {"at": now.isoformat(timespec="seconds"), "tries": c.get("tries", 0) + 1, "free": res[:3]}
            cache[rec["link"]] = c
        found += [f for f in c.get("free") or [] if f["link"] not in {x["link"] for x in found} and not VETTING["blocked"].search(f.get("source") or "")]
        if found:
            rec["free"] = found[:3]
    links = {r["link"] for r in out}
    FREE_CACHE.write_text(json.dumps({k: v for k, v in cache.items() if k in links}, ensure_ascii=False, separators=(",", ":")))
    n = sum(1 for r in out if PAYWALL.search(r["source"] + " " + r["link"]))
    print(f"  free coverage: {sum(1 for r in out if r.get('free'))} of {n} paid articles, {searches} searches")


def main():
    now = datetime.now(timezone.utc)
    cfg = load_config()
    prefs = learn_prefs(os.environ.get("SUPABASE_DB_URL")) or load_prefs()
    out, status = [], []
    for src in cfg.get("feeds", []) + cfg.get("pages", []):
        try:
            if src.get("reader") == "parliament":     # several pages, each read at most once a day (read_parliament)
                items = read_parliament(src, now)
            else:
                r = requests.get(src["url"], headers=UA, timeout=25)
                r.raise_for_status()
                items = READERS[src["reader"]](r.content) if src.get("reader") else read_feed(src["url"], r)
            n = add_items(out, items, src, now, src.get("limit", PER_SOURCE))
            status.append({"name": src["name"], "kind": "page" if src.get("reader") else "feed", "url": src["url"], "ok": True, "n": n, "added": bool(src.get("added"))})
        except Exception as e:
            status.append({"name": src["name"], "kind": "page" if src.get("reader") else "feed", "url": src["url"], "ok": False, "error": str(e)[:120], "added": bool(src.get("added"))})
    press_search(out, cfg, now, status)
    for name, fn in (("OpenAlex", openalex_research), ("arXiv", arxiv_research), ("HAL", hal_research),
                     ("alertes e-mail", lambda t: mail_alerts(t, cfg.get("mail_alerts")))):
        try:
            n = add_items(out, fn(now), {"name": name, "cls": "research", "tags": ["research"]}, now, 25)
            status.append({"name": f"recherche : {name}", "kind": "research", "ok": True, "n": n})
        except Exception as e:
            status.append({"name": f"recherche : {name}", "kind": "research", "ok": False, "error": str(e)[:120]})
    for key, (name, cls, fn, tags, *extra) in PUBLISHERS.items():
        try:
            n = add_items(out, fn(now), {"name": name, "cls": cls, "tags": tags}, now, 20, extra[0] if extra else None)
            status.append({"name": name, "kind": "page", "ok": True, "n": n})
        except Exception as e:
            status.append({"name": name, "kind": "page", "ok": False, "error": str(e)[:120]})
    for key, (name, fn, tags) in OFFICIAL.items():
        try:
            n = add_items(out, fn(), {"name": name, "cls": "official", "tags": tags}, now, 30, {"official": True})
            status.append({"name": name, "kind": "official", "ok": True, "n": n})
        except Exception as e:
            status.append({"name": name, "kind": "official", "ok": False, "error": str(e)[:120]})
    for st in status:
        print(f"  {st['kind']:6s} {st['name'][:40]:40s} " + (f"{st['n']} items" if st["ok"] else "ERROR " + st["error"]))
    if not out:
        sys.exit("No news fetched — keeping the previous file.")
    tag_major(out)
    for rec in out:
        rec["impact"] = impact(rec, prefs)
        if {"official", "report"} & set(rec["tags"]):
            rec["theme"] = cons_theme(rec["title"])     # the same themes as the consultations (Official texts tab)
    verdicts = vetting_verdicts(os.environ.get("SUPABASE_DB_URL"))
    ai = os.environ.get("NEWS_GROUPS_AI") == "1"      # off by default: see « Story groups »
    out = vet_sources(group_major(cluster_stories(out, trust_levels(cfg, verdicts)[0], use_ai=ai, now=now)), cfg, verdicts)
    vetting_queue(out, verdicts[1], verdicts[0], now)
    free_coverage(out, now)
    out.sort(key=lambda i: i["date"], reverse=True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    cons, errs = consultations(now)
    if cons:   # keep the previous file when both sites failed
        CONSULT.write_text(json.dumps({"updated": now.isoformat(timespec="seconds"), "items": cons, "errors": errs}, ensure_ascii=False, separators=(",", ":")))
    print(f"  consultations: {sum(c['open'] for c in cons)} open, {len(cons)} listed" + (f" · {errs}" if errs else ""))
    # the newest articles, but official texts and reports of the last 30 days always stay: with many outlets, a Journal
    # officiel text of a few days back would otherwise fall out of the file
    month = (now - timedelta(days=30)).isoformat(timespec="seconds")
    # and the articles the morning brief chose today (data/newsletter_brief.json): the edition is built from this file,
    # so an article chosen at 05:50 must still be here at 06:00 (4 Dec. 2026: an OilPrice article without a date fell
    # to the bottom, was cut by MAX_ITEMS and the newsletter lost it)
    try:
        nb = json.loads((OUT.parent / "newsletter_brief.json").read_text())
        chosen = {a.get("link") for k in ("articles", "articles_week") for a in nb.get(k) or [] if isinstance(a, dict)}
        chosen |= set(nb.get("links") or []) | set(nb.get("links_week") or [])
    except (OSError, ValueError, AttributeError):
        chosen = set()
    # and every article of the editions of the last 7 days (data/newsletter_history.json): Monday's « articles of the
    # week » are chosen among them, and the next days must know what was sent (7 Dec. 2026: half of the weekend's
    # articles had left the file by Monday, cut by MAX_ITEMS or hidden under another article of their group)
    try:
        week = (now - timedelta(days=7)).date().isoformat()
        hist = json.loads((OUT.parent / "newsletter_history.json").read_text()).get("days") or {}
        chosen |= {l for d, v in hist.items() if d >= week for l in (v.get("links") or [])}
    except (OSError, ValueError, AttributeError):
        pass
    chosen.discard(None)
    picked = lambda r: r["link"] in chosen or any(o.get("link") in chosen for o in r.get("other_sources") or [])  # noqa: E731
    # and the last 36 hours whatever their rank: the morning task reads the feed at 05:50 and pushes its brief a few
    # minutes later, and a run in between cut an article it had just chosen (8 Dec. 2026)
    fresh = (now - timedelta(hours=36)).isoformat(timespec="seconds")
    # at least since the last e-mail sent (data/newsletter_sent.json › daily, 07:00 Paris): Monday's letter chooses among
    # everything since Friday's, and Saturday's and Sunday's editions are the site's only (the owner, 10 Dec. 2026)
    try:
        sent = json.loads((OUT.parent / "newsletter_sent.json").read_text()).get("daily")
        if sent:
            since = datetime.fromisoformat(sent + "T07:00:00").replace(tzinfo=__import__("zoneinfo").ZoneInfo("Europe/Paris")).astimezone(timezone.utc).isoformat(timespec="seconds")
            fresh = min(fresh, since)
    except (OSError, ValueError, AttributeError, TypeError):
        pass
    # and the previous run's articles of those 36 hours, and the chosen ones, even when their source no longer returns
    # them (the owner, 10 Dec. 2026: a press search's window moves, and articles seen at 05:50 had left the file at
    # 05:52, the 36-hour rule only keeping what this run fetched); an article already here, or told by a group of this
    # run, is not added twice
    try:
        prev = json.loads(OUT.read_text()).get("items") or []
    except (OSError, ValueError, AttributeError):
        prev = []
    have = {r["link"] for r in out} | {o.get("link") for r in out for o in r.get("other_sources") or []}
    carried = [r for r in prev if isinstance(r, dict) and r.get("link") and r["link"] not in have
               and (str(r.get("date") or "") >= fresh or picked(r))]
    for r in carried:
        r.setdefault("tags", [])
    out += carried
    if carried:
        print(f"  carried over from the previous run: {len(carried)} articles")
    keep = [r for r in out if (r["date"] >= month and ({"official", "report", "research"} & set(r["tags"]))) or picked(r) or r["date"] >= fresh]
    rest = [r for r in out if r not in keep][: max(0, MAX_ITEMS - len(keep))]
    items = sorted(keep + rest, key=lambda i: i["date"], reverse=True)
    OUT.write_text(json.dumps({"updated": now.isoformat(timespec="seconds"), "items": items, "sources": status},
                              ensure_ascii=False, separators=(",", ":")))
    print(f"Wrote {OUT}: {len(items)} items ({len(keep)} official texts and reports kept)")


if __name__ == "__main__":
    main()
