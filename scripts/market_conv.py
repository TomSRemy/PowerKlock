"""The site's conventions for written market readings (the owner, 10 Dec. 2026: one reading of the day, the same
reasoning everywhere). js/pk-market-conv.js holds the same rules for the pages; this is their Python mirror for the jobs
that write or check text (scripts/market_digest.py, scripts/news_letter.py, scripts/build_tv.py).

  gas plant cost   TTF / 0.5 + 0.37 x EUA, in €/MWh (a combined cycle of 50 % efficiency emitting 0.37 t CO2 per MWh)
  effect signs     more nuclear, wind, solar, hydro or imports push French prices DOWN; cold, higher load, dearer gas or
                   CO2 push them UP; a reading mixing both says « malgré » and takes the sign of its main cause
  nuclear signal   available capacity against the operator's forecast: below the forecast supports prices
  horizon          « stable », « hausse », « baisse » name what they are measured against (« sur la journée »,
                   « sur la semaine »)
  units            in full (€/MWh, €/t, GW, $/b), never a bare €
"""
import re

GAS_EFF, GAS_CO2 = 0.5, 0.37


def gas_plant_cost(ttf, eua):
    """€/MWh of power from a gas plant: TTF / 0.5 + 0.37 x EUA; None when a price is missing"""
    if ttf is None or eua is None:
        return None
    return ttf / GAS_EFF + GAS_CO2 * eua


def gas_effect(d_ttf):
    """what a TTF move (€/MWh of gas) does to the gas plant's cost (€/MWh of power)"""
    return d_ttf / GAS_EFF


def co2_effect(d_eua):
    """what an EUA move (€/t) does to the gas plant's cost (€/MWh of power)"""
    return GAS_CO2 * d_eua


def nuclear_signal(available, forecast, dead=1.0):
    """+1 when the available nuclear is below the operator's forecast by more than `dead` (same unit: it supports
    prices), -1 when above (it eases them), 0 in between or when a figure is missing"""
    if available is None or forecast is None:
        return 0
    gap = forecast - available
    return 1 if gap > dead else -1 if gap < -dead else 0


HAS_HORIZON = re.compile(r"(?i)\b((sur|over|on) (la|une|the|a|this) (journée|semaine|week|day)|cette semaine|this week|aujourd'hui|today|"
                         r"demain|tomorrow|(sur|over) (\d+|un|une|sept|7|deux|trois) (jours?|days?|semaines?|weeks?|mois|months?)|d'ici)")
DIRECTION_FR = re.compile(r"(?i)\b(stables?|(en|à la) (hausse|baisse))\b")
DIRECTION_EN = re.compile(r"(?i)\b(stable|steady|flat|rise|rises|fall|falls|higher|lower)\b")
HORIZON = {"day": ("sur la journée", "over the day"), "week": ("sur la semaine", "over the week")}


def add_horizon(text, horizon, en=False):
    """« … resteront stables » → « … resteront stables sur la semaine » when no horizon is said (a trailing full stop kept)"""
    t = str(text or "").strip()
    if not t:
        return t
    words = HORIZON[horizon][1 if en else 0]
    if HAS_HORIZON.search(t):
        return t
    rx = DIRECTION_EN if en else DIRECTION_FR
    return rx.sub(lambda m: m.group(0) + " " + words, t, count=1)


