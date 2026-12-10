"""
Weekly market context, written in French and centred on France, for the
"Marchés de l'énergie · la semaine" widget (js/market-brief.js).

The latest market notes (the weekly note received by e-mail, the supplier's
daily report from the public cockpit), the market-moving news of the last days
and the week's prices are handed to the site's AI proxy, which writes 3 to 4
short topics in its own words: France first (politics, nuclear, regulation,
weather), then the world events that move European prices. No source is named
and nothing is quoted, so the file can be public.

One reading of the day (the owner, 10 Dec. 2026): the Claude morning brief (data/newsletter_brief.json › daily, written
about 05:50 Paris) is the reference. The digest (07:30 and 17:30 Paris) receives its text and its stated causes, may not
contradict them, and departs from them only for what changed since the brief (new day-ahead, nuclear, wind, gas), said
as « Depuis ce matin, … ». The site's conventions (scripts/market_conv.py) are in the prompt, and a deterministic
post-check turns a tone that contradicts its topic's main cause (logged).

Out  data/market_digest.json  {"updated", "asof", "context": [{"topic", "text", "tone"}], "outlook": {market: {"tone", "text"}}}
Called by scripts/fetch_market_notes.py with the notes it just read; runs alone
(without the e-mailed note) with: python scripts/market_digest.py
Offline (no call, nothing written): python scripts/market_digest.py --dry   prints the prompt and the post-check of the
current file
"""
import json, os, re, sys, urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import market_conv as MC  # noqa: E402
PROXY = "https://powerklock-ai.tom-s-remy.workers.dev"
OUT = os.path.join(ROOT, "data", "market_digest.json")
ENGINE = None


def load(p):
    try:
        return json.load(open(os.path.join(ROOT, "data", p)))
    except (OSError, ValueError):
        return None


def week_move(pts):
    """last value and its move over 7 days, from [[date, value], …]"""
    if not pts:
        return None
    d, v = pts[-1]
    k = (datetime.fromisoformat(d) - timedelta(days=7)).date().isoformat()
    old = [x for t, x in pts if t <= k]
    return {"date": d, "value": round(v, 2), "move_7d_pct": round((v / old[-1] - 1) * 100, 1) if old and old[-1] else None}


def facts():
    cs = (load("history/commodities_series.json") or {}).get("series", {})
    f = {k: week_move(cs.get(k, {}).get("points")) for k in ("brent", "ttf", "eua", "coal", "agsi", "fr_nuc_avail")}
    ch = (load("history/fr_market_calchain.json") or {}).get("FR", {}).get("years", {})
    if ch:
        y = sorted(ch)[0]
        f["cal_fr_" + y] = week_move(list(zip(ch[y]["dates"], ch[y]["values"])))
    sp = [(r["d"], r["avg"]) for r in ((load("history/summary.json") or {}).get("zones", {}).get("FR") or []) if r.get("avg") is not None]
    if sp:
        f["spot_fr_last_days"] = [[d, round(v)] for d, v in sp[-8:]]
        # the year's rank of the latest day and of the dearest of these days, so the model does not call a past record
        # « today's » (8 Dec. 2026: « plus haut niveau depuis le début de l'année » the day the spot fell 12 %)
        yr = [v for d, v in sp if d[:4] == sp[-1][0][:4]]
        f["spot_fr_latest"] = {"day": sp[-1][0], "eur_mwh": round(sp[-1][1]), "rank_in_year_from_top": 1 + sum(v > sp[-1][1] for v in yr),
                               "days_in_year": len(yr)}
    # nuclear in GW with one decimal, and the gap to the operator's forecast: the model copied « 51905,61 MW » (8 Dec. 2026)
    nuc, fc = cs.get("fr_nuc_avail", {}).get("points") or [], cs.get("fr_nuc_avail_fc", {}).get("points") or []
    if nuc:
        m = week_move(nuc)
        f["fr_nuc_avail"] = {"date": m["date"], "gw": round(m["value"] / 1000, 1), "move_7d_gw": round((m["value"] - next((x for t, x in reversed(nuc) if t <= (datetime.fromisoformat(m["date"]) - timedelta(days=7)).date().isoformat()), m["value"])) / 1000, 1),
                             "effect": "more nuclear available pushes French prices DOWN, less pushes them UP"}
        if fc:
            sig = MC.nuclear_signal(nuc[-1][1] / 1000, fc[-1][1] / 1000)
            # the convention's nuclear signal: available against the operator's forecast, not the 7-day move alone
            f["fr_nuc_avail"].update({"below_operator_forecast_gw": round((fc[-1][1] - nuc[-1][1]) / 1000, 1), "operator_forecast_gw": round(fc[-1][1] / 1000, 1),
                                      "signal": "below the operator's forecast: supports prices (UP)" if sig > 0 else "above the operator's forecast: eases prices (DOWN)" if sig < 0 else "in line with the operator's forecast: no signal"})
    cost = MC.gas_plant_cost((f.get("ttf") or {}).get("value"), (f.get("eua") or {}).get("value"))
    if cost is not None:
        f["gas_plant_cost_eur_mwh"] = {"value": round(cost), "formula": "TTF / 0.5 + 0.37 x EUA (the site's only convention)"}
    return f


