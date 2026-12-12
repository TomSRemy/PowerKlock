#!/usr/bin/env python3
"""
Google News against the alternative press search (the owner, 12 Dec. 2026): what each finds for the same searches over
the same 7 days, so the owner can decide when to switch (config/news_sources.json › press_search) and, after the switch,
keep measuring the alternative against Google News.

In   data/news_gn.json   every Google News answer of the last 7 days (scripts/fetch_news.py), first capture time
     data/news_alt.json  every answer of the alternative, GDELT and outlets' feeds (scripts/fetch_news_alt.py)
     data/news.json      the articles of the site's own feeds (a Google News story they already tell is not lost)
Out  data/news_compare.json  {"updated", "window", "coverage", "by_topic", "by_lang", "by_trust", "delay",
                              "misses_gn", "misses_alt", "history": [one line a day]}

How:
- a story is the articles that tell the same fact: titles matched with news_digest.same_story (the rule that keeps an
  article out of a later newsletter: close wording, or two distinctive names or words in common), published within 72 h;
- a Google News story is found by the alternative when one of its articles tells the same story as one of the
  alternative's (same rule, 72 h); « with the site's feeds »: or as one of the site's own feeds' articles;
- an article is found as such when the alternative has the same outlet with nearly the same title;
- delay: hours between an article's publication (GDELT: the time it first saw it) and its first capture here, for the
  articles published since each collection started; and, for the articles both found, the alternative's capture minus
  Google's (negative: the alternative first);
- the 20 biggest misses each way: the stories with the most articles first, then press and official outlets, then the
  newest.
    python scripts/news_compare.py
"""
import functools
import json
import os
import re
import statistics
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import news_digest as nd  # noqa: E402

GN = Path("data/news_gn.json")
ALT = Path("data/news_alt.json")
SITE = Path("data/news.json")
OUT = Path("data/news_compare.json")
CONFIG = Path("config/news_sources.json")
WINDOW_DAYS = 7
STORY_HOURS = 72
HISTORY_DAYS = 365
TOPICS = ["regulation", "support", "renewables", "markets", "gas", "deal", "build", "geopolitics", "carbon", "power"]
TRUST_RANK = {"official": 0, "press": 1, "association": 2, "state": 3, "commercial": 4, "activist": 5, "unverified": 6}

nd._chargrams = functools.lru_cache(maxsize=None)(nd._chargrams)    # the same titles are compared many times