# ── the causes a sentence names, and the way each moves French power prices ──
# (key, sign, pattern): +1 pushes prices up, -1 pulls them down. French and English; where two overlap, the one that starts
# first wins, then the nearest direction word. A cause after « malgré » / « despite » (up to the next comma or full stop) is the minor one; a cause after a
# negation (« effacé le retour du froid », « sans le retour du vent ») is read the other way.
_W = r"(?:[^.;:]|(?<=\d)\.(?=\d)){0,80}?"   # within the sentence (a decimal point « 2.6 » does not end it)
CAUSES = [
    # nuclear
    ("nuclear", -1, r"\b(plus|davantage) de (nucl[ée]aire|réacteurs?)"),
    ("nuclear", -1, r"\b(retours?|redémarrages?|reprises?|remise en service) (de|du|des|d')\s?(\w+ )?(réacteurs?|tranches?|nucl[ée]aire)"),
    ("nuclear", -1, r"\bnucl[ée]aire" + _W + r"(remonte|progresse|en hausse|revient|se renforce|de plus|au-dessus de (la )?(sa )?prévision|gagne)"),
    ("nuclear", +1, r"\bnucl[ée]aire" + _W + r"(sous (la )?(sa )?prévision|en baisse|recule|de moins|baisse(?!r)|perd|manque)"),
    ("nuclear", +1, r"\bmoins de (nucl[ée]aire|réacteurs?)"),
    ("nuclear", +1, r"\b(arrêts?|pannes?|grèves?|indisponibilités?|prolongations?)( \w+){0,3} (de |du |des |d')?(\w+ )?(réacteurs?|tranches?|nucl[ée]aire)"),
    ("nuclear", -1, r"\bmore nuclear|\bnuclear" + _W + r"(rises|recovers|returns|up by|above (the )?(operator'?s )?forecast)|\breactors? (return|restart)"),
    ("nuclear", +1, r"\bless nuclear|\bnuclear" + _W + r"(falls|down by|below (the )?(operator'?s )?forecast|outages?)|\breactor outages?"),
    # wind
    ("wind", -1, r"\b(retour|regain|hausse|plus|renforcement) d[ue]s? vent|\bvent" + _W + r"(fort|soutenu|revient|au-dessus|supérieur|abondant|se renforce|repasse au-dessus)"),
    ("wind", -1, r"\béolien\w*" + _W + r"(fort|en hausse|abondant|record|au-dessus|progresse)|\bplus d'éolien"),
    ("wind", +1, r"\b(manque|peu|absence|faiblesse|moins|chute|recul) d[eu]s? vent|\bvent" + _W + r"(faible|absent|sous la normale|recule|retombe|manque|tombe)"),
    ("wind", +1, r"\béolien\w*" + _W + r"(faible|en baisse|recule|au plus bas)|\bmoins d'éolien"),
    ("wind", -1, r"\b(more|strong|higher|return of( the)?) wind|\bwind (returns|picks up|above)|\bwindy"),
    ("wind", +1, r"\b(little|low|weak|less|lack of) wind|\bwind (drops|falls|below)|\bcalm weather"),
    # solar
    ("solar", -1, r"\b(plus de|davantage de) (solaire|soleil)|\bsolaire" + _W + r"(fort|record|en hausse|abondant)|\bensoleillement" + _W + r"(fort|élevé|abondant)"),
    ("solar", +1, r"\b(moins de|peu de) (solaire|soleil)|\bsolaire" + _W + r"(faible|en baisse)"),
    ("solar", -1, r"\bmore solar|\bstrong solar|\bsunny"),
    # hydro
    ("hydro", -1, r"\b(plus d'|davantage d')hydraulique|\bhydraulique" + _W + r"(en hausse|abondant|forte)|\b(fortes )?pluies|\bfonte des neiges"),
    ("hydro", +1, r"\bréservoirs?" + _W + r"(bas|au plus bas|sous la normale|en baisse)|\bsécheresse|\bhydraulique" + _W + r"(faible|en baisse)"),
    ("hydro", -1, r"\bmore hydro|\bheavy rain"),
    ("hydro", +1, r"\b(low|record-low) (hydro )?reservoirs?|\bdrought"),
    # imports / exports
    ("imports", -1, r"\b(plus d'|davantage d')importations?|\bimportations?" + _W + r"(en hausse|abondantes|fortes)|\bmore imports"),
    ("imports", +1, r"\bexportations?" + _W + r"(fortes|élevées|en hausse|record)|\bmoins d'importations?|\b(strong|high) exports"),
    # weather and load
    ("temperature", +1, r"\b(vague de )?froid|\bgel\b|\brafraîchissement|\btempératures?" + _W + r"(basses|sous (les |la )?normales?|en baisse|chutent)"),
    ("temperature", -1, r"\bdouceur|\bdoux\b|\bredoux|\btempératures?" + _W + r"(au-dessus (des |de la )?normales?|douces|en hausse)"),
    ("temperature", +1, r"\bcold( snap| spell| weather)?\b|\bfreez"),
    ("temperature", -1, r"\bmild( weather)?\b|\bwarmer"),
    ("load", +1, r"\bconsommation" + _W + r"(élevée|forte|en hausse|record|haute|augmente|grimpe)|\bforte (consommation|demande)|\bdemande" + _W + r"(élevée|forte|en hausse)"),
    ("load", -1, r"\bconsommation" + _W + r"(faible|en baisse|recule|modérée|baisse(?!r))|\bfaible (consommation|demande)"),
    ("load", +1, r"\b(high|higher|record|rising) (demand|load|consumption)|\b(demand|load|consumption) (rises|climbs|is high)"),
    ("load", -1, r"\b(low|lower|falling) (demand|load|consumption)"),
    # gas
    ("gas", +1, r"\b(gaz|ttf)\b" + _W + r"(rebondi\w*|monte(?!r)|grimpe|en hausse|progresse|remonte|bondit|flambe|s'envole|prend|plus cher|renchéri\w*)|\b(hausse|envolée|rebond) du (gaz|ttf)\b|\bgaz (plus )?cher"),
    ("gas", -1, r"\b(gaz|ttf)\b" + _W + r"(recul\w*|en baisse|chute|cède|perd|reflue|se détend|moins cher|baisse(?!r))|\b(baisse|recul|repli|détente) du (gaz|ttf)\b"),
    ("gas", -1, r"\bstocks?" + _W + r"(remontent|en hausse|plus hauts|confortables|élevés)|\b(gnl|lng)" + _W + r"(abondant|afflue|arrivées en hausse|plus de cargaisons)|\bplus de (gnl|lng)"),
    ("gas", +1, r"\bstocks?" + _W + r"(bas|en baisse|baissent|chutent|en chute|plus bas|au plus bas)"),
    ("gas", +1, r"\b(gas|ttf)\b" + _W + r"(rises|rebounds|climbs|jumps|up \d)|\bdearer gas|\b(low|falling) (gas )?storage"),
    ("gas", -1, r"\b(gas|ttf)\b" + _W + r"(falls|eases|drops|down \d)|\bcheaper gas"),
    # carbon
    ("co2", +1, r"\b(co₂|co2|carbone|eua|quotas?)\b" + _W + r"(monte(?!r)|en hausse|grimpe|progresse|rebondi\w*|remonte|plus cher)|\b(hausse|rebond) du (co₂|co2|carbone)"),
    ("co2", -1, r"\b(co₂|co2|carbone|eua|quotas?)\b" + _W + r"(en baisse|recul\w*|chute|cède|perd|baisse(?!r)|moins cher)|\b(baisse|recul) du (co₂|co2|carbone)"),
    ("co2", +1, r"\b(co2|co₂|carbon|eua)\b" + _W + r"(rises|climbs|up \d)"),
    ("co2", -1, r"\b(co2|co₂|carbon|eua)\b" + _W + r"(falls|eases|down \d)"),
    # supply risk (geopolitics): attacks, outages, strikes, sanctions push up; a truce or resumed flows ease
    ("supply", +1, r"\b(attaques?|frappes?|perturbations?|coupures?|sabotages?|blocages?|fermetures?|sanctions?|menaces?|tensions?|prime de risque|incidents?)\b"),
    ("supply", -1, r"\b(cessez-le-feu|trêve|détente|accord de paix|reprise des (exportations|livraisons|flux|expéditions)|réouverture)\b"),
    ("supply", +1, r"\b(attacks?|strikes? on|disruptions?|outage at|sanctions|risk premium|blockade)\b"),
    ("supply", -1, r"\b(ceasefire|truce|exports resume|flows resume|reopening)\b"),
]
_RX = [(k, s, re.compile(p, re.I)) for k, s, p in CAUSES]
_DESPITE = re.compile(r"(?i)\b(malgré|en dépit d[eu']|despite|in spite of|notwithstanding)\b")
_NEG = re.compile(r"(?i)\b(effac\w*|annul\w*|écart\w*|fin d[eu']|pas d[eu']|sans|n'est plus|plus de risque d[eu']|no longer|without|erased|end of|ruled out)\s+(\w+\s+){0,3}$")


