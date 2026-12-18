"""One writer for the day's market analysis (the owner, 10 and 12 Dec. 2026): the conventions of written market readings
(scripts/market_conv.py), the day's market context built from the morning brief without AI (scripts/market_digest.py) and
the TV screen's context (scripts/build_tv.py › ctx), without network.

- the effect sign of each cause, French and English, with « malgré » and a negation (« effacé le retour du froid »);
- the tone check of a topic and its arrow (topic_tone: the net effect of its causes, flat when they offset);
- market_digest on a fixture: the context topics ARE the brief's topics (same order, same words), each with its arrow;
  no brief of the day, no context; the afternoon line « Depuis ce matin » from the site's files; the week-ahead bubbles
  from the 7-day price move (±1 %); no network call (the source imports nothing that reaches one, and a build with
  sockets disabled works);
- the TV merge: the markets-and-world subjects of the context only;
- the gas plant cost TTF / 0.4913 + 0.411 x EUA (the clean spark convention) and the nuclear signal against the operator's forecast.
"""
import json
import os
import socket
import sys
import tempfile
from datetime import date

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

# ── a topic's arrow: the net effect of its causes ──
ARROWS = [
    ("Le spot remonte à 190 €/MWh, avec un vent d'environ 30 % sous sa normale.", "up"),
    ("Le nucléaire disponible recule nettement, 7,8 GW sous la prévision de l'exploitant.", "up"),
    ("Le gaz a reculé de 5 % vendredi, à 74 €/MWh.", "down"),
    ("Malgré le froid, le retour du vent fait baisser les prix.", "down"),
    ("Le retour du vent compense le froid.", "flat"),
    ("Le spot est en hausse de 4 % sur vendredi.", "up"),
    ("Huit réacteurs EPR2 annoncés.", "flat"),
]
for text, want in ARROWS:
    check(MC.topic_tone(text) == want, f"arrow of « {text} »: {MC.topic_tone(text)} (want {want})")