def news():
    it = (load("news.json") or {}).get("items") or []
    now = datetime.now(timezone.utc)
    keep = []
    for n in it:
        if n.get("noai"):          # an outlet that refuses AI use (AleaSoft) stays out of the AI's reading
            continue
        try:
            age = now - datetime.fromisoformat(str(n.get("date")).replace("Z", "+00:00"))
        except (TypeError, ValueError):
            continue
        if age < timedelta(days=4) and set(n.get("tags") or []) & {"geopolitics", "regulation", "gas", "fr", "markets"}:
            keep.append({"title": n.get("title"), "summary": (n.get("snippet") or "")[:300], "tags": n.get("tags")})
    return keep[:40]


def paris_today():
    """today in Paris; DIGEST_DAY=YYYY-MM-DD replays a day (the offline check)"""
    d = os.environ.get("DIGEST_DAY")
    return datetime.fromisoformat(d).date() if d else datetime.now(ZoneInfo("Europe/Paris")).date()


EUR = r"(\d{1,3}(?:[\s\u00a0\u202f]\d{3})*(?:,\d+)?)"


def _num(x):
    return float(re.sub(r"[\s\u00a0\u202f]", "", x).replace(",", "."))


def brief_figures(text):
    """the figures the brief states, to set against the data now: the spot (first €/MWh after « spot »), nuclear (first GW
    after « nucléaire »), gas (first €/MWh after « gaz » / « TTF »)"""
    t, out = str(text or ""), {}
    for key, word, unit in (("spot_eur_mwh", r"spot", "€/MWh"), ("nuclear_gw", r"nucl[ée]aire", "GW"), ("ttf_eur_mwh", r"\b(gaz|TTF)\b", "€/MWh")):
        m = re.search(r"(?i)" + word + r"[^.]{0,120}?" + EUR + r"\s?" + re.escape(unit), t)
        if m:
            out[key] = _num(m.group(m.lastindex))
    return out


def morning_brief(today):
    """the Claude morning brief of today (data/newsletter_brief.json › daily): its topics, the main cause of each and the
    figures it states; None when there is none for today (the digest then reads the data alone)"""
    b = load("newsletter_brief.json") or {}
    if b.get("asof") != today.isoformat() or not b.get("daily"):
        return None
    topics = []
    for x in b["daily"]:
        if not x.get("topic") or not x.get("text"):
            continue
        mc = MC.main_cause(x["text"])
        topics.append({"topic": x["topic"], "text": x["text"], "main_cause": mc[0] if mc else None,
                       "effect_on_prices": ("up" if mc[1] > 0 else "down") if mc else None})
    return {"written": b.get("written"), "topics": topics, "figures": brief_figures(" ".join(t["text"] for t in topics))}


def _mean(a):
    v = [x for x in a or [] if x is not None]
    return sum(v) / len(v) if v else None


