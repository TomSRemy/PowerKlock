#!/usr/bin/env python3
"""
The alternative press search (the owner, 12 Dec. 2026: « garder Google News pour l'instant ; construire une alternative à
côté ; quand on bascule, Google News reste en challenger pour mesurer notre méthode »). It runs the same press searches
as scripts/fetch_news.py (config/news_sources.json › searches, and the keywords readers follow) without Google News:

- the GDELT DOC 2.0 API (api.gdeltproject.org, The GDELT Project): titles, links, outlet and the time GDELT first saw
  the article only. GDELT's terms: « all datasets released by the GDELT Project are available for unlimited and
  unrestricted use for any academic, commercial, or governmental use of any kind without fee », with a citation and a
  link to https://www.gdeltproject.org/ (credited in data/news_alt.json and on Data status). GDELT allows one request
  every 5 seconds per address and answers more with HTTP 429 in plain text (« Please limit requests to one every 5
  seconds… »); GitHub's runners share their addresses, and 109 searches asked one by one were refused after 6 (12 Dec.
  2026). So the searches are asked in batches (plan_batches: about 20 requests for 105 searches): by language, each
  search by its most telling clause, OR-joined, up to 250 articles newest first since the batch was last answered; the
  answers are given back to the searches here by their titles (assign_gdelt). One request every GDELT_GAP seconds; a
  refusal waits 10 s, then twice as long each time (or GDELT's Retry-After), 2 minutes at most, until the run's time
  budget (NEWS_ALT_BUDGET, less GKG_RESERVE for the files) is spent; a connection GDELT closes counts as a refusal;
  the batches not answered keep their earlier answers and go first next run;
- GDELT's 15-minute files (data.gdeltproject.org/gdeltv2, GKG 2.0, same terms; static files, no rate limit): the
  articles GDELT read since the last run, their page title from the file's Extras field; an article answers a search
  when its title does (English-language outlets; the translated stream, French among others, when it is published);
- the RSS/Atom feeds outlets publish for that purpose (config/news_alt.json › feeds: the outlets Google News brought
  most often, and energy outlets), read only when the outlet's robots.txt lets this fetcher read the feed and its
  server answers it (a 403 is a refusal: not read); titles, links and the feed's own description only. A feed whose
  robots.txt refuses AI crawlers (GPTBot, ClaudeBot…) gives titles and links only, marked noai. Each article is kept
  for the first search whose words it contains (title and description), as Google News would have found it.

Every article goes through the same steps as a Google News one (fetch_news.add_items: subjects, countries, the
search's « require »; vet_sources: blocked outlets left out, trust level, noai). An outlet is named as Google News
names it when it was met there (data/news_gn.json, data/news.json), else by its web address.

Out  data/news_alt.json  {"updated", "window_days", "credits", "gdelt": {...}, "outlets": {site: name}, "sources": [...],
                          "items": [same shape as data/news.json items, plus "via" (gdelt | feed), "gdelt" (doc | gkg),
                                    "lang", "first_seen"]}
Not read by any page: scripts/news_compare.py measures it against Google News; config/news_sources.json › press_search
decides whether the site uses it (fetch_news.py).
    python scripts/fetch_news_alt.py
"""
import functools
import json
import math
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
GKG_CREDIT = "The GDELT Project, https://www.gdeltproject.org/ (GKG 2.0 15-minute files, data.gdeltproject.org)"
GDELT_GAP = 5.5            # seconds between two GDELT requests (GDELT: « one every 5 seconds »)
GDELT_MAX = 250            # articles a request (GDELT's default 75, at most 250)
GDELT_BACKOFF = 10.0       # first wait after a refusal (HTTP 429), doubled at each refusal in a row
GDELT_BACKOFF_MAX = 120.0  # the longest wait between two requests
GDELT_TRIES = 3            # refusals in a row for one batch before the next batch is tried (it stays first next run)
BATCH_TERMS = 12           # OR terms in a GDELT batch
SOLO_SCORE = 40            # a search whose most telling clause scores less is asked alone, all its words together
BATCH_CHARS = 400          # characters of a batch query (GDELT documents no limit; a query it finds too long is split)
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
    rx = _word_rx(v)
    return rx is not None and rx.search(text) is not None