# ── market_digest on a fixture: the brief's topics, the afternoon line, the week ahead from prices, no network ──
D = date(2026, 12, 12)
tmp = tempfile.mkdtemp()
os.makedirs(os.path.join(tmp, "history", "daily"))
def put(rel, obj):
    with open(os.path.join(tmp, rel), "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False)
days = [f"2026-12-{d:02d}" for d in range(1, 13)]
FX_BRIEF = {"asof": "2026-12-12", "written": "2026-12-12T04:50:00+00:00", "daily": [
    {"topic": "Spot", "topic_en": "Spot", "text": "Le spot remonte à 190 €/MWh, avec un vent d'environ 30 % sous sa normale.", "text_en": "The spot rises to 190 €/MWh, with wind 30 % below normal."},
    {"topic": "Nucléaire", "topic_en": "Nuclear", "text": "Le nucléaire disponible recule, à environ 48,9 GW, sous la prévision de l'exploitant.", "text_en": "Available nuclear falls to about 48.9 GW, below the operator's forecast."},
    {"topic": "Gaz", "topic_en": "Gas", "text": "Le gaz a reculé de 5 % vendredi, à 74 €/MWh.", "text_en": "Gas fell 5 % on Friday, to 74 €/MWh."}]}
put("newsletter_brief.json", FX_BRIEF)
put("history/commodities_series.json", {"series": {
    "ttf": {"points": [[d, 80.0] for d in days[:-1]] + [["2026-12-12", 76.0]]},      # −5 % on the day, −5 % on 7 days
    "brent": {"points": [[d, 90.0 + 0.1 * i] for i, d in enumerate(days)]},           # +0,8 % on 7 days: steady
    "eua": {"points": [[d, 80.0 + i] for i, d in enumerate(days)]},                   # +8,6 %: rising
    "fr_nuc_avail": {"points": [[d, 50000.0] for d in days[:-1]] + [["2026-12-12", 49700.0]]}}})
put("history/fr_market_calchain.json", {"FR": {"years": {"2027": {"dates": days, "values": [120.0] * 11 + [114.0]}}}})
put("history/daily/2026-12-12.json", {"zones": {"FR": {"avg": 190.0}}})
put("history/daily/2026-12-13.json", {"zones": {"FR": {"avg": 171.0}}})
real_socket, MD.DATA = socket.socket, tmp
def no_net(*a, **k):
    raise RuntimeError("network call in market_digest")
socket.socket = no_net
try:
    os.environ["DIGEST_SINCE"] = "0"
    morning = MD.build(D, prev={})
    os.environ["DIGEST_SINCE"] = "1"
    evening = MD.build(D, prev=morning)
    put("newsletter_brief.json", dict(FX_BRIEF, asof="2026-12-11"))
    stale = MD.build(D, prev={})
finally:
    socket.socket = real_socket
    del os.environ["DIGEST_SINCE"]
mc = morning["context"]
check([(c["topic"], c["topic_en"], c["text"], c["text_en"]) for c in mc] == [(b["topic"], b["topic_en"], b["text"], b["text_en"]) for b in FX_BRIEF["daily"]],
      f"the context topics are the brief's topics, word for word: {[c['topic'] for c in mc]}")
check([c["tone"] for c in mc] == ["up", "up", "down"], f"one arrow per topic, from its causes: {[c['tone'] for c in mc]}")
check(morning["engine"] == "brief" and morning["brief_written"] == FX_BRIEF["written"], "engine « brief »")
check(not any(c.get("kind") == "since" for c in mc), "no « depuis ce matin » line in the morning")
ev = evening["context"]
check(ev[:-1] == mc and ev[-1].get("kind") == "since" and ev[-1]["topic"] == "Depuis ce matin" and ev[-1]["topic_en"] == "Since this morning", f"the afternoon line comes after the brief's topics: {ev[-1]}")
check("171" in ev[-1]["text"] and "−10\u00a0% sur aujourd'hui" in ev[-1]["text"] and "−5,0\u00a0% sur la veille" in ev[-1]["text"] and "49,7\u00a0GW (+0,8\u00a0GW depuis ce matin)" in ev[-1]["text"],
      f"tomorrow's day-ahead and the TTF with their moves, nuclear against the brief's 48,9 GW: {ev[-1]['text']}")
check("Tomorrow's day-ahead 171 €/MWh (−10 % on today)" in ev[-1]["text_en"] and ev[-1]["tone"] == "down", f"the line in English, its tone from the day-ahead: {ev[-1]}")
check(stale["context"] == [], "a brief from another day: no context")
ol = morning["outlook"]
check({k: v["tone"] for k, v in ol.items()} == {"power": "down", "gas": "down", "oil": "flat", "carbon": "up"}, f"week-ahead bubbles from the 7-day move, ±1 %: {ol}")
check(ol["power"]["text"].startswith("Cal 27 en baisse de 5,0") and "sur la semaine" in ol["power"]["text"] and ol["oil"]["text_en"].startswith("Brent steady over 7 days"),
      f"week-ahead sentences: {ol['power']['text']} / {ol['oil']['text_en']}")
src_md = open(os.path.join(ROOT, 'scripts', 'market_digest.py'), encoding='utf-8').read()
check(not any(w in src_md for w in ("urllib", "requests", "http", "socket", "PROXY", "ANTHROPIC")), "market_digest.py reaches no network and calls no AI")
fm = open(os.path.join(ROOT, 'scripts', 'fetch_market_notes.py'), encoding='utf-8').read()
check("market_digest.run" not in fm, "the market notes no longer write the context")

# ── the TV merge: the context's markets-and-world subjects ──
ctx = [{"topic": "Spot", "text": "Le retour du vent fait chuter le spot.", "tone": "down"},
       {"topic": "Gaz et Ormuz", "text": "Le gaz a rebondi après l'attaque d'un méthanier qatari dans le détroit d'Ormuz.", "tone": "up"},
       {"topic": "Carbone", "text": "Le CO₂ monte.", "tone": "up"}]
m = MC.merge_topics(ctx, [])
check([x["topic"] for x in m] == ["Gaz et Ormuz", "Carbone"], f"the TV keeps the markets-and-world subjects: {[x['topic'] for x in m]}")
check(m[0]["tone"] == "up", "the TV keeps the context's tone")
src = open(os.path.join(ROOT, 'scripts', 'build_tv.py'), encoding='utf-8').read()
check("MC.merge_topics(" in src, "build_tv.py builds the TV context with market_conv.merge_topics")
tv = open(os.path.join(ROOT, 'tv', 'index.html'), encoding='utf-8').read()
# the old weather-factors page (brunchPage), no longer shown since the screen's redesign, was removed (the owner, 10 Dec.
# 2026: « Ok supprime »): it must not come back half-wired, calling elements the screen no longer has
check("brunchPage" not in tv and "$('fx')" not in tv and "$('geo')" not in tv, "no page drawing into elements the TV screen lacks")

# ── gas plant cost and nuclear signal ──
check(abs(MC.gas_plant_cost(40, 80) - (40 / 0.4913 + 0.411 * 80)) < 1e-9, "gas plant cost = TTF / 0.4913 + 0.411 x EUA")
check(MC.gas_plant_cost(None, 80) is None, "no cost without a price")
check(abs(MC.gas_effect(10) - 10 / 0.4913) < 1e-9 and abs(MC.co2_effect(10) - 4.11) < 1e-9, "sensitivities")
check(MC.nuclear_signal(52.8, 55.4) == 1 and MC.nuclear_signal(56.0, 54.0) == -1 and MC.nuclear_signal(55.0, 55.4) == 0, "nuclear signal against the forecast")
import news_letter as NL  # noqa: E402
check(NL.GAS_EFF == MC.GAS_EFF and NL.GAS_CO2 == MC.GAS_CO2, "PowerBrunch uses the shared convention")

if errors:
    print('\n'.join('✗ ' + e for e in errors))
    sys.exit(1)
print(f'✓ market conventions: {len(SIGNS)} effect signs, {len(POST)} tone checks, {len(ARROWS)} arrows, context = morning brief, no network')
