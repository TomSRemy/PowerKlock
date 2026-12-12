"""
The day's market context for the site, built WITHOUT any AI call (the owner, 12 Dec. 2026: one writer for the day's
market analysis, the Claude morning brief).

  context   the topics of the morning brief dated today in Paris (data/newsletter_brief.json › daily, written about
            05:50 Paris by config/market_context_task.md), word for word, each with a tone arrow computed by the site's
            conventions (scripts/market_conv.py › topic_tone: the net effect of the causes its text names). No brief for
            today: no context, and every page shows what it shows without one.
  since     after the brief, a line computed from the site's files: « Depuis ce matin : … » (the next day's French
            day-ahead with its move on today, the TTF's latest price with its move on the day before, the nuclear available against the
            morning), from noon Paris. It is appended to the context as its last item ({"kind": "since"}), so every reader shows it.
  outlook   the week-ahead bubbles (power, gas, oil, carbon) from prices only: the move over 7 days of the next French
            Cal, TTF, Brent and EUA, ±1 % (as js/market-brief.js › byPrice), with a short computed sentence.

Out  data/market_digest.json  {"updated", "asof", "engine": "brief", "brief_written", "morning",
                               "context": [{"topic", "topic_en", "text", "text_en", "tone", "kind"?}],
                               "outlook": {market: {"tone", "text", "text_en", "move_7d_pct"}}}
Run by .github/workflows/fetch_market_notes.yml (07:30 and 17:30 Paris) through scripts/fetch_market_notes.py, or alone:
  python scripts/market_digest.py           writes the file
  python scripts/market_digest.py --dry     prints it, writes nothing
DIGEST_DAY=YYYY-MM-DD replays a day. No network.
"""
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import market_conv as MC  # noqa: E402
DATA = os.path.join(ROOT, "data")
OUT = os.path.join(DATA, "market_digest.json")
ENGINE = "brief"


def load(p, base=None):
    try:
        return json.load(open(os.path.join(base or DATA, p), encoding="utf-8"))
    except (OSError, ValueError):
        return None


def paris_today():
    """today in Paris; DIGEST_DAY=YYYY-MM-DD replays a day (the offline check)"""
    d = os.environ.get("DIGEST_DAY")
    return datetime.fromisoformat(d).date() if d else datetime.now(ZoneInfo("Europe/Paris")).date()


def fr_num(v, d=1):
    """1234.5 → « 1 234,5 » (narrow no-break space for thousands)"""
    s = f"{abs(v):,.{d}f}".replace(",", " ").replace(".", ",")
    return ("−" if v < 0 else "") + s


def en_num(v, d=1):
    return ("−" if v < 0 else "") + f"{abs(v):,.{d}f}"


def signed(v, d=1, en=False):
    return ("+" if v >= 0 else "−") + (en_num if en else fr_num)(abs(v), d)


EUR = r"(\d{1,3}(?:[\s  ]\d{3})*(?:,\d+)?)"


def _num(x):
    return float(re.sub(r"[\s  ]", "", x).replace(",", "."))


def brief_figures(text):
    """the figures the brief states: the spot (first €/MWh after « spot »), nuclear (first GW after « nucléaire »), gas
    (first €/MWh after « gaz » / « TTF »)"""
    t, out = str(text or ""), {}
    for key, word, unit in (("spot_eur_mwh", r"spot", "€/MWh"), ("nuclear_gw", r"nucl[ée]aire", "GW"), ("ttf_eur_mwh", r"\b(gaz|TTF)\b", "€/MWh")):
        m = re.search(r"(?i)" + word + r"[^.]{0,120}?" + EUR + r"\s?" + re.escape(unit), t)
        if m:
            out[key] = _num(m.group(m.lastindex))
    return out


# ── 1. the context: the morning brief's topics ──
def brief_of(today, b=None):
    """today's morning brief (data/newsletter_brief.json), or None when it is missing or from another day"""
    b = load("newsletter_brief.json") if b is None else b
    if not isinstance(b, dict) or b.get("asof") != today.isoformat() or not b.get("daily"):
        return None
    return b


