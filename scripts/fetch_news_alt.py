#!/usr/bin/env python3
"""
The alternative press search (the owner, 12 Dec. 2026: « garder Google News pour l'instant ; construire une alternative à
côté ; quand on bascule, Google News reste en challenger pour mesurer notre méthode »). It runs the same press searches
as scripts/fetch_news.py (config/news_sources.json › searches, and the keywords readers follow) without Google News:

- the GDELT DOC 2.0 API (api.gdeltproject.org, The GDELT Project): the same keyword query, in the search's language,
  over the last 7 days; titles, links, outlet and the time GDELT first saw the article only. GDELT's terms: « all
  datasets released by the GDELT Project are available for unlimited and unrestricted use for any academic,
  commercial, or governmental use of any kind without fee », with a citation and a link to https://www.gdeltproject.org/
  (credited in data/news_alt.json and on Data status). It asks for one request every 5 seconds at most: one every
  GDELT_GAP seconds here, within a time budget per run (NEWS_ALT_BUDGET); the searches not asked this run keep their
  earlier answers and are asked first next time (the oldest first);
- the RSS/Atom feeds outlets publish for that purpose (config/news_alt.json › feeds: the outlets Google News brought
  most often, and energy outlets), read only when the outlet's robots.txt lets this fetcher read the feed and its
  server answers it (a 403 is a refusal: not read); titles, links and the feed's own description only. A feed whose
  robots.txt refuses AI crawlers (GPTBot, ClaudeBot…) gives titles and links only, marked noai. Each article is kept
  for the first search whose words it contains (title and description), as Google News would have found it.

Every article goes through the same steps as a Google News one (fetch_news.add_items: subjects, countries, the
search's « require »; vet_sources: blocked outlets left out, trust level, noai). An outlet is named as Google News
names it when it was met there (data/news_gn.json, data/news.json), else by its web address.

Out  data/news_alt.json  {"updated", "window_days", "credits", "gdelt": {...}, "outlets": {site: name}, "sources": [...],
                          "items": [same shape as data/news.json items, plus "via" (gdelt | feed), "lang", "first_seen"]}
Not read by any page: scripts/news_compare.py measures it against Google News; config/news_sources.json › press_search
decides whether the site uses it (fetch_news.py).
    python scripts/fetch_news_alt.py
"""
import json
import os
import re
import sys
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fetch_news as fn  # noqa: E402

OUT = Path("data/news_alt.json")
ALT_CONFIG = Path("config/news_alt.json")
GN_POOL = Path("data/news_gn.json")
GDELT_DOC = "https://api.gdeltproject.org/api/v2/doc/doc"
GDELT_CREDIT = "The GDELT Project, https://www.gdeltproject.org/ (DOC 2.0 API)"
GDELT_GAP = 6.0            # seconds between two GDELT requests (GDELT asks for 5 at least)
GDELT_MAX = 75             # articles per search (GDELT's default; at most 250)
WINDOW_DAYS = 7
LANGS = {"fr": "french", "en": "english"}
AI_BOTS = ("GPTBot", "ClaudeBot", "anthropic-ai", "Claude-Web", "CCBot", "Google-Extended", "PerplexityBot")


# ── the press searches' words ───────────────────────────────────────────────────────────────────────────────────────
def fold(s):
    """lower case, no accents, one kind of apostrophe and of space: « Électricité » and « electricite » are one word"""
    s = str(s or "").replace("’", "'").replace("‘", "'")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", s.lower()).strip()


_TOKEN = re.compile(r'-?"[^"]*"|\(|\)|-?[^\s()"]+')


def parse_query(q):
    """a Google News search → AND clauses, each a list of OR terms (kind, folded value, negated, raw value), with Google's
    rules: words side by side must all be there, OR joins the two terms around it (it binds tighter than the space),
    "…" is a phrase, (…) a group, site:x.com an outlet, -word a word left out.
    « "prix négatifs" modulation OR écrêtement éolien » → [[phrase], [modulation, écrêtement], [éolien]]"""
    clauses, _ = _parse(_TOKEN.findall(q.replace("’", "'")), 0)
    return clauses