def causes(text):
    """the causes named in a text, in reading order: [(start, key, sign, despite)]; sign already turned for a negation"""
    t = str(text or "")
    hits = []
    for k, s, rx in _RX:
        for m in rx.finditer(t):
            hits.append([m.start(), m.end(), k, s])
    hits.sort(key=lambda h: (h[0], h[1] - h[0]))
    keep = []
    for h in hits:                      # where two overlap, the one that starts first, then the nearest direction word
        if keep and h[0] < keep[-1][1]:
            continue
        keep.append(h)
    out = []
    for a, b, k, s in keep:
        head = t[max(0, a - 40):a]
        if _NEG.search(head):
            s = -s
        clause = re.split(r"[,.;:]", t[:a])[-1]
        out.append((a, k, s, bool(_DESPITE.search(clause))))
    return out


def main_cause(text):
    """(key, sign) of the cause the text gives first, outside a « malgré » clause; None when it names none"""
    c = [x for x in causes(text) if not x[3]] or causes(text)
    return (c[0][1], c[0][2]) if c else None


def tone_of(text):
    """the tone the convention gives a text: 'up' / 'down' from its main cause, None when it names no cause"""
    m = main_cause(text)
    return None if m is None else ("up" if m[1] > 0 else "down")


def mixed_without_despite(text):
    """True when a text names causes of both signs and never says « malgré » / « despite » (the convention asks it to)"""
    c = causes(text)
    return len({x[2] for x in c}) > 1 and not _DESPITE.search(str(text or ""))


