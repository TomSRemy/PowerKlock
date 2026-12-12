#!/usr/bin/env python3
"""Monthly report of the news watch's sources, so the watch shrinks instead of growing (owner, 12 Dec. 2026).

For the last 30 days, per source of config/news_sources.json (each press search `q`, each feed, each page): items
collected, items chosen in the editions (7 O'Klock and the brief, a chosen lead of a group counting for every source of
the group) and the share of off-topic titles (the energy regex of the general outlets' `require`). Verdicts:
  « à garder »     at least one item chosen
  « à surveiller » nothing chosen, but on-topic
  « à retirer »    nothing chosen and ≥ 60 % off-topic, or no item in 30 days
Also lists up to 5 outlets sorted « press » in data/news_vetting.json that brought ≥ 3 on-topic items without being
followed (candidates to add).

Items come from the archive when there is one: the warehouse table news.article when SUPABASE_DB_URL is set, plus the
versions of data/news.json in the git history (one every 6 hours), plus data/news.json itself. Chosen links come from
data/newsletter_history.json and data/newsletter_brief.json, and their past versions in the git history. No network call except the optional database.

Usage  python3 scripts/watch_report.py [--json] [--days 30] [--asof YYYY-MM-DD] [--no-git]
Run on the first Monday of each month by the morning task (config/market_context_task.md › Watch report).
"""
import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# the general outlets' `require` (French) and the general English outlet's: a title matching neither is off-topic
GENERAL_FR = "La Tribune"
GENERAL_EN = "Energy Live News"
OFF_SHARE = 0.6
CANDIDATE_MIN = 3
CANDIDATES_MAX = 5
KEEP, WATCH, DROP = "à garder", "à surveiller", "à retirer"


def load(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def energy_regex(cfg):
    feeds = {f.get("name"): f.get("require") for f in cfg.get("feeds", []) if f.get("require")}
    parts = [feeds.get(GENERAL_FR), feeds.get(GENERAL_EN)]
    if not any(parts):  # fall back on the most used `require`
        reqs = [f["require"] for f in cfg.get("feeds", []) if f.get("require")]
        parts = [max(set(reqs), key=reqs.count)] if reqs else ["énergie|energy"]
    return re.compile("|".join(f"(?:{p})" for p in parts if p), re.I)


def parse_date(s):
    if not s:
        return None
    try:
        d = dt.datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)


def flatten(items):
    """the items of one version of data/news.json, with the members of each group as items of their own"""
    for i in items or []:
        if not isinstance(i, dict) or not i.get("link"):
            continue
        yield i
        for o in i.get("other_sources") or []:
            if isinstance(o, dict) and o.get("link"):
                yield dict(o, lead=i["link"])


def git_versions(root, since, every_hours=6, path="data/news.json"):
    """`path` as it was every `every_hours` hours since `since` (empty outside a git checkout)"""
    try:
        log = subprocess.run(["git", "log", f"--since={since.isoformat()}", "--format=%H %cI", "--", path],
                             cwd=root, capture_output=True, text=True, timeout=60).stdout.split("\n")
    except (OSError, subprocess.SubprocessError):
        return
    last = None
    for line in reversed([x for x in log if x.strip()]):
        sha, when = line.split(" ", 1)
        t = parse_date(when)
        if last and t and (t - last).total_seconds() < every_hours * 3600:
            continue
        last = t
        try:
            yield json.loads(subprocess.run(["git", "show", f"{sha}:{path}"], cwd=root, capture_output=True,
                                            text=True, timeout=60).stdout)
        except (ValueError, subprocess.SubprocessError):
            continue


def db_items(since):
    db = os.environ.get("SUPABASE_DB_URL")
    if not db:
        return []
    try:
        import psycopg
        with psycopg.connect(db, connect_timeout=20, prepare_threshold=None) as conn, conn.cursor() as cur:
            cur.execute("select link, title, source, published from news.article where published >= %s", (since,))
            return [{"link": r[0], "title": r[1], "source": r[2], "date": r[3].isoformat() if r[3] else None} for r in cur]
    except Exception as e:  # the archive is optional: the local files still give a report
        print(f"news.article not read ({str(e)[:80]}): local files only.", file=sys.stderr)
        return []