def context_from_brief(brief):
    """the brief's topics as they are, each with its tone from the conventions (net effect of the causes it names)"""
    out = []
    for x in (brief or {}).get("daily") or []:
        if not isinstance(x, dict) or not x.get("topic") or not x.get("text"):
            continue
        out.append({"topic": str(x["topic"]).strip(), "topic_en": str(x.get("topic_en") or "").strip() or None,
                    "text": str(x["text"]).strip(), "text_en": str(x.get("text_en") or "").strip() or None,
                    "tone": MC.topic_tone(x["text"])})
    return out


# ── 2. « Depuis ce matin » : computed from the site's files ──
def nuclear_now():
    pts = (((load("history/commodities_series.json") or {}).get("series") or {}).get("fr_nuc_avail") or {}).get("points") or []
    return pts[-1][1] / 1000 if pts and pts[-1][1] is not None else None


def since_line(today, brief, morning_nuc=None):
    """the line after the brief, or None when nothing new was published: tomorrow's French day-ahead average (published
    about 13:00) against today's, the TTF's close of today against the one before, the nuclear available against the
    morning (the brief's figure, else the first run of the day) when it moved by 0.5 GW or more"""
    fr, en, tone = [], [], None
    day = lambda d: (((load(f"history/daily/{d}.json") or {}).get("zones") or {}).get("FR") or {}).get("avg")  # noqa: E731
    a0, a1 = day(today.isoformat()), day((today + timedelta(days=1)).isoformat())
    if a1 is not None:
        # the published daily average (a 25-hour day keeps it right), never a mean of the series
        if a0:
            p = (a1 / a0 - 1) * 100
            fr.append(f"day-ahead de demain {fr_num(a1, 0)} €/MWh ({signed(p, 0)} % sur aujourd'hui)")
            en.append(f"tomorrow's day-ahead {en_num(a1, 0)} €/MWh ({signed(p, 0, True)} % on today)")
            tone = "up" if p >= 1 else "down" if p <= -1 else "flat"
        else:
            fr.append(f"day-ahead de demain {fr_num(a1, 0)} €/MWh")
            en.append(f"tomorrow's day-ahead {en_num(a1, 0)} €/MWh")
    ttf = [p for p in (((load("history/commodities_series.json") or {}).get("series") or {}).get("ttf") or {}).get("points") or [] if p[1] is not None]
    if len(ttf) > 1 and ttf[-1][0] >= today.isoformat() and ttf[-2][1]:
        p = (ttf[-1][1] / ttf[-2][1] - 1) * 100
        fr.append(f"TTF {fr_num(ttf[-1][1], 1)} €/MWh ({signed(p, 1)} % sur la veille)")
        en.append(f"TTF {en_num(ttf[-1][1], 1)} €/MWh ({signed(p, 1, True)} % on the day before)")
        if tone is None:
            tone = "up" if p >= 1 else "down" if p <= -1 else "flat"
    now = nuclear_now()
    then = brief_figures(" ".join(x.get("text") or "" for x in (brief or {}).get("daily") or [])).get("nuclear_gw") if brief else None
    then = then if then is not None else morning_nuc
    if now is not None and then is not None and abs(now - then) >= 0.5 and fr:
        fr.append(f"nucléaire disponible {fr_num(now, 1)} GW ({signed(now - then, 1)} GW depuis ce matin)")
        en.append(f"nuclear available {en_num(now, 1)} GW ({signed(now - then, 1, True)} GW since this morning)")
    if not fr:
        return None
    return {"topic": "Depuis ce matin", "topic_en": "Since this morning", "kind": "since",
            "text": fr[0][0].upper() + fr[0][1:] + "".join(" ; " + x for x in fr[1:]) + ".",
            "text_en": en[0][0].upper() + en[0][1:] + "".join("; " + x for x in en[1:]) + ".",
            "tone": tone or "flat"}


# ── 3. the week ahead, from prices ──
def week_move(pts):
    """the last value and its move in % over 7 days, from [[date, value], …] (the value on or before 7 days earlier)"""
    pts = [(d, v) for d, v in pts or [] if v is not None]
    if not pts:
        return None
    k = (datetime.fromisoformat(pts[-1][0]) - timedelta(days=7)).date().isoformat()
    old = [v for d, v in pts if d <= k]
    return (pts[-1][1] / old[-1] - 1) * 100 if old and old[-1] else None