def check_tone(tone, text):
    """the post-check of a written topic: (tone, note). A tone 'up' or 'down' that contradicts the sign of the topic's
    main cause is turned to that sign; 'flat' (causes that offset each other) and a text with no cause are kept"""
    m = main_cause(text)
    if tone in ("up", "down") and m is not None:
        want = "up" if m[1] > 0 else "down"
        if want != tone:
            return want, f"tone {tone} → {want}: main cause « {m[0]} » pushes prices {want}"
    note = "causes of both signs without « malgré »" if mixed_without_despite(text) else None
    return tone, note


# ── topics: the same subject in two readings (the morning brief and the Expert view) ──
TOPIC_KEYS = [
    ("gas", r"\b(gaz|gas|gnl|lng|ttf|méthanier)"),
    ("oil", r"\b(pétrole|petrole|oil|brent|opep|opec|brut)\b"),
    ("gulf", r"\b(golfe|gulf|ormuz|hormuz|iran|qatar|moyen-orient|middle east|houthis?|arabie|saudi)"),
    ("russia", r"\b(russie|russia|ukraine|kremlin)"),
    ("norway", r"\b(norvège|norway|norwegian|norvégien)"),
    ("us", r"\b(états-unis|etats-unis|united states|\bus\b|washington|américain)"),
    ("china", r"\b(chine|china|chinois|chinese)"),
    ("carbon", r"\b(carbone|carbon|co2|co₂|eua|quotas?)\b"),
    ("nuclear", r"\b(nucl[ée]aire|nuclear|réacteurs?|reactors?|epr)"),
    ("weather", r"\b(météo|weather|froid|cold|vent|wind|température|temperature)"),
    ("spot", r"\b(spot|day-ahead|prix|prices)\b"),
    ("balancing", r"\b(équilibrage|balancing|écarts|imbalance)"),
    ("france", r"\b(france|french)\b"),
    ("geopolitics", r"\b(géopolitique|geopolitics|geopolitical)"),
]
_TK = [(k, re.compile(p, re.I)) for k, p in TOPIC_KEYS]
REGIONS = {"gulf", "russia", "norway", "us", "china"}
CONTEXT_KEYS = {"gas", "oil", "carbon", "geopolitics"} | REGIONS   # the TV's « Géopolitique » context: markets and the world