def _term(t):
    neg = len(t) > 1 and t[0] == "-"
    if neg:
        t = t[1:]
    if t.lower().startswith("site:"):
        v = t[5:].lower().removeprefix("www.").rstrip("/")
        return ("site", v, neg, v) if v else None
    if t.startswith('"'):
        raw = t.strip('"').strip()
        return ("phrase", fold(raw), neg, raw) if raw else None
    return ("word", fold(t), neg, t) if fold(t) else None


def _parse(toks, i):
    clauses, join = [], False
    while i < len(toks):
        t = toks[i]
        i += 1
        if t == ")":
            break
        if t == "OR":
            join = bool(clauses)
            continue
        if t == "(":
            inner, i = _parse(toks, i)
            if len(inner) == 1:
                alts = inner[0]
            else:                         # words side by side inside a group: each must be there
                clauses += inner
                join = False
                continue
        else:
            term = _term(t)
            if not term:
                continue
            alts = [term]
        if join and clauses:
            clauses[-1] = clauses[-1] + alts
        else:
            clauses.append(list(alts))
        join = False
    return clauses, i


def _term_hit(term, text, link):
    kind, v = term[0], term[1]
    if kind == "site":
        host, _, path = v.partition("/")
        u = urlparse(link or "")
        h = u.netloc.lower().removeprefix("www.")
        return (h == host or h.endswith("." + host)) and (not path or u.path.lstrip("/").lower().startswith(path))
    words = v.split()
    if not words:
        return False
    # a word also matches its singular or plural (« navire » for « navires », « batteries » for « batterie »)
    stem = lambda w: w[:-1] if len(w) > 4 and w[-1] in "sx" else w  # noqa: E731
    rx = r"(?<![a-z0-9])" + r"[\s\-]+".join(re.escape(stem(w)) + r"(?:s|x|es)?" for w in words) + r"(?![a-z0-9])"
    return re.search(rx, text) is not None


def query_match(clauses, title, snippet="", link=""):
    """the article answers the search: every clause has one of its terms in the title or description (or the outlet,
    for site:), and no left-out word is there"""
    if not clauses:
        return False
    text = fold(f"{title} {snippet}")
    for alts in clauses:
        pos = [a for a in alts if not a[2]]
        neg = [a for a in alts if a[2]]
        if any(_term_hit(a, text, link) for a in neg):
            return False
        if pos and not any(_term_hit(a, text, link) for a in pos):
            return False
    return True


def gdelt_query(clauses, lang):
    """the same search in GDELT's words: OR groups in parentheses, site: as domain: (GDELT keeps the outlet, not a
    path: the path is checked on the answers), words of fewer than 3 letters left out (GDELT refuses them), the
    search's language as sourcelang:"""
    parts = []
    for alts in clauses:
        terms = []
        for kind, v, neg, raw in alts:
            if kind == "site":
                t = "domain:" + v.split("/")[0]
            elif kind == "phrase":
                if len(raw) < 3:
                    continue
                t = '"%s"' % raw.replace('"', "")
            else:
                if len(raw) < 3:
                    continue
                t = raw
            terms.append(("-" if neg else "") + t)
        if not terms:
            continue
        parts.append(terms[0] if len(terms) == 1 else "(" + " OR ".join(terms) + ")")
    parts.append("sourcelang:" + LANGS.get(lang, "english"))
    return " ".join(parts)


# ── GDELT ───────────────────────────────────────────────────────────────────────────────────────────────────────────
class RateLimited(Exception):
    pass


_SEP = re.compile(r"^(.*\S)\s+[-|–—:]\s+([^-|–—]{2,48})$")


def _key(s):
    return re.sub(r"[^a-z0-9]", "", fold(s))