def _dt(s):
    try:
        d = datetime.fromisoformat(str(s).replace("Z", "+00:00"))
        return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def load(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _tokens(title):
    """the distinctive words of a title (same_story's stop list): two titles that share none are never compared"""
    return {w for w, _ in nd._words(title) if len(w) > 2 and w not in nd._STOP and not re.fullmatch(r"(19|20)\d\d", w)}


class Index:
    """articles by distinctive word, to compare a title only with the titles that share one of its words"""

    def __init__(self, recs):
        self.recs, self.by = {}, {}
        for k, r in enumerate(recs):
            self.add(r, k)

    def add(self, r, k):
        self.recs[k] = r
        for w in r["_tok"]:
            self.by.setdefault(w, []).append(k)

    def matches(self, r, hours=STORY_HOURS):
        seen = set()
        for w in r["_tok"]:
            for k in self.by.get(w, ()):
                if k in seen:
                    continue
                seen.add(k)
                o = self.recs[k]
                if abs((o["_d"] - r["_d"]).total_seconds()) <= hours * 3600 and same(r["title"], o["title"]):
                    yield k


@functools.lru_cache(maxsize=None)
def same(a, b):
    return nd.same_story(a, b)


def prepare(items, since, until):
    out = []
    for r in items or []:
        if not isinstance(r, dict) or not r.get("title"):
            continue
        d = _dt(r.get("date"))
        if not d or not (since <= d <= until):
            continue
        out.append(dict(r, _d=d, _tok=_tokens(r["title"]), _first=_dt(r.get("first_seen")) or d))
    return out


def stories(recs):
    """articles → stories: in publication order, an article joins the first story whose first article tells the same
    fact (same_story, 72 h), else starts one. No chaining: A~B and B~C do not put C with A (a long chain of loosely
    related titles made one « story » of 45 articles on 12 Dec. 2026)"""
    ix = Index([])
    groups = {}
    for k in sorted(range(len(recs)), key=lambda k: recs[k]["_d"]):
        j = next(ix.matches(recs[k]), None)
        if j is None:
            groups[k] = [k]
            ix.add(recs[k], k)
        else:
            groups[j].append(k)
    return list(groups.values())


def same_article(a, b):
    """one outlet, nearly the same title (pages and feeds write the outlet's title a little differently)"""
    sa, sb = (a.get("site") or "").lower(), (b.get("site") or "").lower()
    if not sa or not sb or not (sa == sb or sa.endswith("." + sb) or sb.endswith("." + sa)):
        return False
    return nd.chargram_cos(a["title"].lower(), b["title"].lower()) >= 0.6


def pct(a, b):
    return round(100.0 * a / b, 1) if b else None


def _median(xs):
    return round(statistics.median(xs), 1) if xs else None


def trust_fn(cfg=None):
    """the trust level of an outlet, as on the site (fetch_news.trust_levels; the owner's choices when the database is
    reachable); without fetch_news (no network library), the level each file wrote"""
    try:
        import fetch_news as fn
        level, _ = fn.trust_levels(cfg if cfg is not None else load(CONFIG), fn.vetting_verdicts(os.environ.get("SUPABASE_DB_URL")))
        return lambda r: r.get("trust") if r.get("cls") not in (None, "", "search") and r.get("trust") else level(dict(r, cls=r.get("cls") or "search"))
    except Exception:
        return lambda r: r.get("trust") or "unverified"


def _story_rec(recs, idx, level):
    """a story's lead for a list: its best outlet (official, press…), then the newest"""
    arts = sorted((recs[k] for k in idx), key=lambda r: (TRUST_RANK.get(level(r), 9), -r["_d"].timestamp()))
    lead = arts[0]
    out = {"title": lead["title"], "source": lead.get("source") or lead.get("site") or "", "date": lead["_d"].isoformat(timespec="seconds"),
           "n": len(idx), "trust": level(lead), "query": lead.get("query") or "", "lang": lead.get("lang") or "",
           "topics": sorted({t for r in arts for t in r.get("topics") or []}, key=lambda t: TOPICS.index(t) if t in TOPICS else 99),
           "outlets": sorted({r.get("source") or r.get("site") or "" for r in arts})[:6]}
    if lead.get("link") and "news.google.com" not in lead["link"]:
        out["link"] = lead["link"]
    if lead.get("via"):
        out["via"] = lead["via"]
    if lead.get("noai") or level(lead) not in ("official", "press", "association"):
        out["noai"] = True
    return out


def _rank(s):
    return (-s["n"], TRUST_RANK.get(s["trust"], 9), -_dt(s["date"]).timestamp())


def compare(gn_items, alt_items, site_items=(), now=None, days=WINDOW_DAYS, level=None, gn_start=None, alt_start=None):
    """the comparison of the two collections over the window (pure: the tests give it synthetic articles)"""
    now = now or datetime.now(timezone.utc)
    level = level or (lambda r: r.get("trust") or "unverified")
    since = now - timedelta(days=days)
    gn, alt = prepare(gn_items, since, now), prepare(alt_items, since, now)
    site = prepare([r for r in site_items if not r.get("query") and r.get("cls") != "search"], since - timedelta(hours=STORY_HOURS), now)
    g_st, a_st = stories(gn), stories(alt)
    a_ix, s_ix = Index(alt), Index(site)
    # which Google News articles the alternative tells too (same story), and which it has itself (same article)
    g_hit = [set(a_ix.matches(r)) for r in gn]
    g_site = [next(s_ix.matches(r), None) is not None for r in gn]
    g_same = [next((k for k in h if same_article(r, alt[k])), None) for r, h in zip(gn, g_hit)]
    a_hit = [False] * len(alt)
    for h in g_hit:
        for k in h:
            a_hit[k] = True
    g_found = [any(g_hit[k] for k in st) for st in g_st]
    g_found_site = [f or any(g_site[k] for k in st) for f, st in zip(g_found, g_st)]
    a_only = [not any(a_hit[k] for k in st) for st in a_st]

    def split(st_list, flags, recs, key):
        out = {}
        for st, f in zip(st_list, flags):
            for v in key(recs, st):
                x = out.setdefault(v, [0, 0])
                x[0] += 1
                x[1] += bool(f)
        return out

    topics = lambda recs, st: sorted({t for k in st for t in recs[k].get("topics") or []}) or ["other"]  # noqa: E731
    lang = lambda recs, st: sorted({recs[k].get("lang") or "?" for k in st})[:1]  # noqa: E731
    by_topic, by_lang = {}, {}
    for name, (fn_, dest) in {"topic": (topics, by_topic), "lang": (lang, by_lang)}.items():
        g = split(g_st, g_found, gn, fn_)
        a = split(a_st, a_only, alt, fn_)
        for v in sorted(set(g) | set(a)):
            dest[v] = {"gn_stories": g.get(v, [0, 0])[0], "gn_found_pct": pct(g.get(v, [0, 0])[1], g.get(v, [0, 0])[0]),
                       "alt_stories": a.get(v, [0, 0])[0], "alt_only_pct": pct(a.get(v, [0, 0])[1], a.get(v, [0, 0])[0])}
    # by the outlet's trust level: the Google News articles whose story the alternative tells, and the alternative's
    # articles Google News does not tell
    by_trust = {}
    story_of = {k: i for i, st in enumerate(g_st) for k in st}
    for k, r in enumerate(gn):
        x = by_trust.setdefault(level(r), {"gn_articles": 0, "gn_found": 0, "alt_articles": 0, "alt_only": 0})
        x["gn_articles"] += 1
        x["gn_found"] += bool(g_found[story_of[k]])
    for k, r in enumerate(alt):
        x = by_trust.setdefault(level(r), {"gn_articles": 0, "gn_found": 0, "alt_articles": 0, "alt_only": 0})
        x["alt_articles"] += 1
        x["alt_only"] += not a_hit[k]
    for x in by_trust.values():
        x["gn_found_pct"] = pct(x.pop("gn_found"), x["gn_articles"])
        x["alt_only_pct"] = pct(x.pop("alt_only"), x["alt_articles"])
    by_trust = dict(sorted(by_trust.items(), key=lambda kv: TRUST_RANK.get(kv[0], 9)))
    # delays: publication → first capture, for the articles published since the collection started
    gs = gn_start or min((r["_first"] for r in gn), default=now)
    as_ = alt_start or min((r["_first"] for r in alt), default=now)
    h = lambda r: max(0.0, (r["_first"] - r["_d"]).total_seconds() / 3600)  # noqa: E731
    delay = {"gn_hours": _median([h(r) for r in gn if r["_d"] >= gs]),
             "gdelt_hours": _median([h(r) for r in alt if r.get("via") == "gdelt" and r["_d"] >= as_]),
             "feed_hours": _median([h(r) for r in alt if r.get("via") == "feed" and r["_d"] >= as_]),
             "alt_minus_gn_hours": _median([(alt[j]["_first"] - r["_first"]).total_seconds() / 3600
                                            for r, j in zip(gn, g_same) if j is not None and r["_d"] >= max(gs, as_)]),
             "pairs": sum(1 for r, j in zip(gn, g_same) if j is not None and r["_d"] >= max(gs, as_))}
    # the site's own feeds tell the story: not lost if the site leaves Google News
    misses_gn = sorted((_story_rec(gn, st, level) | {"site_feeds": fs} for st, f, fs in zip(g_st, g_found, g_found_site) if not f), key=_rank)[:20]
    misses_alt = sorted((_story_rec(alt, st, level) for st, f in zip(a_st, a_only) if f), key=_rank)[:20]
    coverage = {"gn_stories": len(g_st), "alt_stories": len(a_st), "gn_articles": len(gn), "alt_articles": len(alt),
                "gn_found_pct": pct(sum(g_found), len(g_st)), "gn_found_with_site_pct": pct(sum(g_found_site), len(g_st)),
                "alt_only_pct": pct(sum(a_only), len(a_st)),
                "gn_articles_same_pct": pct(sum(j is not None for j in g_same), len(gn)),
                "alt_gdelt_articles": sum(1 for r in alt if r.get("via") == "gdelt"),
                "alt_feed_articles": sum(1 for r in alt if r.get("via") == "feed")}
    return {"window": {"from": since.isoformat(timespec="seconds"), "to": now.isoformat(timespec="seconds"), "days": days,
                       "gn_since": gs.isoformat(timespec="seconds"), "alt_since": as_.isoformat(timespec="seconds")},
            "coverage": coverage, "by_topic": by_topic, "by_lang": by_lang, "by_trust": by_trust, "delay": delay,
            "misses_gn": misses_gn, "misses_alt": misses_alt}


def history_line(res, now):
    c = res["coverage"]
    return {"date": now.date().isoformat(), "gn_found_pct": c["gn_found_pct"], "gn_found_with_site_pct": c["gn_found_with_site_pct"],
            "alt_only_pct": c["alt_only_pct"], "gn_stories": c["gn_stories"], "alt_stories": c["alt_stories"],
            "gdelt_hours": res["delay"]["gdelt_hours"], "gn_hours": res["delay"]["gn_hours"]}


def main(now=None):
    now = now or datetime.now(timezone.utc)
    cfg = load(CONFIG)
    gn, alt, site = load(GN), load(ALT), load(SITE)
    if not gn.get("items") or not alt.get("items"):
        print("news_compare: one of the two collections is still empty (data/news_gn.json, data/news_alt.json): nothing compared")
        return
    level = trust_fn(cfg)
    res = compare(gn.get("items"), alt.get("items"), site.get("items") or [], now, level=level)
    prev = load(OUT)
    hist = [h for h in prev.get("history") or [] if isinstance(h, dict) and h.get("date") != now.date().isoformat()]
    hist.append(history_line(res, now))
    hist = sorted(hist, key=lambda h: h["date"])[-HISTORY_DAYS:]
    out = {"updated": now.isoformat(timespec="seconds"), "press_search": str(cfg.get("press_search") or "google"),
           "credits": ["Google News RSS (news.google.com)", "The GDELT Project, https://www.gdeltproject.org/ (DOC 2.0 API, GKG 15-minute files)",
                       "Outlets' own RSS/Atom feeds (config/news_alt.json)"],
           **res, "history": hist}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=0, separators=(",", ":")) + "\n")
    c = res["coverage"]
    print(f"Wrote {OUT}: Google News stories found by the alternative {c['gn_found_pct']} % "
          f"({c['gn_found_with_site_pct']} % with the site's feeds), alternative's stories not in Google News {c['alt_only_pct']} % "
          f"({c['gn_stories']} and {c['alt_stories']} stories)")


if __name__ == "__main__":
    main()