@functools.lru_cache(maxsize=None)
def _word_rx(v):
    words = v.split()
    if not words:
        return None
    # a word also matches its singular or plural (« navire » for « navires », « batteries » for « batterie »)
    stem = lambda w: w[:-1] if len(w) > 4 and w[-1] in "sx" else w  # noqa: E731
    return re.compile(r"(?<![a-z0-9])" + r"[\s\-]+".join(re.escape(stem(w)) + r"(?:s|x|es)?" for w in words) + r"(?![a-z0-9])")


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
    def __init__(self, msg, retry_after=None):
        super().__init__(msg)
        self.retry_after = retry_after


class QueryTooLong(ValueError):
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
                      "domain": site, "site": site, "extra": {"via": "gdelt", "gdelt": "doc"}})
    return items


def _retry_after(r):
    try:
        v = (getattr(r, "headers", None) or {}).get("Retry-After")
        return max(0.0, float(v)) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


def gdelt_get(query, timespan, get=None):
    """one GDELT DOC request (mode ArtList, JSON, newest first, up to GDELT_MAX articles). GDELT answers its errors in
    plain text: « Please limit requests to one every 5 seconds… » (HTTP 429) is a refusal for the rate, a query GDELT
    finds too long or too complex is split by the caller, any other text is an error"""
    get = get or fn.requests.get
    try:
        r = get(GDELT_DOC, params=dict(query=query, mode="ArtList", format="json", maxrecords=GDELT_MAX,
                                       timespan=timespan, sort="DateDesc"), headers=fn.UA, timeout=40)
    except (OSError, getattr(fn.requests, "RequestException", OSError)) as e:
        # GDELT also closes the connection when busy (« Connection reset by peer », 12 Dec. 2026): waited as a refusal
        raise RateLimited("GDELT: no answer (%s)" % type(e).__name__)
    text = (r.text or "").strip()
    if r.status_code == 429 or text.startswith("Please limit requests"):
        raise RateLimited("GDELT asks to slow down", _retry_after(r))
    if text and not text.startswith("{") and re.search(r"too (long|complex|many)|maximum", text, re.I):
        raise QueryTooLong("GDELT: " + text[:120])
    r.raise_for_status()
    if not text:
        return []                      # no article: GDELT answers an empty page
    if not text.startswith("{"):
        raise ValueError("GDELT: " + text[:120])
    return parse_gdelt(json.loads(text, strict=False))


def gdelt(clauses, lang, get=None, timespan="7d"):
    """one search alone (the batches below are the collector's way; this one is kept for a single search)"""
    items = gdelt_get(gdelt_query(clauses, lang), timespan, get)
    paths = [a[1] for c in clauses for a in c if a[0] == "site" and "/" in a[1] and not a[2]]
    if paths:                          # site:x.com/path: GDELT keeps the outlet, the path is checked here
        items = [i for i in items if any(_term_hit(("site", p), "", i["link"]) for p in paths)]
    return items


# ── the searches in batches: far fewer GDELT requests ─────────────────────────────────────────────────────────────
# GDELT asks for one request every 5 seconds per address, and GitHub's runners share their addresses: 109 searches
# asked one by one were refused after 6 (12 Dec. 2026). So the searches of one language and subject are asked together,
# each by its most telling clause (its « anchor »), OR-joined in one query of at most BATCH_TERMS terms and BATCH_CHARS
# characters (GDELT does not nest OR blocks, two OR blocks side by side are fine); the answers (up to 250, newest first,
# since the batch was last answered) are given back to the searches here, with the same reading of the searches as for
# the feeds.
GENERIC = {"electricite", "energie", "prix", "price", "prices", "power", "energy", "electricity", "gas", "gaz", "oil",
           "petrole", "europe", "france", "market", "marche", "reseau", "grid", "rapport", "report", "nucleaire",
           "nuclear", "renouvelable", "renouvelables", "renewables", "producteurs", "fournisseurs", "solaire", "solar",
           "wind", "eolien", "navires", "tanker", "arret", "modulation", "batteries", "stockage", "trimestre", "vent",
           "allemagne", "germany", "spot", "european", "russia", "crude", "maintenance", "outage", "approvisionnement", "sanctions", "russie"}