def topic_keys(topic, text=""):
    """the subjects a topic covers: its title's keys, plus the world regions its text names"""
    k = {key for key, rx in _TK if rx.search(str(topic or ""))}
    k |= {key for key, rx in _TK if key in REGIONS and rx.search(str(text or ""))}
    if "geopolitics" in k:
        k |= REGIONS
    return k


def merge_topics(brief, digest, context_only=True):
    """the morning brief's topics first, the Expert view's only for a subject the brief does not cover: a digest topic
    sharing a key with any brief topic is left out, so two readings of the same subject never stand side by side.
    Items are dicts {topic, text, tone?}; returns new dicts {topic, text, tone, from} ('brief' or 'digest'), the brief's
    tone taken from its main cause when it carries none. context_only keeps the markets-and-world subjects (CONTEXT_KEYS),
    and never the Expert view's « France » round-up."""
    out, seen = [], set()
    for b in brief or []:
        if not b.get("topic") or not b.get("text"):
            continue
        k = topic_keys(b["topic"], b["text"])
        seen |= k
        if context_only and not (k & CONTEXT_KEYS):
            continue
        tone = b.get("tone") if b.get("tone") in ("up", "down", "flat") else tone_of(b["text"])
        out.append({"topic": b["topic"], "text": b["text"], "tone": tone, "from": "brief"})
    for d in digest or []:
        if not d.get("topic") or not d.get("text"):
            continue
        k = topic_keys(d["topic"], d["text"])
        if k & seen:
            continue
        if context_only and ("france" in k or not (k & CONTEXT_KEYS)):
            continue
        seen |= k
        out.append({"topic": d["topic"], "text": d["text"], "tone": d.get("tone"), "from": "digest"})
    return out


PROMPT_FR = """Conventions du site (les mêmes partout) :
- Coût d'une centrale au gaz = TTF / 0,5 + 0,37 × EUA, en €/MWh (rendement 50 %, 0,37 t de CO₂ par MWh). Aucune autre formule.
- Effet de chaque cause sur les prix français : plus de nucléaire, de vent, de solaire, d'hydraulique ou d'importations → BAISSE ; le froid, une consommation plus forte, un gaz ou un CO₂ plus chers → HAUSSE. Un sujet qui mêle une cause baissière et une cause haussière dit « malgré » et prend le signe net (celui de la cause principale, hors « malgré »).
- Nucléaire : le signal est le disponible face à la prévision de l'exploitant (sous la prévision, il soutient les prix ; au-dessus, il les détend), pas la variation sur 7 jours seule.
- « Stable », « hausse », « baisse » disent par rapport à quoi : « sur la journée », « sur la semaine ».
- Unités complètes : €/MWh, €/t, GW, $/b ; jamais « € » seul pour un prix."""


_OUT_DOWN = re.compile(r"(?i)\b(modér\w*|recul\w*|baiss\w*|détend\w*|fléchi\w*|repli\w*|reflu\w*|eas(e|es|ing)|fall\w*|lower|moderat\w*|soften\w*|declin\w*)\b")
_OUT_UP = re.compile(r"(?i)\b(hausse|haussier|monter|grimp\w*|raffermi\w*|rebond\w*|ris(e|es|ing)|climb\w*|higher|firm\w*|bullish)\b")
_OUT_FLAT = re.compile(r"(?i)\b(stables?|steady|flat|latéral\w*|sideways)\b")