def collect(versions, extra, start, end):
    """every item seen in the window, by link (a later version wins, and keeps the search that found it)"""
    seen = {}
    for items in versions:
        for i in flatten(items):
            d = parse_date(i.get("date"))
            if d and not (start <= d <= end):
                continue
            old = seen.get(i["link"], {})
            rec = dict(old, **{k: v for k, v in i.items() if v not in (None, "", [])})
            seen[i["link"]] = rec
    for i in extra:  # the warehouse archive: outlet and title only
        d = parse_date(i.get("date"))
        if i.get("link") and (not d or start <= d <= end):
            seen.setdefault(i["link"], i)
    return seen


def chosen_links(histories, briefs, start_day, end_day):
    """links chosen by the editions of the window (7 O'Klock's last 10 editions, the brief's articles and links;
    past versions of both files extend it beyond their own memory)"""
    out = set()
    for history in histories:
        for day, ed in ((history or {}).get("days") or {}).items():
            if start_day <= day <= end_day and isinstance(ed, dict):
                out.update(x for x in ed.get("links") or [] if isinstance(x, str))
    for brief in briefs:
        if not isinstance(brief, dict) or not start_day <= str(brief.get("asof") or end_day) <= end_day:
            continue
        for key in ("articles", "articles_week"):
            out.update(a.get("link") for a in brief.get(key) or [] if isinstance(a, dict) and a.get("link"))
        for key in ("links", "links_week"):
            out.update(x for x in brief.get(key) or [] if isinstance(x, str))
    out.discard(None)
    return out


def source_keys(item, feed_names):
    """the configured sources an item counts for"""
    keys = set()
    if item.get("query"):
        keys.add(("search", item["query"]))
    src = (item.get("source") or "").strip().lower()
    if src in feed_names:
        keys.add(feed_names[src])
    if item.get("parliament"):
        keys.add(("page", "Parlement"))
    return keys


def report(cfg, items, chosen, vetting, days, status=None):
    rx = energy_regex(cfg)
    feed_names = {}
    rows = {}
    for s in cfg.get("searches", []):
        rows[("search", s["q"])] = {"kind": "search", "name": s["q"]}
    for kind in ("feeds", "pages"):
        for f in cfg.get(kind, []):
            k = (kind[:-1], f["name"])
            rows[k] = {"kind": kind[:-1], "name": f["name"]}
            feed_names[f["name"].strip().lower()] = k
    errors = {(x.get("name") or "").strip().lower(): x.get("error") for x in status or [] if isinstance(x, dict) and x.get("ok") is False}
    for r in rows.values():
        r.update(items=0, chosen=0, off=0)
        if errors.get(r["name"].strip().lower()):
            r["error"] = str(errors[r["name"].strip().lower()])[:120]
    # a chosen lead counts for every source of its group
    groups = {}
    for link, i in items.items():
        if i.get("lead"):
            groups.setdefault(i["lead"], []).append(link)
    chosen_all = set(chosen)
    for lead in list(chosen):
        chosen_all.update(groups.get(lead, []))
    for link, i in items.items():
        on = bool(rx.search(i.get("title") or ""))
        for k in source_keys(i, feed_names):
            r = rows.get(k)
            if not r:
                continue
            r["items"] += 1
            r["off"] += 0 if on else 1
            r["chosen"] += 1 if link in chosen_all else 0
    for r in rows.values():
        r["off_share"] = round(r["off"] / r["items"], 2) if r["items"] else None
        if r["chosen"]:
            r["verdict"] = KEEP
        elif not r["items"] or r["off_share"] >= OFF_SHARE:
            r["verdict"] = DROP
        else:
            r["verdict"] = WATCH
    order = {DROP: 0, WATCH: 1, KEEP: 2}
    table = sorted(rows.values(), key=lambda r: (order[r["verdict"]], -r["chosen"], -r["items"], r["name"].lower()))
    # outlets sorted « press » by the morning task, not followed, with ≥ 3 on-topic items
    followed = set(feed_names)
    sites = {m.lower() for s in cfg.get("searches", []) for m in re.findall(r"site:([\w.-]+)", s["q"])}
    press = {n.lower(): n for n, v in ((vetting or {}).get("outlets") or {}).items() if (v or {}).get("level") == "press"}
    cands = {}
    for link, i in items.items():
        name = press.get((i.get("source") or "").strip().lower())
        if not name or name.lower() in followed or (i.get("site") or "").lower() in sites:
            continue
        c = cands.setdefault(name, {"name": name, "items": 0, "on_topic": 0, "chosen": 0, "site": i.get("site")})
        c["items"] += 1
        c["on_topic"] += 1 if rx.search(i.get("title") or "") else 0
        c["chosen"] += 1 if link in chosen_all else 0
        c["site"] = c["site"] or i.get("site")
    cands = sorted((c for c in cands.values() if c["on_topic"] >= CANDIDATE_MIN), key=lambda c: (-c["chosen"], -c["on_topic"], c["name"]))
    return {"days": days, "sources": table, "candidates": cands[:CANDIDATES_MAX],
            "counts": {v: sum(1 for r in table if r["verdict"] == v) for v in (KEEP, WATCH, DROP)}}