def _gd_term(term):
    """one term in GDELT's words (None: GDELT would refuse it, fewer than 3 letters)"""
    kind, v, neg, raw = term
    if kind == "site":
        t = "domain:" + v.split("/")[0]
    elif kind == "phrase":
        if len(raw) < 3:
            return None
        t = '"%s"' % raw.replace('"', "")
    else:
        if len(raw) < 3:
            return None
        t = raw
    return ("-" if neg else "") + t


def _term_score(term):
    kind, v, neg, raw = term
    if kind == "site":
        return 1000
    if kind == "phrase" and " " in v:
        return 100 + len(v)
    base = len(v) + (40 if raw[:1].isupper() else 0) + (20 if raw.isupper() and len(raw) > 2 else 0)
    return base - (60 if v in GENERIC else 0)


def anchor(s, score=False):
    """the search's most telling clause, the one GDELT is asked: an outlet (site:), else a phrase, else a name or an
    acronym, else its longest word; an OR clause is as broad as its broadest term (score=True: (clause, its score))"""
    best, best_score = None, None
    for i, alts in enumerate(s["clauses"]):
        pos = [a for a in alts if not a[2]]
        if not pos or any(_gd_term(a) is None for a in pos):
            continue
        sc = min(_term_score(a) for a in pos) - len(pos)
        if best_score is None or sc > best_score:
            best, best_score = i, sc
    return (best, best_score) if score else best


_TOPICS = ("markets", "regulation", "power", "renewables", "gas", "geopolitics", "report", "carbon")


def _topic(s):
    return next((t for t in s["src"].get("tags", []) if t not in ("fr", "watch", "follow")), "other")


def _batch_query(terms, extra=None, lang=None):
    def block(ts):
        return ts[0] if len(ts) == 1 else "(" + " OR ".join(ts) + ")"
    q = block(terms)
    if extra:
        q += " " + block(extra)
    if lang:
        q += " sourcelang:" + LANGS.get(lang, "english")
    return q


def plan_batches(qs, max_terms=None, max_chars=None):
    """the searches → GDELT batches: by language, then outlets (site:, any language) or words, subject by subject; each batch is
    {"key", "lang", "query", "qs" (the searches it answers, in their order)}. An outlet search with words asks its
    outlets with the words of all of them OR-joined (« (domain:a OR domain:b) (gas OR LNG) »): broader, the words are
    checked here."""
    max_terms = max_terms or BATCH_TERMS
    max_chars = max_chars or BATCH_CHARS
    groups, batches = {}, []
    for s in qs:
        a, sc = anchor(s, score=True)
        if a is None:
            continue
        if sc < SOLO_SCORE:            # only common words (« stockage batteries électricité France »): asked alone,
            batches.append({"lang": s["lang"], "query": gdelt_query(s["clauses"], s["lang"]), "qs": [s["q"]],
                            "key": s["lang"] + ":solo:" + s["q"]})  # all its words together
            continue
        terms = [_gd_term(t) for t in s["clauses"][a] if not t[2]]
        site = any(t[0] == "site" for t in s["clauses"][a])
        words = []
        if site:                       # the outlet's words: all of them, OR-joined (checked here on the answers)
            words = list(dict.fromkeys(w for i, c in enumerate(s["clauses"]) if i != a
                                       for w in (_gd_term(t) for t in c if not t[2] and t[0] != "site") if w))
            gkey = (s["lang"], "site+words") if words else ("any", "site")
        else:
            gkey = (s["lang"], "words")
        groups.setdefault(gkey, []).append((s, terms, words))
    for k, members in groups.items():  # the searches of one subject side by side (sorted is stable: config order kept)
        members.sort(key=lambda m: _TOPICS.index(_topic(m[0])) if _topic(m[0]) in _TOPICS else len(_TOPICS))
    for (lang, topic), members in groups.items():
        site = topic.startswith("site")
        cur, terms, words = [], [], []

        def close():
            if cur:
                q = _batch_query(terms, words or None, None if site else lang)
                batches.append({"lang": lang, "query": q, "qs": [m["q"] for m in cur],
                                "key": lang + ":" + topic + ":" + "|".join(sorted(m["q"] for m in cur))})
        for s, t, w in members:
            nt = terms + [x for x in t if x not in terms]
            nw = words + [x for x in w if x not in words]
            if cur and (len(nt) > max_terms or len(nw) > max_terms
                        or len(_batch_query(nt, nw or None, None if site else lang)) > max_chars):
                close()
                cur, terms, words = [], [], []
                nt, nw = list(dict.fromkeys(t)), list(dict.fromkeys(w))
            cur.append(s)
            terms, words = nt, nw
        close()
    return batches