def since_brief(brief, today):
    """what changed in prices and fundamentals since the brief was written: the next day's day-ahead (published about
    13:00), nuclear, the wind realised today against its forecast and tomorrow's, the gas close. Each with `changed`
    (past a threshold: spot 5 %, nuclear 1 GW, wind 20 %, gas 3 %); intraday prices have no feed on the site"""
    out, written = {}, (brief or {}).get("written") or ""
    fig = (brief or {}).get("figures") or {}
    day = lambda d: ((load(f"history/daily/{d}.json") or {}).get("zones") or {}).get("FR") or {}  # noqa: E731
    t0, t1 = day(today.isoformat()), day((today + timedelta(days=1)).isoformat())
    if t0.get("avg") is not None:
        out["spot_today"] = {"day": today.isoformat(), "eur_mwh": round(t0["avg"]), "in_brief_eur_mwh": fig.get("spot_eur_mwh")}
        if fig.get("spot_eur_mwh"):
            out["spot_today"]["changed"] = abs(t0["avg"] / fig["spot_eur_mwh"] - 1) >= 0.05
    if t1.get("avg") is not None and t0.get("avg"):
        pct = round((t1["avg"] / t0["avg"] - 1) * 100, 1)
        out["day_ahead_tomorrow"] = {"day": (today + timedelta(days=1)).isoformat(), "eur_mwh": round(t1["avg"]), "vs_today_pct": pct,
                                     "published_after_brief": True, "changed": abs(pct) >= 5}
    cs = (load("history/commodities_series.json") or {}).get("series", {})
    nuc = (cs.get("fr_nuc_avail") or {}).get("points") or []
    if nuc:
        now, then = nuc[-1][1] / 1000, fig.get("nuclear_gw")
        if then is None:
            prior = [v for d, v in nuc if d < today.isoformat()]
            then = prior[-1] / 1000 if prior else None
        out["nuclear_available"] = {"gw_now": round(now, 1), "gw_at_brief": round(then, 1) if then is not None else None,
                                    "changed": then is not None and abs(now - then) >= 1}
    fh = ((load(f"history/fr_hourly/{today.year}.json") or {}).get("days") or {}).get(today.isoformat()) or {}
    fc = (load("forecast.json") or {}).get("zones", {}).get("FR", {}).get("days") or {}

    def hourly(a):
        k = len(a) // 24 if len(a) in (24, 96) else 0
        return [_mean(a[h * k:(h + 1) * k]) for h in range(24)] if k else []
    w_real, w_fc = hourly(fh.get("w") or []), hourly((fc.get(today.isoformat()) or {}).get("wind") or [])
    pairs = [(r, f) for r, f in zip(w_real, w_fc) if r is not None and f is not None]
    if len(pairs) >= 6 and sum(f for _, f in pairs):
        gap = round((sum(r for r, _ in pairs) / sum(f for _, f in pairs) - 1) * 100)
        out["wind_today"] = {"hours": len(pairs), "realised_gw": round(_mean([r for r, _ in pairs]) / 1000, 1),
                             "forecast_gw": round(_mean([f for _, f in pairs]) / 1000, 1), "realised_vs_forecast_pct": gap, "changed": abs(gap) >= 20}
    a, b = _mean((fc.get((today + timedelta(days=1)).isoformat()) or {}).get("wind")), _mean((fc.get(today.isoformat()) or {}).get("wind"))
    if a is not None and b:
        out["wind_tomorrow_forecast"] = {"gw": round(a / 1000, 1), "vs_today_pct": round((a / b - 1) * 100)}
    ttf = (cs.get("ttf") or {}).get("points") or []
    if len(ttf) > 1 and written and ttf[-1][0] >= written[:10]:
        pct = round((ttf[-1][1] / ttf[-2][1] - 1) * 100, 1) if ttf[-2][1] else None
        out["ttf_close_after_brief"] = {"date": ttf[-1][0], "eur_mwh": round(ttf[-1][1], 1), "move_pct": pct, "changed": pct is not None and abs(pct) >= 3}
    out["intraday"] = "no intraday price feed on the site: say nothing of intraday"
    out["changed"] = [k for k, v in out.items() if isinstance(v, dict) and v.get("changed")]
    return out