def markdown(rep, start, end):
    c = rep["counts"]
    out = [f"## Veille : rapport des sources, {start} → {end} ({rep['days']} jours)", "",
           f"{len(rep['sources'])} sources : {c[KEEP]} {KEEP}, {c[WATCH]} {WATCH}, {c[DROP]} {DROP}.", "",
           "| Verdict | Source | Type | Articles | Retenus | Hors sujet |", "|---|---|---|---:|---:|---:|"]
    kinds = {"search": "recherche", "feed": "flux", "page": "page"}
    for r in rep["sources"]:
        off = "–" if r["off_share"] is None else f"{round(r['off_share'] * 100)} %"
        name = r["name"].replace("|", "\\|")
        err = " (en erreur au dernier passage)" if r.get("error") else ""
        out.append(f"| {r['verdict']} | {name}{err} | {kinds[r['kind']]} | {r['items']} | {r['chosen']} | {off} |")
    out += ["", f"### Candidats (« presse » non suivis, ≥ {CANDIDATE_MIN} articles dans le sujet)", ""]
    if rep["candidates"]:
        for k in rep["candidates"]:
            out.append(f"- {k['name']}{' (' + k['site'] + ')' if k.get('site') else ''} : {k['on_topic']} articles dans le sujet, {k['chosen']} retenus")
    else:
        out.append("- aucun")
    return "\n".join(out)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--json", action="store_true", help="machine-readable output")
    ap.add_argument("--days", type=int, default=30)
    ap.add_argument("--asof", help="last day of the window (YYYY-MM-DD, default today)")
    ap.add_argument("--root", default=ROOT, help="repository root (tests)")
    ap.add_argument("--no-git", action="store_true", help="do not read past versions of data/news.json")
    a = ap.parse_args(argv)
    root = a.root
    end_day = a.asof or dt.datetime.now(dt.timezone.utc).date().isoformat()
    end = dt.datetime.fromisoformat(end_day).replace(tzinfo=dt.timezone.utc) + dt.timedelta(days=1)
    start = end - dt.timedelta(days=a.days)
    start_day = start.date().isoformat()
    cfg = load(os.path.join(root, "config", "news_sources.json"), {})
    news = load(os.path.join(root, "data", "news.json"), {}) or {}
    past = (lambda path: []) if a.no_git else (lambda path: list(git_versions(root, start, path=path)))
    versions = [d.get("items") if isinstance(d, dict) else d for d in past("data/news.json")]
    versions.append(news.get("items") if isinstance(news, dict) else news)
    items = collect(versions, db_items(start), start, end)
    histories = past("data/newsletter_history.json") + [load(os.path.join(root, "data", "newsletter_history.json"))]
    briefs = past("data/newsletter_brief.json") + [load(os.path.join(root, "data", "newsletter_brief.json"))]
    chosen = chosen_links(histories, briefs, start_day, end_day)
    rep = report(cfg, items, chosen, load(os.path.join(root, "data", "news_vetting.json")), a.days,
                 news.get("sources") if isinstance(news, dict) else None)
    rep.update(start=start_day, end=end_day, n_items=len(items), n_chosen=len(chosen))
    if a.json:
        print(json.dumps(rep, ensure_ascii=False, indent=1))
    else:
        print(markdown(rep, start_day, end_day))
    return 0


if __name__ == "__main__":
    sys.exit(main())