def loose_match(s, title, link, a=None):
    """a GDELT answer that did not show all of the search's words in its title (GDELT reads the article's text, not
    only its title): kept for a search of its batch when the title has the search's anchor and misses at most one of
    its other clauses, and none of its left-out words"""
    clauses = s["clauses"]
    a = anchor(s) if a is None else a
    if a is None or len([c for c in clauses if any(not t[2] for t in c)]) < 2:
        return False
    text = fold(title)
    missing = 0
    for i, alts in enumerate(clauses):
        if any(_term_hit(t, text, link) for t in alts if t[2]):
            return False
        pos = [t for t in alts if not t[2]]
        if pos and not any(_term_hit(t, text, link) for t in pos):
            if i == a:
                return False
            missing += 1
    return missing <= 1


def _lang_ok(s, lang):
    return lang is None or s["lang"] == lang or any(a[0] == "site" for c in s["clauses"] for a in c)


def assign_gdelt(items, qs, batch_qs=()):
    """each GDELT article to the first search it answers (its title, as for the feeds), else to the first search of
    the batch that brought it that it nearly answers (loose_match)"""
    by_q = {}
    batch = [s for s in qs if s["q"] in set(batch_qs)]
    for it in items:
        lang = it.get("lang")
        hit = next((s for s in qs if _lang_ok(s, lang) and query_match(s["clauses"], it["title"], "", it["link"])), None)
        if hit is None:
            hit = next((s for s in batch if loose_match(s, it["title"], it["link"])), None)
        if hit is not None:
            by_q.setdefault(hit["q"], []).append(it)
    return by_q


def _timespan(last_iso, now):
    """from the batch's oldest answer to now, with an hour's margin; 7 days at most (the window), an hour at least"""
    try:
        since = datetime.fromisoformat(last_iso)
        hours = math.ceil((now - since).total_seconds() / 3600) + 1
    except (TypeError, ValueError):
        hours = WINDOW_DAYS * 24
    hours = max(1, min(hours, WINDOW_DAYS * 24))
    return f"{WINDOW_DAYS}d" if hours >= WINDOW_DAYS * 24 else f"{hours}h"


# ── GDELT's 15-minute files (GKG) ───────────────────────────────────────────────────────────────────────────────────
# Static files (data.gdeltproject.org, no rate limit): every 15 minutes the Global Knowledge Graph of the articles
# GDELT read, one line an article, its page title in the Extras field (<PAGE_TITLE>). About 3 MB zipped, 600 to 1,000
# articles (English-language outlets); the translated stream (other languages, srclc:fra for French) is read when
# published. Only the URL, outlet, title and time are kept; an article answers a search when its title does.
GKG_INDEX = {"en": "https://data.gdeltproject.org/gdeltv2/lastupdate.txt",
             "tr": "https://data.gdeltproject.org/gdeltv2/lastupdate-translation.txt"}
GKG_FILE = {"en": "https://data.gdeltproject.org/gdeltv2/{ts}.gkg.csv.zip",
            "tr": "https://data.gdeltproject.org/gdeltv2/{ts}.translation.gkg.csv.zip"}
GKG_RESERVE = 90.0                  # seconds of the run's budget kept for the files (the API's batches come first)
GKG_MAX_FILES = 12                  # 3 hours of files a run at most (the runs are hourly, every 3 hours at weekends)
_PAGE_TITLE = re.compile(r"<PAGE_TITLE>(.*?)</PAGE_TITLE>", re.S)
_SRCLC = re.compile(r"srclc:([a-z]{3})")
ISO3 = {"fra": "fr", "eng": "en", "deu": "de", "spa": "es", "ita": "it", "nld": "nl", "por": "pt"}