SYSTEM = """Tu es analyste des marchés de l'énergie et tu écris pour des acheteurs et vendeurs d'électricité en France (PPA, fourniture). Tu rédiges le CONTEXTE de la semaine, comme le paragraphe « contexte général » d'une lettre de marché de fournisseur, mais centré sur la France.

Règles :
- Français, phrases courtes, ton de note de salle de marché.
- 2 à 4 sujets. D'abord la France (politique et budget, nucléaire, réglementation, météo, consommation), puis les événements mondiaux qui font bouger les prix européens (Golfe, Russie, Norvège, GNL, États-Unis, Chine…). Ne garde que ce qui compte pour les prix.
- Chaque sujet : un nom court (« France », « Golfe », « Norvège »…) et 1 à 2 phrases : le fait concret, puis son effet sur les prix. Chiffres quand ils existent.
- Écris avec tes propres mots : ne cite aucune source, aucun média, aucun fournisseur, ne recopie aucune phrase.
- N'invente rien : seulement ce que disent les notes, les articles et les chiffres fournis. Pas de sujet sans fait concret (jamais « aucun événement notable ») : mieux vaut 2 sujets solides que 4 creux.
- Le sujet « France » reprend TOUT ce que les notes et les articles disent de la France : politique et budget, nucléaire (réacteurs, arrêts, retours), réglementation, consommation, météo.
- Sois précis : qui, quoi, combien, quand. Pas de conditionnel vague (« pourrait », « pourraient »).
- Ne répète pas les variations de prix seules (elles sont affichées ailleurs) : explique les causes.
- Raisonne cause par cause. L'effet d'un fait sur les prix est celui de ce fait lui-même : plus de nucléaire disponible, plus de vent, plus de GNL ou des stocks qui remontent font BAISSER les prix ; le froid, une forte consommation, moins de nucléaire, moins de vent, une perturbation d'approvisionnement les font MONTER. Ne relie jamais deux faits par « et » comme si l'un expliquait l'autre : si les prix montent malgré un fait baissier, écris « malgré » et donne la vraie cause.
- Un record ou un « plus haut » seulement pour le jour qu'il concerne, avec sa date (market_figures.spot_fr_latest donne le rang du dernier jour dans l'année).
- Chiffres lisibles : GW avec une décimale (jamais des MW à décimales), €/MWh sans décimale, € /t pour le CO₂, $/b pour le Brent.
- Ne termine jamais par une formule toute faite (« Cela pousse les prix à la hausse », « Cela modère… ») : l'effet se dit dans la phrase elle-même.
- tone = l'effet net du sujet sur les prix, selon le signe de sa cause principale : "up" si ses faits poussent les prix à la hausse, "down" à la baisse, "flat" s'ils se compensent ou si l'effet est faible. Un sujet qui mêle une cause baissière et une cause haussière écrit « malgré » devant la cause secondaire et prend le signe de la cause principale.

LA LECTURE DU JOUR (morning_brief) : le brief du matin, écrit vers 5 h 50, est la lecture de référence du site. Tu ne le contredis jamais : mêmes causes, même sens d'effet, mêmes chiffres pour les mêmes faits ; ne reprends pas une cause qu'il écarte (par exemple un froid que les prévisions ont effacé). Tu t'en écartes seulement pour un fait listé dans since_brief.changed (nouveau prix day-ahead, nucléaire, vent, gaz), et tu l'écris alors en commençant la phrase par « Depuis ce matin, … » avec le chiffre nouveau. Sans morning_brief, raisonne sur les chiffres seuls.

""" + MC.PROMPT_FR + """

Ajoute aussi le SENTIMENT POUR LA SEMAINE À VENIR, marché par marché (pétrole, gaz, électricité, carbone) : ce que les notes et l'actualité laissent attendre pour les prochains jours, en une phrase courte (12 mots au plus) avec la raison principale ; « stable », « hausse » ou « baisse » suivis de « sur la semaine » ; tone = "up", "down" ou "flat", le même sens que la phrase. Pas de note sur un marché : déduis-le des chiffres et de l'actualité, sans inventer.

Le site est en français et en anglais : donne chaque texte aussi en anglais (champs topic_en et text_en), même sens, mêmes chiffres.

Réponds uniquement avec ce JSON, sans texte autour :
{"context":[{"topic":"France","topic_en":"France","text":"…","text_en":"…","tone":"up"}],
 "outlook":{"oil":{"tone":"up","text":"…","text_en":"…"},"gas":{"tone":"up","text":"…","text_en":"…"},"power":{"tone":"flat","text":"…","text_en":"…"},"carbon":{"tone":"flat","text":"…","text_en":"…"}}}"""


def ask(payload):
    return parse(call(payload), payload.get("morning_brief"))


def call(payload):
    # the Anthropic API when its key and model are set (secret ANTHROPIC_API_KEY, variable DIGEST_MODEL);
    # otherwise the site's AI proxy, whose model writes vaguer French
    msg = {"max_tokens": 1400, "system": SYSTEM, "messages": [{"role": "user", "content": json.dumps(payload, ensure_ascii=False)}]}
    key, model = os.environ.get("ANTHROPIC_API_KEY"), os.environ.get("DIGEST_MODEL")
    global ENGINE
    if key and model:
        ENGINE = "anthropic"
        req = urllib.request.Request("https://api.anthropic.com/v1/messages", data=json.dumps(dict(msg, model=model)).encode(),
                                     headers={"Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01"})
    else:
        ENGINE = "proxy"
        req = urllib.request.Request(PROXY, data=json.dumps(msg).encode(), headers={"Content-Type": "application/json", "User-Agent": "PowerKlock-digest"})
    return json.load(urllib.request.urlopen(req, timeout=120))