def check_outlook(tone, text):
    """the week-ahead call of one market: (tone, note). When its sentence says one direction only (« modérer »,
    « en hausse », « stables ») and the tone says another, the tone follows the sentence"""
    t = str(text or "")
    found = [k for k, rx in (("down", _OUT_DOWN), ("up", _OUT_UP), ("flat", _OUT_FLAT)) if rx.search(t)]
    if len(found) == 1 and found[0] != tone:
        return found[0], f"outlook tone {tone} → {found[0]}: the sentence says {found[0]}"
    return tone, None


def cal_gas_fit(chain, cs, today=None):
    """The Cal–gas sentence's coefficient, as js/pk-market-conv.js › fit(): daily changes of the next French Cal on those
    of TTF for the same year and of the EUA over the last 12 months; b = €/MWh of Cal per €/MWh of gas."""
    from datetime import date, timedelta
    today = today or date.today()
    yrs = ((chain or {}).get("FR") or {}).get("years") or {}
    gy = ((cs or {}).get("calYears") or {}).get("ttf") or {}
    eua = (((cs or {}).get("series") or {}).get("eua") or {}).get("points") or []
    ks = sorted(int(y) for y in yrs if y.isdigit() and int(y) > today.year and str(y) in gy)
    if not ks or not eua:
        return None
    k = str(ks[0]); C, G = yrs[k], gy[k]
    frm = (today - timedelta(days=365)).isoformat()

    def as_of(ds, vs):
        st = {"i": 0, "v": None}
        def f(d):
            while st["i"] < len(ds) and ds[st["i"]] <= d:
                if vs[st["i"]] is not None:
                    st["v"] = vs[st["i"]]
                st["i"] += 1
            return st["v"]
        return f
    g, e = as_of(G["dates"], G["values"]), as_of([x[0] for x in eua], [x[1] for x in eua])
    R = []
    for d, v in zip(C["dates"], C["values"]):
        gv, ev = g(d), e(d)
        if v is not None and gv is not None and ev is not None:
            R.append((d, v, gv, ev))
    Y, X1, X2 = [], [], []
    for i in range(1, len(R)):
        if R[i][0] >= frm:
            Y.append(R[i][1] - R[i - 1][1]); X1.append(R[i][2] - R[i - 1][2]); X2.append(R[i][3] - R[i - 1][3])
    n = len(Y)
    if n < 60:
        return None
    m1, m2, my = sum(X1) / n, sum(X2) / n, sum(Y) / n
    s11 = sum((a - m1) ** 2 for a in X1); s22 = sum((b - m2) ** 2 for b in X2)
    s12 = sum((a - m1) * (b - m2) for a, b in zip(X1, X2))
    s1y = sum((a - m1) * (y - my) for a, y in zip(X1, Y)); s2y = sum((b - m2) * (y - my) for b, y in zip(X2, Y))
    det = s11 * s22 - s12 * s12
    if not det:
        return None
    b = (s22 * s1y - s12 * s2y) / det
    return {"b": b, "x": 10 * b, "year": int(k), "n": n}


def gas_week(gas_pts, cal_pts):
    """The gas move over the Cal's own last 7 days, as js gasWeek()."""
    from datetime import date, timedelta
    if not gas_pts or not cal_pts:
        return None
    d = cal_pts[-1][0]; d0 = (date.fromisoformat(d) - timedelta(days=7)).isoformat()

    def at(x):
        v = None
        for dd, y in gas_pts:
            if dd > x:
                break
            if y is not None:
                v = y
        return v
    a, b = at(d), at(d0)
    return a - b if a is not None and b is not None else None