def gkg_latest(text):
    """lastupdate.txt → the timestamp of the latest GKG file (YYYYMMDDHHMMSS)"""
    m = re.search(r"/(\d{14})\.(?:translation\.)?gkg\.csv\.zip", text or "")
    return m.group(1) if m else None


def gkg_slots(latest, since=None, max_files=None):
    """the files to read, oldest first: those after the last one read, up to the latest, GKG_MAX_FILES at most"""
    max_files = max_files or GKG_MAX_FILES
    end = datetime.strptime(latest, "%Y%m%d%H%M%S")
    out, t = [], end
    while len(out) < max_files:
        ts = t.strftime("%Y%m%d%H%M%S")
        if since and ts <= since:
            break
        out.append(ts)
        t -= timedelta(minutes=15)
    return out[::-1]


def parse_gkg(raw, default_lang="en"):
    """one GKG file (the CSV, tab-separated, without its zip) → articles with a page title: title, link, outlet, the
    time of the file (when GDELT read it), language"""
    if isinstance(raw, bytes):
        raw = raw.decode("utf-8", "replace")
    import html
    items = []
    for line in raw.split("\n"):
        f = line.split("\t")
        if len(f) < 27 or f[2] != "1":           # 1 = a web page (the others: citations, PDFs, …)
            continue
        url = f[4].strip()
        m = _PAGE_TITLE.search(f[26])
        if not url.startswith(("http://", "https://")) or not m:
            continue
        try:
            d = datetime.strptime(f[1], "%Y%m%d%H%M%S").replace(tzinfo=timezone.utc)
        except ValueError:
            continue
        lc = _SRCLC.search(f[25] or "")
        lang = ISO3.get(lc.group(1), lc.group(1)) if lc else default_lang
        site = (urlparse(url).netloc or f[3]).lower().removeprefix("www.")
        title = clean_title(html.unescape(m.group(1)), site)
        if title:
            items.append({"title": title, "link": url, "date": d, "snippet": "", "domain": site, "site": site,
                          "lang": lang, "extra": {"via": "gdelt", "gdelt": "gkg"}})
    return items