def parse(r, brief=None):
    """the model's answer, cleaned, then the deterministic post-check (post_check)"""
    parts = [b.get("text") for b in r.get("content", []) if b.get("type") == "text"]
    out = next((x for x in parts if isinstance(x, dict)), None)   # the proxy sometimes hands back the JSON already parsed
    if out is None:
        txt = "".join(x for x in parts if isinstance(x, str))
        m = re.search(r"\{.*\}", txt, re.S)
        if not m:
            raise ValueError("no JSON in the answer: " + txt[:200])
        out = json.loads(m.group(0))
    look = {}
    for k, v in (out.get("outlook") or {}).items():
        if k in ("oil", "gas", "power", "carbon") and isinstance(v, dict) and v.get("text"):
            look[k] = {"tone": v.get("tone") if v.get("tone") in ("up", "down", "flat") else "flat", "text": str(v["text"]).strip(),
                       "text_en": str(v.get("text_en") or "").strip() or None}
    empty = re.compile(r"(?i)(pas d.impact notable|aucun (événement|impact)|rien de notable|pas d.événement)")   # the proxy's model writes them anyway
    ctx = [c for c in out.get("context", []) if c.get("topic") and c.get("text") and not empty.search(c["text"])][:4]
    for c in ctx:
        for k in ("text", "text_en"):
            if c.get(k):
                c[k] = tidy(c[k])
        c["tone"] = c.get("tone") if c.get("tone") in ("up", "down", "flat") else "flat"
        c["topic_en"] = str(c.get("topic_en") or "").strip() or None
        c["text_en"] = str(c.get("text_en") or "").strip() or None
    if not ctx:
        raise ValueError("empty context")
    return post_check(ctx, look, brief)


def post_check(ctx, look, brief=None, log=print):
    """the conventions applied whatever the model wrote, each change logged: a topic's tone follows the effect sign of
    its main cause; a topic that reads a subject of the morning brief the other way (same subject, opposite effect,
    without « depuis ce matin ») is left out while two topics remain; a week-ahead tone follows its sentence, and
    « stable / hausse / baisse » get their horizon (« sur la semaine »)"""
    for c in ctx:
        t2, note = MC.check_tone(c.get("tone"), c.get("text"))
        if note:
            log(f"post-check {c.get('topic')}: {note}")
        c["tone"] = t2
    if brief and brief.get("topics"):
        # the brief's reading: each subject's effect, and each cause's sign when the brief gives it one way only
        bt = [(MC.topic_keys(b["topic"], b["text"]) - {"france", "spot"}, b.get("effect_on_prices")) for b in brief["topics"]]
        bs = {}
        for b in brief["topics"]:
            for _, key, sg, despite in MC.causes(b["text"]):
                if not despite:
                    bs.setdefault(key, set()).add(sg)
        for c in list(ctx):
            if re.search(r"(?i)depuis ce matin|since this morning", c.get("text") or ""):
                continue                   # an update the data justify, said as such
            k = MC.topic_keys(c.get("topic"), c.get("text")) - {"france", "spot"}
            why = [f"its subject reads {c['tone']}, the brief's {e}" for kk, e in bt if k & kk and e and c.get("tone") in ("up", "down") and e != c["tone"]]
            why += [f"« {key} » pushes prices {'up' if sg > 0 else 'down'} here, {'down' if sg > 0 else 'up'} in the brief"
                    for _, key, sg, despite in MC.causes(c.get("text")) if not despite and bs.get(key) == {-sg}]
            if why:
                drop = len(ctx) > 2
                log(f"post-check {c.get('topic')}: against the morning brief ({'; '.join(why)})" + (", left out" if drop else ", kept (two topics at least)"))
                if drop:
                    ctx.remove(c)
    for k, v in look.items():
        t2, note = MC.check_outlook(v.get("tone"), v.get("text"))
        if note:
            log(f"post-check outlook {k}: {note}")
        v["tone"] = t2
        v["text"] = MC.add_horizon(v["text"], "week")
        if v.get("text_en"):
            v["text_en"] = MC.add_horizon(v["text_en"], "week", en=True)
    return ctx, look