def clean_title(title, site="", name=""):
    """the article's title without the outlet's name that pages add at the end (« … - Le Monde », « … | CNBC »)"""
    t = fn.clean(title, 300)
    m = _SEP.match(t)
    if m:
        seg = _key(m.group(2))
        host = _key((site or "").split(".")[0])
        if seg and ((host and (host in seg or seg in _key(site))) or (name and seg == _key(name))):
            t = m.group(1)
    return fn.clean(t, 220)


def parse_gdelt(j):
    """GDELT's answer (mode ArtList, JSON) → articles: title, link, outlet's address, the time GDELT first saw it"""
    items = []
    for a in (j or {}).get("articles") or []:
        url = (a.get("url") or "").strip()
        if not url.startswith(("http://", "https://")):
            continue
        try:
            d = datetime.strptime(a.get("seendate") or "", "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
        except ValueError:
            continue
        site = (a.get("domain") or urlparse(url).netloc).lower().removeprefix("www.")
        items.append({"title": clean_title(a.get("title") or "", site), "link": url, "date": d, "snippet": "",
                      "domain": site, "site": site, "extra": {"via": "gdelt"}})
    return items


def gdelt(clauses, lang, get=None):
    """one GDELT search over the last 7 days; GDELT answers its errors in plain text (« The specified phrase is too
    short », « Please limit requests… »)"""
    get = get or fn.requests.get
    r = get(GDELT_DOC, params=dict(query=gdelt_query(clauses, lang), mode="ArtList", format="json",
                                   maxrecords=GDELT_MAX, timespan="7d", sort="DateDesc"), headers=fn.UA, timeout=40)
    text = (r.text or "").strip()
    if r.status_code == 429 or text.startswith("Please limit requests"):
        raise RateLimited("GDELT asks to slow down")
    r.raise_for_status()
    if not text:
        return []                      # no article: GDELT answers an empty page
    if not text.startswith("{"):
        raise ValueError("GDELT: " + text[:120])
    items = parse_gdelt(json.loads(text, strict=False))
    paths = [a[1] for c in clauses for a in c if a[0] == "site" and "/" in a[1] and not a[2]]
    if paths:                          # site:x.com/path: GDELT keeps the outlet, the path is checked here
        items = [i for i in items if any(_term_hit(("site", p), "", i["link"]) for p in paths)]
    return items


# ── feeds ───────────────────────────────────────────────────────────────────────────────────────────────────────────
_ai_robots = {}


def ai_refused(url, get=None):
    """the site's robots.txt refuses AI crawlers (GPTBot, ClaudeBot…) for this page: its articles are titles and links
    only, never given to an AI step (CLAUDE.md › Data, AleaSoft's rule)"""
    import urllib.robotparser
    host = "{0.scheme}://{0.netloc}".format(urlparse(url))
    if host not in _ai_robots:
        rp = urllib.robotparser.RobotFileParser()
        try:
            r = (get or fn.requests.get)(host + "/robots.txt", headers=fn.UA, timeout=10)
            rp.parse(r.text.splitlines() if r.ok else [])
        except Exception:
            rp.parse([])
        _ai_robots[host] = rp
    rp = _ai_robots[host]
    return any(not rp.can_fetch(b, url) or not rp.can_fetch(b, host + "/") for b in AI_BOTS)


def read_alt_feed(feed, get=None):
    """one outlet's feed: titles, links, description (none when its robots.txt refuses AI crawlers: then noai)"""
    get = get or fn.requests.get
    if not fn.robots_ok(feed["url"]):
        raise PermissionError("robots.txt does not let this fetcher read the feed")
    r = get(feed["url"], headers=fn.UA, timeout=25)
    r.raise_for_status()
    noai = ai_refused(feed["url"], get)
    out = []
    for it in fn.read_feed(feed["url"], r):
        site = urlparse(it["link"]).netloc.lower().removeprefix("www.")
        extra = {"via": "feed"}
        if noai:
            extra["noai"] = True
        out.append(dict(it, snippet="" if noai else it["snippet"], domain=feed["name"], site=site, extra=extra))
    return out


# ── outlets' names ──────────────────────────────────────────────────────────────────────────────────────────────────
def outlet_names(prev=None):
    """web address → the outlet's name as Google News writes it (the trust levels and the vetting read names)"""
    names = dict(prev or {})

    def add(site, name):
        site = (site or "").lower().removeprefix("www.")
        if site and name and not str(name).startswith("http") and name != site:
            names[site] = name
    for path, key in ((GN_POOL, "items"), (Path("data/news.json"), "items")):
        try:
            for r in json.loads(path.read_text(encoding="utf-8")).get(key) or []:
                if r.get("query") or r.get("cls") == "search":
                    add(r.get("site"), r.get("source"))
        except (OSError, ValueError):
            pass
    try:
        for x in json.loads(Path("data/news_vetting_queue.json").read_text(encoding="utf-8")).get("outlets") or []:
            add(x.get("site"), x.get("outlet"))
    except (OSError, ValueError):
        pass
    return names


def _name(site, names):
    s = (site or "").lower().removeprefix("www.")
    while s:
        if s in names:
            return names[s]
        if "." not in s.split(".", 1)[-1]:
            break
        s = s.split(".", 1)[1]            # edition.cnn.com → cnn.com
    return site


# ── the run ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def searches(cfg, db=None):
    """the press searches of fetch_news.py, in its order: config, then the keywords readers follow"""
    out, have = [], set()
    for s in cfg.get("searches", []):
        if re.match(r"^https?://", s["q"]):
            continue
        have.add(s["q"].lower())
        out.append({"q": s["q"], "lang": s.get("lang", "fr"), "src": {"name": "Search", "cls": "search", "tags": s.get("tags", []) + ["watch"],
                                                                      "require": s.get("require")}})
    for kw in fn.followed(db):
        if kw in have:
            continue
        out.append({"q": f'"{kw}" ({fn.ENERGY_Q})', "query": kw, "lang": "fr",
                    "src": {"name": "Search", "cls": "search", "tags": ["watch", "follow"], "require_text": fn.ENERGY_RE}})
    for s in out:
        s["clauses"] = parse_query(s["q"])
    return out


def assign_feed_items(items, qs):
    """each feed article to the first search it answers (a site: search answers in any language, the others in the
    feed's language)"""
    by_q = {}
    for it in items:
        for s in qs:
            site_q = any(a[0] == "site" for c in s["clauses"] for a in c)
            if not site_q and s["lang"] != it.get("lang", s["lang"]):
                continue
            if query_match(s["clauses"], it["title"], it.get("snippet", ""), it["link"]):
                by_q.setdefault(s["q"], []).append(it)
                break
    return by_q


def merge(prev_items, new_items, now, days=WINDOW_DAYS):
    """this run's articles with the earlier runs' of the window, each with the time it was first captured"""
    since = (now - timedelta(days=days)).isoformat(timespec="seconds")
    seen = {}
    for r in prev_items or []:
        if isinstance(r, dict) and r.get("link") and str(r.get("date") or "") >= since:
            seen[r["link"]] = r
    out = {}
    for r in new_items:
        old = seen.pop(r["link"], None)
        r["first_seen"] = (old or {}).get("first_seen") or now.isoformat(timespec="seconds")
        out[r["link"]] = r
    for link, r in seen.items():         # an article not answered this run (its search waits for its turn) stays
        out.setdefault(link, r)
    return list(out.values())


def main(now=None, get=None, sleep=time.sleep, clock=time.monotonic):
    now = now or datetime.now(timezone.utc)
    budget = float(os.environ.get("NEWS_ALT_BUDGET", "480"))
    start = clock()
    cfg = fn.load_config()
    alt_cfg = json.loads(ALT_CONFIG.read_text(encoding="utf-8"))
    db = os.environ.get("SUPABASE_DB_URL")
    try:
        prev = json.loads(OUT.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        prev = {}
    names = outlet_names(prev.get("outlets"))
    qs = searches(cfg, db)
    status = []

    # 1. the outlets' feeds (fast): every run
    feed_items = []
    for feed in alt_cfg.get("feeds", []):
        try:
            got = read_alt_feed(feed, get)
            for it in got:
                it["lang"] = feed.get("lang", "en")
            feed_items += got
            status.append({"name": feed["name"], "kind": "feed", "url": feed["url"], "ok": True, "n": len(got)})
        except Exception as e:
            status.append({"name": feed["name"], "kind": "feed", "url": feed["url"], "ok": False, "error": str(e)[:120]})
    by_q = assign_feed_items(feed_items, qs)

    # 2. GDELT, the searches asked longest ago first, within the time budget
    last = dict((prev.get("gdelt") or {}).get("last") or {})
    gd, asked, errors, limited = {}, 0, 0, 0
    for s in sorted(qs, key=lambda s: last.get(s["q"], "")):
        if clock() - start > budget:
            break
        if asked:
            sleep(GDELT_GAP)
        for attempt in (0, 1):
            try:
                gd[s["q"]] = gdelt(s["clauses"], s["lang"], get)
                last[s["q"]] = now.isoformat(timespec="seconds")
                status.append({"name": s["q"], "kind": "gdelt", "ok": True, "n": len(gd[s["q"]])})
                break
            except RateLimited as e:
                if attempt == 0:
                    sleep(GDELT_GAP * 3)
                    continue
                limited += 1
                status.append({"name": s["q"], "kind": "gdelt", "ok": False, "error": str(e)})
            except Exception as e:
                errors += 1
                status.append({"name": s["q"], "kind": "gdelt", "ok": False, "error": str(e)[:120]})
                break
        asked += 1
        if limited >= 3:                  # GDELT keeps refusing: the next run goes on from here
            break

    # 3. the same steps as a Google News article
    out = []
    for s in qs:
        got = [i for i in gd.get(s["q"], []) + by_q.get(s["q"], []) if i["date"] and i["date"] >= now - timedelta(days=WINDOW_DAYS)]
        for it in got:
            if it["extra"].get("via") == "gdelt":
                it["domain"] = _name(it["site"], names)
                it["title"] = clean_title(it["title"], it["site"], it["domain"])
        extra = {"query": s.get("query", s["q"]), "lang": s["lang"]}
        fn.add_items(out, got, s["src"], now, 10 ** 6, extra)
    # the earlier answers of the window (searches not asked this run keep theirs), then the trust levels on all of them
    items = merge(prev.get("items"), out, now)
    for r in items:
        if r.get("cls") == "search" and r.get("site"):
            r["source"] = _name(r["site"], names) if r.get("via") == "gdelt" else r["source"]
    items = fn.vet_sources(items, cfg, fn.vetting_verdicts(db))
    for r in items:
        if not r.get("other_sources"):
            r.pop("other_sources", None)
    items.sort(key=lambda r: r["date"], reverse=True)
    n_gd = sum(1 for r in items if r.get("via") == "gdelt")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "updated": now.isoformat(timespec="seconds"), "window_days": WINDOW_DAYS,
        "credits": [GDELT_CREDIT, "Outlets' own RSS/Atom feeds (config/news_alt.json): titles, links and descriptions"],
        "gdelt": {"asked": asked, "errors": errors, "rate_limited": limited, "searches": len(qs), "last": last},
        "outlets": {k: v for k, v in sorted(names.items())},
        "sources": status, "items": items}, ensure_ascii=False, separators=(",", ":")))
    print(f"Wrote {OUT}: {len(items)} articles ({n_gd} GDELT, {len(items) - n_gd} feeds); GDELT asked {asked} of {len(qs)} searches"
          + (f", {errors} errors" if errors else "") + (f", {limited} refused (rate)" if limited else "")
          + f"; feeds {sum(1 for x in status if x['kind'] == 'feed' and x['ok'])} of {len(alt_cfg.get('feeds', []))} read")


if __name__ == "__main__":
    main()