def read_gkg(stream, since, get=None, max_files=None):
    """the GKG files of one stream (« en », « tr ») published since the last one read → (articles, last timestamp,
    files read); a file not published (404) is passed"""
    import io
    import zipfile
    get = get or fn.requests.get
    r = get(GKG_INDEX[stream], headers=fn.UA, timeout=20)
    r.raise_for_status()
    latest = gkg_latest(r.text)
    if not latest:
        raise ValueError("GDELT GKG: no file in " + GKG_INDEX[stream])
    items, last, n = [], since, 0
    for ts in gkg_slots(latest, since, max_files):
        z = get(GKG_FILE[stream].format(ts=ts), headers=fn.UA, timeout=60)
        if z.status_code == 404:
            continue
        z.raise_for_status()
        with zipfile.ZipFile(io.BytesIO(z.content)) as zf:
            raw = zf.read(zf.namelist()[0])
        items += parse_gkg(raw, "en")
        last, n = ts, n + 1
    return items, last, n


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

    last = dict((prev.get("gdelt") or {}).get("last") or {})
    gkg_last = dict((prev.get("gdelt") or {}).get("gkg_last") or {})
    gd, gkg_files, gkg_rows = {}, 0, 0
    # 2. GDELT's DOC API in batches, those answered longest ago first; one request every GDELT_GAP seconds, a refusal
    # waits longer each time (or as long as GDELT says), the batches not answered this run go first next run
    by_q_s = {s["q"]: s for s in qs}
    queue = sorted(plan_batches(qs), key=lambda b: min(last.get(q, "") for q in b["qs"]))
    n_batches = len(queue)
    asked, answered, errors, limited, refused_row, tries, plan = 0, 0, 0, 0, 0, {}, []
    wait = 0.0
    while queue:
        b = queue[0]
        if clock() - start + wait > budget - GKG_RESERVE:   # time kept for GDELT's files
            break
        if wait:
            sleep(wait)
        asked += 1
        try:
            got = gdelt_get(b["query"], _timespan(min(last.get(q, "") for q in b["qs"]) or None, now), get)
        except RateLimited as e:
            limited += 1
            refused_row += 1
            tries[b["key"]] = tries.get(b["key"], 0) + 1
            if tries[b["key"]] >= GDELT_TRIES:         # this batch keeps being refused: the others have their turn
                queue.append(queue.pop(0))
                tries[b["key"]] = 0
            wait = max(e.retry_after or 0, min(GDELT_BACKOFF * 2 ** (refused_row - 1), GDELT_BACKOFF_MAX), GDELT_GAP)
            continue
        except QueryTooLong as e:
            queue.pop(0)
            if len(b["qs"]) > 1:                     # too long for GDELT: asked in two halves
                half = len(b["qs"]) // 2
                n_batches += 1
                queue[:0] = [dict(h, key=b["key"] + f"/{i}") for i, h in enumerate(
                    plan_batches([by_q_s[q] for q in part], max_terms=10 ** 6, max_chars=10 ** 6)[0] for part in (b["qs"][:half], b["qs"][half:]))]
            else:
                errors += 1
                status.append({"name": b["query"], "kind": "gdelt", "ok": False, "error": str(e)[:120]})
            wait = GDELT_GAP
            continue
        except Exception as e:
            queue.pop(0)
            errors += 1
            status.append({"name": b["query"], "kind": "gdelt", "ok": False, "error": str(e)[:120]})
            wait = GDELT_GAP
            continue
        queue.pop(0)
        refused_row, wait = 0, GDELT_GAP
        answered += 1
        for it in got:
            it["lang"] = None if b["query"].count("sourcelang:") == 0 else b["lang"]
        for q, its in assign_gdelt(got, qs, b["qs"]).items():
            gd.setdefault(q, []).extend(its)
        for q in b["qs"]:
            last[q] = now.isoformat(timespec="seconds")
        plan.append({"query": b["query"], "searches": len(b["qs"]), "n": len(got), "saturated": len(got) >= GDELT_MAX})
        status.append({"name": b["query"], "kind": "gdelt", "ok": True, "n": len(got), "searches": len(b["qs"])})
    if limited:
        status.append({"name": "GDELT DOC API", "kind": "gdelt", "ok": answered > 0, "error": f"{limited} refusals (rate)"})

    # 3. GDELT's 15-minute files (static, no rate limit): the articles read since the last run, in the time left
    for stream in ("en", "tr"):
        if clock() - start > budget:
            break
        try:
            got, gkg_last[stream], n = read_gkg(stream, gkg_last.get(stream), get)
            gkg_files += n
            gkg_rows += len(got)
            for q, its in assign_gdelt(got, qs).items():
                gd.setdefault(q, []).extend(its)
            status.append({"name": "GDELT GKG " + stream, "kind": "gdelt-gkg", "ok": True, "n": len(got), "files": n})
        except Exception as e:
            status.append({"name": "GDELT GKG " + stream, "kind": "gdelt-gkg", "ok": False, "error": str(e)[:120]})

    # 4. the same steps as a Google News article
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
        "credits": [GDELT_CREDIT, GKG_CREDIT, "Outlets' own RSS/Atom feeds (config/news_alt.json): titles, links and descriptions"],
        "gdelt": {"asked": asked, "answered": answered, "batches": n_batches, "errors": errors, "rate_limited": limited,
                  "searches": len(qs), "plan": plan, "last": last, "gkg_last": gkg_last, "gkg_files": gkg_files,
                  "gkg_articles": gkg_rows},
        "outlets": {k: v for k, v in sorted(names.items())},
        "sources": status, "items": items}, ensure_ascii=False, separators=(",", ":")))
    n_gkg = sum(1 for r in items if r.get("via") == "gdelt" and r.get("gdelt") == "gkg")
    print(f"Wrote {OUT}: {len(items)} articles ({n_gd - n_gkg} GDELT DOC, {n_gkg} GDELT files, {len(items) - n_gd} feeds); "
          f"GDELT DOC answered {answered} of {n_batches} batches ({len(qs)} searches) in {asked} requests"
          + (f", {errors} errors" if errors else "") + (f", {limited} refused (rate)" if limited else "")
          + f"; GDELT files {gkg_files} read ({gkg_rows} titled articles)"
          + f"; feeds {sum(1 for x in status if x['kind'] == 'feed' and x['ok'])} of {len(alt_cfg.get('feeds', []))} read")


if __name__ == "__main__":
    main()