def by_price(move):
    """js/market-brief.js › byPrice: within ±1 % over 7 days is flat"""
    return "flat" if move is None or abs(move) < 1 else "up" if move > 0 else "down"


def outlook():
    """per market, the bubble and its sentence, from the 7-day move of its reference price"""
    S = (load("history/commodities_series.json") or {}).get("series") or {}
    P = lambda k: (S.get(k) or {}).get("points") or []  # noqa: E731
    ref = {"oil": ("Brent", P("brent")), "gas": ("TTF", P("ttf")), "carbon": ("EUA", P("eua"))}
    yrs = ((load("history/fr_market_calchain.json") or {}).get("FR") or {}).get("years") or {}
    if yrs:
        y = sorted(yrs)[0]
        ref["power"] = (f"Cal {str(y)[2:]}", list(zip(yrs[y]["dates"], yrs[y]["values"])))
    out = {}
    for k in ("power", "gas", "oil", "carbon"):
        if k not in ref:
            continue
        name, pts = ref[k]
        m = week_move(pts)
        if m is None:
            continue
        t = by_price(m)
        if t == "up":
            fr, en = f"{name} en hausse de {fr_num(m, 1)} % sur 7 jours : tendance haussière sur la semaine", f"{name} up {en_num(m, 1)} % over 7 days: rising trend over the week"
        elif t == "down":
            fr, en = f"{name} en baisse de {fr_num(-m, 1)} % sur 7 jours : tendance baissière sur la semaine", f"{name} down {en_num(-m, 1)} % over 7 days: falling trend over the week"
        else:
            fr, en = f"{name} stable sur 7 jours ({signed(m, 1)} %) : pas de tendance marquée sur la semaine", f"{name} steady over 7 days ({signed(m, 1, True)} %): no clear trend over the week"
        out[k] = {"tone": t, "text": fr, "text_en": en, "move_7d_pct": round(m, 2)}
    return out


def afternoon():
    """the « depuis ce matin » line is the afternoon run's (17:30 Paris): from noon Paris, after the day-ahead auction;
    DIGEST_SINCE=1 forces it, DIGEST_SINCE=0 leaves it out (tests, replays)"""
    f = os.environ.get("DIGEST_SINCE")
    if f in ("0", "1"):
        return f == "1"
    return datetime.now(ZoneInfo("Europe/Paris")).hour >= 12


def build(today=None, prev=None):
    """the whole file, from the brief and the site's files; prev = the file as it stands (the morning's nuclear)"""
    today = today or paris_today()
    prev = load("market_digest.json") if prev is None else prev
    brief = brief_of(today)
    ctx = context_from_brief(brief)
    # the nuclear available at the first run of the day, the reference of « depuis ce matin » when the brief gives none
    morning = (prev or {}).get("morning") if (prev or {}).get("asof") == today.isoformat() else None
    if not morning:
        morning = {"nuclear_gw": round(nuclear_now(), 2) if nuclear_now() is not None else None}
    for c in ctx:
        note = MC.check_tone(c["tone"], c["text"])[1]
        if note:
            print(f"brief topic « {c['topic']} »: {note}", file=sys.stderr)
    if ctx and afternoon():
        s = since_line(today, brief, morning.get("nuclear_gw"))
        if s:
            ctx.append(s)
    return {"updated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "asof": today.isoformat(), "engine": ENGINE,
            "brief_written": (brief or {}).get("written"), "morning": morning, "context": ctx, "outlook": outlook()}


def run(notes=None):
    """notes: kept for scripts/fetch_market_notes.py's call; the market notes no longer write the context"""
    d = build()
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
    print("digest:", [c["topic"] for c in d["context"]] or "no morning brief for today: empty context")


if __name__ == "__main__":
    if "--dry" in sys.argv:
        print(json.dumps(build(), ensure_ascii=False, indent=1))
        sys.exit(0)
    run()
