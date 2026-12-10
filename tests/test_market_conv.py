"""One reading of the day (the owner, 10 Dec. 2026): the conventions of written market readings (scripts/market_conv.py),
the Expert view's post-check (scripts/market_digest.py › post_check) and the TV screen's merge of the morning brief with
the Expert view (scripts/build_tv.py › ctx), without network and without AI.

- the effect sign of each cause, French and English, with « malgré » and a negation (« effacé le retour du froid »);
- the tone post-check: a tone against its main cause is turned and logged, « flat » and a text with no cause are kept;
- the week-ahead check (« devrait modérer » is not « up ») and the horizon (« stables sur la semaine »);
- a digest topic reading the brief's subject the other way is left out while two topics remain;
- the TV merge: the brief's topics first, the digest's only for a subject the brief does not cover;
- the gas plant cost TTF / 0.5 + 0.37 x EUA and the nuclear signal against the operator's forecast;
- the prompt, built offline on the repository's data, carries the brief and the conventions.
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
os.chdir(ROOT)
import market_conv as MC  # noqa: E402
import market_digest as MD  # noqa: E402

errors = []


def check(ok, what):
    if not ok:
        errors.append(what)


# ── effect signs ──
SIGNS = [
    ("Le retour du vent fait chuter le spot à 214 €/MWh.", "wind", "down"),
    ("Le manque de vent et le froid portent le spot.", "wind", "up"),
    ("La disponibilité du parc nucléaire est de 52,7 GW, soit 3,2 GW de plus qu'il y a 7 jours, ce qui fait baisser les prix.", "nuclear", "down"),
    ("Le nucléaire disponible reste 2,6 GW sous la prévision de l'exploitant.", "nuclear", "up"),
    ("Les prévisions ont effacé le retour du froid annoncé pour le 13.", "temperature", "down"),
    ("La douceur fait reculer la consommation.", "temperature", "down"),
    ("Le gaz a rebondi à 79 €/MWh après l'attaque d'un méthanier.", "gas", "up"),
    ("Le gaz recule à 72 €/MWh, les stocks remontent.", "gas", "down"),
    ("Le CO₂ monte à 82 €/t.", "co2", "up"),
    ("Malgré le retour du vent, le froid fait monter la consommation.", "temperature", "up"),
    ("Wind returns and French prices fall.", "wind", "down"),
    ("Available nuclear is 2.6 GW below the operator's forecast.", "nuclear", "up"),
]
for text, key, tone in SIGNS:
    m = MC.main_cause(text)
    check(m is not None and m[0] == key and MC.tone_of(text) == tone, f"main cause of « {text} »: {m}, tone {MC.tone_of(text)} (want {key}, {tone})")
check(MC.main_cause("Emmanuel Macron a annoncé huit réacteurs EPR2.") is None, "no cause in an announcement")

# ── the tone post-check ──
POST = [
    ("up", "Le retour du vent fait baisser le spot.", "down", True),
    ("down", "Le froid fait monter la consommation.", "up", True),
    ("down", "Malgré le froid, le retour du vent fait baisser les prix.", "down", False),
    ("up", "Malgré le retour du vent, le froid fait monter la consommation.", "up", False),
    ("flat", "Le retour du vent compense le froid.", "flat", False),
    ("up", "Huit réacteurs EPR2 annoncés.", "up", False),
]
for tone, text, want, changed in POST:
    got, note = MC.check_tone(tone, text)
    check(got == want and (note is not None and "→" in note) == changed, f"post-check « {text} » {tone}: {got}, {note} (want {want})")
check(MC.check_tone("down", "La disponibilité nucléaire progresse de 3 GW. La consommation est élevée en raison du froid.")[1] == "causes of both signs without « malgré »",
      "a topic mixing both signs without « malgré » is flagged")

# ── week ahead: tone follows the sentence, horizon added ──
check(MC.check_outlook("up", "La reprise des exportations du Golfe devrait modérer les cours du brut")[0] == "down", "« modérer » is down")
check(MC.check_outlook("up", "Les tensions devraient maintenir les prix du gaz élevés")[0] == "up", "no single direction: tone kept")
check(MC.add_horizon("Les prix devraient rester stables en raison du nucléaire", "week") == "Les prix devraient rester stables sur la semaine en raison du nucléaire", "horizon after « stables »")
check(MC.add_horizon("Prices should stay stable.", "week", en=True) == "Prices should stay stable over the week.", "horizon in English")
check(MC.add_horizon("Le gaz reste stable sur la semaine.", "week") == "Le gaz reste stable sur la semaine.", "a horizon already said is kept")
check(MC.add_horizon("Les tensions sur les stocks maintiennent le gaz élevé", "week") == "Les tensions sur les stocks maintiennent le gaz élevé", "no direction word: unchanged")

# ── the digest's post-check against the morning brief ──
logs = []
brief = {"topics": [{"topic": "Météo", "text": "Les prévisions ont effacé le retour du froid annoncé pour le 13.", "effect_on_prices": "down"},
                    {"topic": "Gaz et Ormuz", "text": "Le gaz a rebondi après l'attaque d'un méthanier qatari dans le détroit d'Ormuz.", "effect_on_prices": "up"}]}
ctx = [{"topic": "France", "text": "La consommation est élevée en raison du froid.", "tone": "down"},
       {"topic": "Golfe", "text": "Les attaques dans le détroit d'Ormuz entretiennent la prime de risque.", "tone": "up"},
       {"topic": "Norvège", "text": "Des pannes en Norvège réduisent les flux de gaz.", "tone": "up"}]
look = {"oil": {"tone": "up", "text": "La reprise des exportations devrait modérer le brut", "text_en": "Exports resuming should ease crude"},
        "power": {"tone": "flat", "text": "Les prix devraient rester stables", "text_en": "Prices should stay stable"}}
c2, l2 = MD.post_check([dict(x) for x in ctx], json.loads(json.dumps(look)), brief, log=logs.append)
check([x["topic"] for x in c2] == ["Golfe", "Norvège"], f"the topic against the brief (cold) is left out: {[x['topic'] for x in c2]}")
check(any("tone down → up" in x for x in logs), f"the France tone is turned and logged: {logs}")
check(l2["oil"]["tone"] == "down" and l2["power"]["text"].endswith("stables sur la semaine") and l2["power"]["text_en"].endswith("stable over the week"),
      f"week ahead checked: {l2}")
c3, _ = MD.post_check([dict(x) for x in ctx[:2]], {}, brief, log=logs.append)
check(len(c3) == 2, "two topics are never cut to one")
c4, _ = MD.post_check([{"topic": "France", "text": "Depuis ce matin, le froid revient dans les prévisions et la consommation monte.", "tone": "up"}] + [dict(x) for x in ctx[1:]], {}, brief, log=logs.append)
check(len(c4) == 3, "an update said « Depuis ce matin » is kept")

# ── the TV merge ──
digest = [{"topic": "France", "text": "Le nucléaire progresse.", "tone": "down"},
          {"topic": "Golfe", "text": "Les attaques dans le détroit d'Ormuz entretiennent la prime de risque.", "tone": "down"},
          {"topic": "Norvège", "text": "Des pannes en Norvège réduisent les flux de gaz.", "tone": "up"},
          {"topic": "Carbone", "text": "Le CO₂ monte.", "tone": "up"}]
day = [{"topic": "Spot", "text": "Le retour du vent fait chuter le spot."},
       {"topic": "Gaz et Ormuz", "text": "Le gaz a rebondi après l'attaque d'un méthanier qatari dans le détroit d'Ormuz."},
       {"topic": "Nucléaire", "text": "Huit EPR2 annoncés."}]
m = MC.merge_topics(day, digest)
check([(x["topic"], x["from"]) for x in m] == [("Gaz et Ormuz", "brief"), ("Norvège", "digest"), ("Carbone", "digest")],
      f"brief first, digest only for subjects the brief leaves: {[(x['topic'], x['from']) for x in m]}")
check(m[0]["tone"] == "up", "the brief's topic takes the tone of its main cause")
check(not any(x["topic"] == "Golfe" for x in m), "the Gulf read by both: the brief's reading only")
check(MC.merge_topics([], digest)[0]["topic"] == "Golfe", "no brief: the digest's topics (France left out)")
src = open(os.path.join(ROOT, 'scripts', 'build_tv.py'), encoding='utf-8').read()
check("MC.merge_topics(" in src, "build_tv.py builds the TV context with market_conv.merge_topics")
tv = open(os.path.join(ROOT, 'tv', 'index.html'), encoding='utf-8').read()
# the old weather-factors page (brunchPage), no longer shown since the screen's redesign, was removed (the owner, 10 Dec.
# 2026: « Ok supprime »): it must not come back half-wired, calling elements the screen no longer has
check("brunchPage" not in tv and "$('fx')" not in tv and "$('geo')" not in tv, "no page drawing into elements the TV screen lacks")

# ── gas plant cost and nuclear signal ──
check(abs(MC.gas_plant_cost(40, 80) - (80 + 29.6)) < 1e-9, "gas plant cost = TTF / 0.5 + 0.37 x EUA")
check(MC.gas_plant_cost(None, 80) is None, "no cost without a price")
check(MC.gas_effect(10) == 20 and abs(MC.co2_effect(10) - 3.7) < 1e-9, "sensitivities")
check(MC.nuclear_signal(52.8, 55.4) == 1 and MC.nuclear_signal(56.0, 54.0) == -1 and MC.nuclear_signal(55.0, 55.4) == 0, "nuclear signal against the forecast")
import news_letter as NL  # noqa: E402
check(NL.GAS_EFF == MC.GAS_EFF and NL.GAS_CO2 == MC.GAS_CO2, "PowerBrunch uses the shared convention")

# ── the prompt, offline, on the repository's data ──
b = json.load(open(os.path.join(ROOT, 'data', 'newsletter_brief.json'), encoding='utf-8'))
os.environ["DIGEST_DAY"] = b["asof"]
p = MD.build_payload()
check(p.get("morning_brief") and len(p["morning_brief"]["topics"]) == len([x for x in b["daily"] if x.get("text")]), "the brief is in the prompt")
check(isinstance((p.get("since_brief") or {}).get("changed"), list), "what changed since the brief is listed")
check("Depuis ce matin" in MD.SYSTEM and "TTF / 0,5 + 0,37 × EUA" in MD.SYSTEM and "malgré" in MD.SYSTEM, "the conventions are in the prompt")
check("gas_plant_cost_eur_mwh" in p["market_figures"] or not p["market_figures"].get("ttf"), "the gas plant cost is given by the convention")
del os.environ["DIGEST_DAY"]

if errors:
    print('\n'.join('✗ ' + e for e in errors))
    sys.exit(1)
print(f'✓ market conventions: {len(SIGNS)} effect signs, {len(POST)} tone checks, brief before digest on the TV, prompt built offline')