# the stock endings the model adds whatever the facts (8 Dec. 2026: « Cela pousse les prix à la hausse » after a fact that
# pushes them down), a capacity in MW with decimals, and a figure split from its unit at the end of a line
STOCK_END = re.compile(r"\s*(Cela|Ceci|Ce qui|This|Which)\s+(pousse|modère|soutient|tire|pèse sur|pushes|moderates|supports|weighs on)[^.]*\.\s*$", re.I)


def tidy(t):
    t = STOCK_END.sub("", str(t).strip())
    t = re.sub(r"(\d{4,6})[,.](\d+)\s?MW\b", lambda m: f"{float(m[1] + '.' + m[2]) / 1000:.1f} GW".replace(".", ","), t)
    t = re.sub(r"(\d) (?=€|\$|%|°C|GW|MW|TWh|h\b)", "\\1\u00a0", t)
    return t if t.endswith((".", "!", "?")) else t + "."


def build_payload(notes=None):
    """the model's input: the figures, the news, the notes, the morning brief and what changed since it"""
    today = paris_today()
    payload = {"today": today.isoformat(), "market_figures": facts(), "news_last_days": news(), "notes": []}
    mb = morning_brief(today)
    if mb:
        payload["morning_brief"] = mb
        payload["since_brief"] = since_brief(mb, today)
    # the latest note of each source of the last 10 days (ENGIE by e-mail; Opéra Énergie, TotalEnergies, ElCom weekly;
    # Axpo monthly, 35 days): several desks' views of the same week
    latest = {}
    for n in notes or []:
        latest[n.get("source", "")] = n                     # newest last
    for src, n in latest.items():
        try:
            age = (today - datetime.fromisoformat(n["note_date"]).date()).days
            if age <= (35 if "Monthly" in src else 10):
                payload["notes"].append({"date": n["note_date"], "kind": "monthly market note" if "Monthly" in src else "weekly market note", "sections": n["sections"]})
        except (KeyError, TypeError, ValueError):
            pass
    fm = load("fr_market.json") or {}
    # PowerKlock's daily commentaries are not kept (only their tone score: rising words minus easing words, > 0 = leaning up)
    mt = fm.get("marketInsightsTone") or {}
    if mt.get("gas") is not None or mt.get("power") is not None:
        payload["notes"].append({"date": mt.get("date"), "kind": "daily energy report, tone score only (> 0 leans to rising prices, < 0 to easing)",
                                 "gas_tone": mt.get("gas"), "power_tone": mt.get("power")})
    return payload


def run(notes=None):
    """notes: the notes just read ([{source, note_date, sections:[{name, headline, points}]}]), newest last"""
    payload = build_payload(notes)
    today = datetime.fromisoformat(payload["today"]).date()
    ctx, look = ask(payload)
    json.dump({"updated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "asof": today.isoformat(),
               "notes": len(payload["notes"]), "engine": ENGINE, "context": ctx, "outlook": look}, open(OUT, "w"), ensure_ascii=False, indent=1)
    remember(today.isoformat(), look)
    print("digest:", [c["topic"] for c in ctx])


HIST = os.path.join(ROOT, "data", "history", "digest_outlook.json")


def remember(day, look):
    """the week-ahead call of each day ({day: {market: tone}}), so the site can score it against what prices did"""
    try:
        h = json.load(open(HIST))
    except (OSError, ValueError):
        h = {}
    h[day] = {k: v["tone"] for k, v in look.items()}
    json.dump(dict(sorted(h.items())[-400:]), open(HIST, "w"), indent=0)


def dry():
    """offline: the prompt as it would be sent, then the post-check of the current data/market_digest.json"""
    p = build_payload()
    print(SYSTEM)
    print(json.dumps({k: p[k] for k in ("today", "morning_brief", "since_brief") if k in p}, ensure_ascii=False, indent=1))
    print("prompt:", len(SYSTEM) + len(json.dumps(p, ensure_ascii=False)), "characters; brief:", "yes" if p.get("morning_brief") else "none for today")
    cur = load("market_digest.json") or {}
    ctx, look = post_check(json.loads(json.dumps(cur.get("context") or [])), json.loads(json.dumps(cur.get("outlook") or {})), p.get("morning_brief"))
    print(json.dumps({"context": [{k: c.get(k) for k in ("topic", "tone")} for c in ctx], "outlook": {k: [v["tone"], v["text"]] for k, v in look.items()}}, ensure_ascii=False))


if __name__ == "__main__":
    if "--dry" in sys.argv:
        dry()
        sys.exit(0)
    try:
        run()
    except Exception as e:
        sys.exit(f"digest failed: {e}")
