"""
The newsletter's charts, drawn as PNG images (mail clients do not show charts drawn in code):

  - the chart of the lead story (« À la une »), chosen by the story's own words: M0, spot, gas, carbon, guarantees of
    origin, nuclear availability, forwards, negative prices. A story that matches none has no chart.
  - PowerBrunch: France spot of the week before, day by day, with a numbered marker on each dated event of the week
    (data/events.json). No event, no marker.

Every chart reads the repository's data files, the same as the site's pages, and names its source.
Out data/newsletter_img/<name>.png, PowerBrunch's catalogue charts <date>_brunch_<id>.jpg (light background for the mail;
the site shows the same file).
"""
import json
import os
import re
from datetime import date, timedelta

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(ROOT, "data")
IMG = os.path.join(D, "newsletter_img")
MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."]
INK, GRID, MUTED, LINE, MARK = "#121212", "#E6E6E6", "#6B6B6B", "#0B7A62", "#B8322D"


def load(*p):
    try:
        with open(os.path.join(D, *p)) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def day_avg(d):
    return (((load("history", "daily", d.isoformat() + ".json") or {}).get("zones") or {}).get("FR") or {}).get("avg")


def day_neg(d):
    return (((load("history", "daily", d.isoformat() + ".json") or {}).get("zones") or {}).get("FR") or {}).get("negH")


# ── series, each [(label, value)] with its title, unit, source and page of the site ──
def s_m0(today):
    off = (load("cre_m0.json") or {}).get("official") or {}
    sol, win = off.get("solar") or {}, off.get("wind") or {}
    ks = sorted(sol)[-12:]
    if len(ks) < 6:
        return None
    return {"title": "M0 publiés par la CRE, 12 derniers mois", "unit": "€/MWh", "src": "CRE", "page": "renewables/m0",
            "lines": [("Solaire", [(MOIS[int(k[5:]) - 1], sol[k]) for k in ks]), ("Éolien", [(MOIS[int(k[5:]) - 1], win.get(k)) for k in ks])]}


def s_spot(today):
    pts = [(f"{d.day}", day_avg(d)) for d in (today - timedelta(days=k) for k in range(20, -1, -1))]
    pts = [p for p in pts if p[1] is not None]
    if len(pts) < 7:
        return None
    return {"title": "Spot France, 3 dernières semaines (moyennes journalières)", "unit": "€/MWh", "src": "ENTSO-E", "page": "markets/spot", "lines": [("Spot", pts)]}


def s_commo(key, title, unit, page):
    def f(today):
        cs = (load("history", "commodities_series.json") or {}).get("series") or (load("commodities.json") or {}).get("series") or {}
        p = [x for x in ((cs.get(key) or {}).get("points") or []) if x[1] is not None][-60:]
        if len(p) < 10:
            return None
        return {"title": title, "unit": unit, "src": "PowerKlock", "page": page, "lines": [(title.split(",")[0], [(f"{int(str(d)[8:10])} {MOIS[int(str(d)[5:7]) - 1]}", v) for d, v in p])]}
    return f


def s_go(today):
    import csv
    try:
        with open(os.path.join(D, "go_prices.csv")) as fh:
            rows = [r for r in csv.DictReader(fh) if r.get("term", "").replace(" ", "") == "Y+1" and r.get("bid")]
    except OSError:
        return None
    rows.sort(key=lambda r: r["mail_date"])
    rows = rows[-26:]
    if len(rows) < 6:
        return None
    mid = lambda r: (float(r["bid"]) + float(r["ask"])) / 2 if r.get("ask") else float(r["bid"])  # noqa: E731
    return {"title": "Garanties d'origine, année suivante, 6 derniers mois", "unit": "€/MWh", "src": "Commerg", "page": "markets/go",
            "lines": [("GO", [(f"{int(r['mail_date'][8:10])} {MOIS[int(r['mail_date'][5:7]) - 1]}", mid(r)) for r in rows])]}


def s_cal(today):
    ch = (load("history", "fr_market_calchain.json") or {}).get("FR") or {}
    y1 = str(today.year + 1)
    cy = (ch.get("years") or {}).get(y1)
    if not cy:
        return None
    p = [(d, v) for d, v in zip(cy["dates"], cy["values"]) if v is not None][-60:]
    if len(p) < 10:
        return None
    return {"title": f"Cal {y1[2:]} France, 3 derniers mois de cotation", "unit": "€/MWh", "src": "EEX", "page": "markets/forwards",
            "lines": [("Cal", [(f"{int(str(d)[8:10])} {MOIS[int(str(d)[5:7]) - 1]}", v) for d, v in p])]}


def s_neg(today):
    pts = [(f"{d.day}", day_neg(d)) for d in (today - timedelta(days=k) for k in range(29, -1, -1))]
    pts = [p for p in pts if p[1] is not None]
    if len(pts) < 10 or not any(v for _, v in pts):
        return None
    return {"title": "Heures à 0 € ou moins en France, 30 derniers jours", "unit": "h", "src": "ENTSO-E", "page": "markets/spot/negative", "bars": True, "lines": [("Heures", pts)]}


def s_ppa(today):
    bm = (load("history", "ppa_benchmark.json") or {}).get("days") or {}
    ks = sorted(bm)[-90:]
    if len(ks) < 10:
        return None
    lab = lambda d: f"{int(d[8:10])} {MOIS[int(d[5:7]) - 1]}"  # noqa: E731
    return {"title": "Benchmark PPA France, solaire et éolien, 3 derniers mois", "unit": "€/MWh", "src": "PowerKlock", "page": "tools/ppa",
            "lines": [("Solaire", [(lab(d), (bm[d].get("solar") or {}).get("ppa")) for d in ks]), ("Éolien", [(lab(d), (bm[d].get("wind") or {}).get("ppa")) for d in ks])]}


# the story's own words → its chart (the first that matches and has data)
RULES = [
    (r"\bppas?\b|power purchase agreement|contrat d.achat direct", s_ppa),
    (r"\bm0\b|compl[ée]ment de r[ée]mun[ée]ration|prix de capture|capture|cannibali|appel d.offres (cre|ppe)", s_m0),
    (r"prix n[ée]gatif|heures? n[ée]gative|negative price", s_neg),
    (r"garanties? d.origine|guarantees? of origin|\bgos?\b", s_go),
    (r"\bpeg\b|\bttf\b|prix du gaz|gas price|\bgnl\b|\blng\b", s_commo("peg", "Gaz PEG, day-ahead, 2 derniers mois", "€/MWh", "markets/fuels")),
    (r"\beua\b|quotas? carbone|co2|carbon price|ets\b", s_commo("eua", "CO₂ EUA décembre, 2 derniers mois", "€/t", "markets/fuels")),
    (r"nucl[ée]aire|\bedf\b.*r[ée]acteur|disponibilit[ée] du parc|\bepr2?\b", s_commo("fr_nuc_avail", "Nucléaire disponible en France, 2 derniers mois", "MW", "system/generation/nuclear")),
    (r"\bcal\b|forward|march[ée] [àa] terme|contrat annuel", s_cal),
    (r"prix (de l.)?[ée]lectricit[ée]|spot|day-ahead|prix de gros|wholesale", s_spot),
]


def pick(text, today):
    t = (text or "").lower()
    for rx, fn in RULES:
        if re.search(rx, t):
            s = fn(today)
            if s:
                return s
    return None


def _style(ax):
    for k in ("top", "right", "left"):
        ax.spines[k].set_visible(False)
    ax.spines["bottom"].set_color(GRID)
    ax.grid(axis="y", color=GRID, linewidth=0.8)
    ax.tick_params(colors=MUTED, labelsize=10, length=0)
    ax.set_axisbelow(True)


def draw(spec, path, w=6.4, h=3.0):
    """one chart, light background, its last value labelled; returns the path"""
    fig, ax = plt.subplots(figsize=(w, h), dpi=150)
    fig.patch.set_facecolor("white")
    colours = [LINE, "#1F5C99", "#9A5B12"]
    labels = None
    for k, (name, pts) in enumerate(spec["lines"]):
        pts = [(lab, v) for lab, v in pts if v is not None]
        labels = labels or [p[0] for p in pts]
        xs = list(range(len(pts)))
        ys = [v for _, v in pts]
        if spec.get("bars"):
            ax.bar(xs, ys, color=colours[k], width=0.7)
        else:
            ax.plot(xs, ys, color=colours[k], linewidth=2.2, marker="o", markersize=3.2, label=name)
            ax.annotate(f"{ys[-1]:,.1f}".replace(",", " ").replace(".", ","), (xs[-1], ys[-1]), xytext=(0, 7), textcoords="offset points",
                        ha="right", fontsize=10, fontweight="bold", color=INK)
    step = max(1, len(labels) // 6)
    ax.set_xticks(range(0, len(labels), step))
    ax.set_xticklabels([labels[i] for i in range(0, len(labels), step)])
    ax.set_ylabel(spec["unit"], color=MUTED, fontsize=10)
    _style(ax)
    if len(spec["lines"]) > 1:
        ax.legend(frameon=False, fontsize=10, loc="upper left")
    fig.tight_layout()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fig.savefig(path, facecolor="white")
    plt.close(fig)
    return path


def week_chart(today, path):
    """PowerBrunch: the spot of the week before (Monday to Sunday) with a numbered marker on each dated event"""
    mon = today - timedelta(days=today.weekday() + 7)
    days = [mon + timedelta(days=k) for k in range(7)]
    pts = [(d, day_avg(d)) for d in days]
    if sum(v is not None for _, v in pts) < 5:
        return None, []
    ev = [e for e in ((load("events.json") or {}).get("items") or []) if mon.isoformat() <= (e.get("date") or "") <= days[-1].isoformat()][:4]
    fig, ax = plt.subplots(figsize=(6.4, 3.1), dpi=150)
    fig.patch.set_facecolor("white")
    xs = [k for k, (_, v) in enumerate(pts) if v is not None]
    ys = [v for _, v in pts if v is not None]
    ax.plot(xs, ys, color="#1F5C99", linewidth=2.4, marker="o", markersize=4)
    for x, y in zip(xs, ys):
        ax.annotate(f"{y:.0f}", (x, y), xytext=(0, 7), textcoords="offset points", ha="center", fontsize=9.5, color=INK)
    jours = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."]
    ax.set_xticks(range(7))
    ax.set_xticklabels([f"{jours[k]} {d.day}" for k, d in enumerate(days)])
    ax.set_ylabel("€/MWh", color=MUTED, fontsize=10)
    top = max(ys) * 1.18
    ax.set_ylim(0, top)
    marks = []
    for n, e in enumerate(ev, 1):
        k = (date.fromisoformat(e["date"]) - mon).days
        ax.axvline(k, color=MARK, linestyle=(0, (3, 3)), linewidth=1)
        ax.annotate(str(n), (k, top), xytext=(0, -2), textcoords="offset points", ha="center", va="top", fontsize=9, fontweight="bold", color="white",
                    bbox=dict(boxstyle="circle,pad=0.25", fc=MARK, ec=MARK))
        marks.append({"n": n, "date": e["date"], "title": (e.get("title") or [""])[0], "title_en": (e.get("title") or ["", ""])[-1]})
    _style(ax)
    fig.tight_layout()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fig.savefig(path, facecolor="white")
    plt.close(fig)
    first, last = pts[0][1], [v for _, v in pts if v is not None][-1]
    return {"path": path, "first": first, "last": last, "pct": (last / first - 1) * 100 if first else None, "from": mon.isoformat(), "to": days[-1].isoformat()}, marks


# ── PowerBrunch's chart catalogue (the owner, 27 Nov. 2026): the chart shows what the analysis talks about (« tu parles
# de l'éolien ? ajoute-le au graph »), and the charts change from week to week to show the breadth of the site. The
# morning task (config/market_context_task.md) picks 2 or 3 ids for the week from data/brunch_charts.json; every chart
# links to its page. Spot with a driver: bars = the French spot by day, line = the driver on the right-hand axis.
def _gen_gw(d, field, zone="FR"):
    """a day's average of a generation or load series (quarter-hour MW in data/history/daily) in GW, or None"""
    z = (((load("history", "daily", d.isoformat() + ".json") or {}).get("zones") or {}).get(zone) or {})
    v = [x for x in (z.get(field) or []) if x is not None]
    return round(sum(v) / len(v) / 1000, 1) if len(v) >= 80 else None


def _zone_avg(d, zone):
    return (((load("history", "daily", d.isoformat() + ".json") or {}).get("zones") or {}).get(zone) or {}).get("avg")


def _two_weeks(today):
    return [today - timedelta(days=k) for k in range(14, 0, -1)]   # the 14 days before the edition


def c_spot_driver(field, name):
    def f(today):
        days = _two_weeks(today)
        spot = [(_lab(d.isoformat()), day_avg(d)) for d in days]
        drv = [(_lab(d.isoformat()), _gen_gw(d, field)) for d in days]
        if sum(v is not None for _, v in spot) < 10 or sum(v is not None for _, v in drv) < 10:
            return None
        return {"title": f"Spot France et {name.lower()}, 14 derniers jours", "unit": "€/MWh", "src": "ENTSO-E, RTE", "page": "markets/spot",
                "bars": ("Spot base", spot), "right": (f"{name} (GW)", drv, "GW"), "lines": []}
    return f


def c_spot_zones(today):
    days = _two_weeks(today)
    zs = [("France", "FR"), ("Allemagne", "DE_LU"), ("Espagne", "ES"), ("Italie Nord", "IT_NORD")]
    lines = [(n, [(_lab(d.isoformat()), _zone_avg(d, z)) for d in days]) for n, z in zs]
    if sum(v is not None for _, v in lines[0][1]) < 10:
        return None
    return {"title": "Spot base en Europe, 14 derniers jours", "unit": "€/MWh", "src": "ENTSO-E", "page": "markets/spot/europe", "lines": lines}


def _cs(key):
    cs = (load("history", "commodities_series.json") or {}).get("series") or {}
    return [(str(d)[:10], v) for d, v in ((cs.get(key) or {}).get("points") or []) if v is not None]


def _lab(d):
    return f"{int(d[8:10])} {MOIS[int(d[5:7]) - 1]}"


def c_cal_gas(today):
    ch = (load("history", "fr_market_calchain.json") or {}).get("FR") or {}
    y1 = str(today.year + 1)
    cy = (ch.get("years") or {}).get(y1)
    if not cy:
        return None
    cal = [(str(d)[:10], v) for d, v in zip(cy["dates"], cy["values"]) if v is not None][-66:]
    ttf = dict(_cs("ttf"))
    if len(cal) < 20:
        return None
    return {"title": f"Cal {y1[2:]} France et gaz TTF, 3 derniers mois", "unit": "€/MWh", "src": "EEX, ICE", "page": "markets/forwards",
            "lines": [(f"Cal {y1[2:]} France", [(_lab(d), v) for d, v in cal]), ("TTF", [(_lab(d), ttf.get(d)) for d, _ in cal])]}


def c_series(key, title, unit, page, n=66, name=None):
    def f(today):
        p = _cs(key)[-n:]
        if len(p) < 15:
            return None
        return {"title": title, "unit": unit, "src": "PowerKlock", "page": page, "lines": [(name or title.split(",")[0], [(_lab(d), v) for d, v in p])]}
    return f


def c_nuc_avail(today):
    a, fc = _cs("fr_nuc_avail")[-60:], dict(_cs("fr_nuc_avail_fc"))
    if len(a) < 15:
        return None
    return {"title": "Nucléaire disponible et prévision de l'exploitant, 2 derniers mois", "unit": "GW", "src": "ENTSO-E", "page": "system/generation/nuclear",
            "lines": [("Disponible", [(_lab(d), v / 1000) for d, v in a]), ("Prévision", [(_lab(d), (fc.get(d) or 0) / 1000 or None) for d, _ in a])]}


def c_capture(today):
    est = (load("cre_m0.json") or {}).get("estimate") or {}
    ks = [k for k in sorted(est) if (est[k] or {}).get("base")][-12:]
    if len(ks) < 6:
        return None
    rate = lambda k, t: round(est[k][t] / est[k]["base"] * 100, 1) if est[k].get(t) is not None and est[k]["base"] > 5 else None  # noqa: E731
    return {"title": "Taux de capture en France, 12 derniers mois", "unit": "% du prix de base", "src": "PowerKlock (méthode CRE)", "page": "renewables/m0",
            "lines": [("Solaire", [(MOIS[int(k[5:]) - 1], rate(k, "solarCap")) for k in ks]), ("Éolien", [(MOIS[int(k[5:]) - 1], rate(k, "windCap")) for k in ks])]}


# id → (what the chart shows, for the morning task's choice), the function
CATALOGUE = {
    "spot_wind": ("Spot France par jour et production éolienne : quand le vent fait le prix", c_spot_driver("wind", "Éolien")),
    "spot_nuclear": ("Spot France par jour et production nucléaire : disponibilité du parc, arrêts, redémarrages", c_spot_driver("nuclear", "Nucléaire")),
    "spot_load": ("Spot France par jour et consommation : froid, chaleur, demande", c_spot_driver("load", "Consommation")),
    "spot_solar": ("Spot France par jour et production solaire : printemps, été, heures négatives", c_spot_driver("solar", "Solaire")),
    "spot_zones": ("Spot base France, Allemagne, Espagne, Italie Nord : écarts entre pays, couplage, interconnexions", c_spot_zones),
    "cal_gas": ("Cal de l'année suivante en France et TTF sur 3 mois : le terme suit-il le gaz ?", c_cal_gas),
    "gas_storage": ("Remplissage des stockages de gaz européens : sécurité de l'hiver", c_series("agsi", "Stockages de gaz européens, 3 derniers mois", "% de remplissage", "markets/fuels", name="Stockages UE")),
    "ttf": ("Gaz TTF day-ahead sur 3 mois", c_series("ttf", "Gaz TTF day-ahead, 3 derniers mois", "€/MWh", "markets/fuels", name="TTF")),
    "eua": ("Quota de CO₂ EUA sur 3 mois : politique climatique, ventes des fonds", c_series("eua", "CO₂ EUA décembre, 3 derniers mois", "€/t", "markets/fuels", name="EUA")),
    "brent": ("Pétrole Brent sur 3 mois : géopolitique, offre mondiale", c_series("brent", "Brent, 3 derniers mois", "$/b", "markets/fuels", name="Brent")),
    "nuc_avail": ("Nucléaire disponible face à la prévision d'EDF : écarts, arrêts imprévus", c_nuc_avail),
    "neg_hours": ("Heures à 0 € ou moins par jour sur 30 jours : solaire, éolien, arrêt aux prix négatifs", s_neg),
    "go": ("Prix des garanties d'origine de l'année suivante sur 6 mois", s_go),
    "ppa": ("Benchmark PPA France solaire et éolien sur 3 mois", s_ppa),
    "m0": ("M0 solaire et éolien publiés par la CRE sur 12 mois : compléments de rémunération", s_m0),
    "capture": ("Taux de capture solaire et éolien sur 12 mois : cannibalisation", c_capture),
}


def catalogue_file(path=None):
    """data/brunch_charts.json: the ids and what each shows, for the morning task"""
    out = {"about": "PowerBrunch's charts (scripts/news_charts.py › CATALOGUE). Pick 2 or 3 ids that show what the week's analysis talks about; "
                    "not the same as last week's unless it is the week's subject.",
           "charts": [{"id": k, "shows": v[0]} for k, v in CATALOGUE.items()]}
    with open(path or os.path.join(D, "brunch_charts.json"), "w") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)


# PowerBrunch's charts (the owner, 7 Dec. 2026: « les graphs on peut mieux faire », « du JPG des fois pour un meilleur
# rendu »): drawn at twice the size they are shown in the mail (636 px wide), in the mail's sans-serif face (Inter where
# it is installed, DejaVu Sans otherwise), a light grid, no heavy black line, the site's colours, French dates, the unit
# above the axis, the last value labelled, no title (the mail writes it); saved as a high-quality JPG (4:4:4, no colour
# fringe around the text), which every mail client shows the same way
BRUNCH_COLOURS = ["#1F5C99", "#E08A2E", "#0B7A62", "#8C6BB1"]
BRUNCH_BARS = "#B9DCD2"
BRUNCH_DRIVER = "#1F5C99"


def _font():
    from matplotlib import font_manager
    return "Inter" if any(f.name == "Inter" for f in font_manager.fontManager.ttflist) else "DejaVu Sans"


def _fr(v, d=0):
    return f"{v:,.{d}f}".replace(",", " ").replace(".", ",")


def draw2(spec, path, w=6.36, h=3.0, dpi=200):
    """a catalogue chart: optional bars (the spot), lines on the left axis, an optional driver on a right-hand axis"""
    from matplotlib.ticker import FuncFormatter, MaxNLocator
    with plt.rc_context({"font.family": _font(), "font.size": 10, "axes.unicode_minus": False}):
        fig, ax = plt.subplots(figsize=(w, h), dpi=dpi)
        fig.patch.set_facecolor("white")
        labels = None
        handles = []
        if spec.get("bars") is True:          # the older specs: their one series drawn as bars
            spec = dict(spec, bars=spec["lines"][0], lines=spec["lines"][1:])
        if spec.get("bars"):
            name, pts = spec["bars"]
            labels = [p[0] for p in pts]
            xs = [k for k, (_, v) in enumerate(pts) if v is not None]
            ys = [v for _, v in pts if v is not None]
            handles.append(ax.bar(xs, ys, color=BRUNCH_BARS, width=0.68, label=name, zorder=2))
            if ys:   # the last day's value written on its bar
                ax.annotate(_fr(ys[-1]), (xs[-1], ys[-1]), xytext=(0, 3), textcoords="offset points", ha="center", va="bottom",
                            fontsize=9, fontweight="bold", color="#2E6B5C")
        ends = []
        for k, (name, pts) in enumerate(spec.get("lines") or []):
            labels = labels or [p[0] for p in pts]
            xs = [i for i, (_, v) in enumerate(pts) if v is not None]
            ys = [v for _, v in pts if v is not None]
            if not ys:
                continue
            col = BRUNCH_COLOURS[k % len(BRUNCH_COLOURS)]
            handles += ax.plot(xs, ys, color=col, linewidth=1.9, label=name, zorder=3, solid_joinstyle="round")
            ax.plot([xs[-1]], [ys[-1]], "o", color=col, markersize=4, zorder=4)
            ends.append([xs[-1], ys[-1], col])
        span = max(len(labels or []) - 1, 1)
        ax.set_xlim(-0.6 if spec.get("bars") else -span * 0.01, span + (span * 0.1 if ends else 0.6))   # room for the last values
        # the last values, labelled at the line's end; two labels too close are pushed apart (in points)
        ends.sort(key=lambda e: e[1])
        lo, hi = ax.get_ylim()
        off = [0] * len(ends)
        for i in range(1, len(ends)):
            if (ends[i][1] - ends[i - 1][1]) / ((hi - lo) or 1) < 0.08:
                off[i] = off[i - 1] + 12
        dec = 1 if max((abs(e[1]) for e in ends), default=0) < 100 else 0
        for (x, y, col), o in zip(ends, off):
            ax.annotate(_fr(y, dec), (x, y), xytext=(6, o), textcoords="offset points", va="center", fontsize=9.5, fontweight="bold", color=col)
        # a light frame: a horizontal grid, the bottom axis only
        for k in ("top", "right", "left"):
            ax.spines[k].set_visible(False)
        ax.spines["bottom"].set_color("#D0D0D0")
        ax.grid(axis="y", color="#ECECEC", linewidth=0.8, zorder=0)
        ax.set_axisbelow(True)
        ax.tick_params(colors=MUTED, labelsize=9, length=0, pad=5)
        ax.yaxis.set_major_locator(MaxNLocator(5, steps=[1, 2, 5, 10]))
        if spec.get("bars"):
            ax.set_ylim(bottom=min(0, ax.get_ylim()[0]), top=ax.get_ylim()[1] * 1.06)
        lo, hi = ax.get_ylim()
        ydec = 1 if (hi - lo) < 8 else 0
        ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _: _fr(v, ydec)))
        # the unit above the axis, read horizontally
        ax.annotate(spec["unit"], (0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points", ha="left", va="bottom", fontsize=9, color=MUTED)
        if spec.get("right"):
            name, pts, unit = spec["right"]
            ax2 = ax.twinx()
            xs = [i for i, (_, v) in enumerate(pts) if v is not None]
            ys = [v for _, v in pts if v is not None]
            handles += ax2.plot(xs, ys, color=BRUNCH_DRIVER, linewidth=2, marker="o", markersize=3.2, label=name, zorder=3)
            if ys:
                ax2.annotate(_fr(ys[-1], 1), (xs[-1], ys[-1]), xytext=(0, 7), textcoords="offset points", ha="center", va="bottom", fontsize=9.5, fontweight="bold", color=BRUNCH_DRIVER)
                ax2.set_ylim(0, max(ys) * 1.15)
            ax2.tick_params(colors=BRUNCH_DRIVER, labelsize=9, length=0, pad=5)
            ax2.yaxis.set_major_locator(MaxNLocator(5, steps=[1, 2, 5, 10]))
            ax2.yaxis.set_major_formatter(FuncFormatter(lambda v, _: _fr(v)))
            for sp in ax2.spines.values():
                sp.set_visible(False)
            ax2.annotate(unit, (1, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points", ha="right", va="bottom", fontsize=9, color=BRUNCH_DRIVER)
        step = max(1, -(-len(labels) // 7))
        ax.set_xticks(range(0, len(labels), step))
        ax.set_xticklabels([labels[i] for i in range(0, len(labels), step)])
        if len(handles) > 1:     # above the plot, between the two units, never over the data
            ax.legend(handles=handles, frameon=False, fontsize=9.5, loc="lower center", bbox_to_anchor=(0.5, 1.02), ncol=len(handles),
                      borderaxespad=0.2, handlelength=1.4, columnspacing=1.6, labelcolor="#383838")
        fig.tight_layout(pad=0.6)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        jpg = path.lower().endswith((".jpg", ".jpeg"))
        fig.savefig(path, facecolor="white", **({"pil_kwargs": {"quality": 90, "subsampling": 0, "optimize": True}} if jpg else {}))
        plt.close(fig)
    return path


# ── Le dossier du mois (the owner, 7 Dec. 2026): charts of one delivery day by quarter-hour, in PowerBrunch's style.
# Prices are drawn flat over their quarter-hour (CLAUDE.md › « Prices in steps »), physical quantities with straight
# lines; the quarter-hours when France had its neighbour's price (gap under 1 €/MWh) are shaded on both charts
def _day(d):
    return ((load("history", "daily", d + ".json") or {}).get("zones") or {})


def _coupled_runs(d, a="FR", b="DE_LU"):
    """the runs of quarter-hours when two zones had the same price: [(start slot, end slot exclusive)]"""
    z = _day(d)
    x, y = (z.get(a) or {}).get("hourly") or [], (z.get(b) or {}).get("hourly") or []
    same = [p is not None and q is not None and abs(p - q) < 1 for p, q in zip(x, y)] if len(x) == len(y) else []
    runs, k = [], 0
    while k < len(same):
        if same[k]:
            j = k
            while j < len(same) and same[j]:
                j += 1
            runs.append((k, j))
            k = j
        else:
            k += 1
    return runs, len(x)


def _day_frame(ax, unit, n, runs, ydec=0):
    from matplotlib.ticker import FuncFormatter, MaxNLocator
    step = 24 / n if n else 0.25
    for a, b in runs:   # France at its neighbour's price
        ax.axvspan(a * step, b * step, color="#FBE3E1", lw=0, zorder=0)
    for k in ("top", "right", "left"):
        ax.spines[k].set_visible(False)
    ax.spines["bottom"].set_color("#D0D0D0")
    ax.grid(axis="y", color="#ECECEC", linewidth=0.8, zorder=0)
    ax.set_axisbelow(True)
    ax.tick_params(colors=MUTED, labelsize=9, length=0, pad=5)
    ax.yaxis.set_major_locator(MaxNLocator(5, steps=[1, 2, 5, 10]))
    ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _: _fr(v, ydec)))
    ax.set_xlim(0, 24 + 2.2)
    ax.set_xticks(range(0, 25, 3))
    ax.set_xticklabels([f"{h} h" for h in range(0, 25, 3)])
    ax.annotate(unit, (0, 1), xycoords="axes fraction", xytext=(0, 8), textcoords="offset points", ha="left", va="bottom", fontsize=9, color=MUTED)


def _end_labels(ax, ends, dec=0):
    """each series' last value at its end, labels too close pushed apart"""
    ends.sort(key=lambda e: e[1])
    lo, hi = ax.get_ylim()
    off = [0] * len(ends)
    for i in range(1, len(ends)):
        if (ends[i][1] - ends[i - 1][1]) / ((hi - lo) or 1) < 0.08:
            off[i] = off[i - 1] + 11
    for (x, y, col), o in zip(ends, off):
        ax.annotate(_fr(y, dec), (x, y), xytext=(6, o), textcoords="offset points", va="center", fontsize=9, fontweight="bold", color=col)


def _save(fig, ax, handles, path):
    if len(handles) > 1:     # above the plot beside the unit; under the hours when there are many series
        below = len(handles) > 3
        ax.legend(handles=handles, frameon=False, fontsize=9, loc="upper center" if below else "lower right", bbox_to_anchor=(0.5, -0.11) if below else (1, 1.02),
                  ncol=min(len(handles), 6), borderaxespad=0.2, handlelength=1.4, columnspacing=1.2, labelcolor="#383838")
    fig.tight_layout(pad=0.6)
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    jpg = path.lower().endswith((".jpg", ".jpeg"))
    fig.savefig(path, facecolor="white", **({"pil_kwargs": {"quality": 90, "subsampling": 0, "optimize": True}} if jpg else {}))
    plt.close(fig)
    return path


ZONE_FR = {"FR": "France", "DE_LU": "Allemagne", "BE": "Belgique", "ES": "Espagne", "IT_NORD": "Italie Nord", "CH": "Suisse", "NL": "Pays-Bas"}


def day_prices(d, path, zones=("FR", "DE_LU"), w=6.36, h=3.0, dpi=200):
    """the day-ahead price by quarter-hour of one delivery day in two or more zones, flat over each quarter-hour; the
    quarter-hours when France had the first neighbour's price shaded. Returns the spec (title, source) or None"""
    z = _day(d)
    series = [(k, (z.get(k) or {}).get("hourly") or []) for k in zones]
    if not series[0][1]:
        return None
    runs, n = _coupled_runs(d, zones[0], zones[1]) if len(zones) > 1 else ([], len(series[0][1]))
    with plt.rc_context({"font.family": _font(), "font.size": 10, "axes.unicode_minus": False}):
        fig, ax = plt.subplots(figsize=(w, h), dpi=dpi)
        fig.patch.set_facecolor("white")
        handles, ends = [], []
        cols = ["#1F5C99", "#E08A2E", "#0B7A62", "#8C6BB1"]
        for k, (zone, s) in enumerate(series):
            if len(s) != n:
                continue
            step = 24 / len(s)
            xs = [i * step for i in range(len(s))] + [24]
            ys = list(s) + [s[-1]]
            handles += ax.step(xs, ys, where="post", color=cols[k], linewidth=1.7 if k else 2.0, label=ZONE_FR.get(zone, zone), zorder=3 - k * 0.1)
            ends.append([24, s[-1], cols[k]])
        if runs:
            from matplotlib.patches import Patch
            handles.append(Patch(color="#FBE3E1", label=f"Même prix en {ZONE_FR.get(zones[0])} et en {ZONE_FR.get(zones[1])}"))
        _day_frame(ax, "€/MWh", n, runs)
        ax.set_ylim(bottom=min(0, ax.get_ylim()[0]))
        _end_labels(ax, ends)
        _save(fig, ax, handles, path)
    dd = date.fromisoformat(d)
    return {"title": f"Prix day-ahead par quart d'heure, {dd.day} {MOIS[dd.month - 1]} {dd.year}, " + " et ".join(ZONE_FR.get(k, k) for k in zones),
            "src": "ENTSO-E", "page": "markets/spot", "img": path}


def day_balance(d, path, w=6.36, h=3.5, dpi=200, shade=("FR", "DE_LU")):
    """the French balance by quarter-hour of one day (RTE éCO2mix, GW): load, nuclear, hydro, gas, wind and exports"""
    m = ((load("history", "rte", d[:7] + ".json") or {}).get("days") or {}).get(d) or {}
    if not m.get("load"):
        return None
    runs, n = _coupled_runs(d, *shade) if shade else ([], 96)
    rows = [("Consommation", "load", 1, "#121212"), ("Nucléaire", "nuclear", 1, "#E08A2E"), ("Hydraulique", "hydro", 1, "#1F5C99"),
            ("Gaz", "gas", 1, "#B8322D"), ("Exportations", "exchanges", -1, "#8C6BB1"), ("Éolien", "wind", 1, "#0B7A62")]
    with plt.rc_context({"font.family": _font(), "font.size": 10, "axes.unicode_minus": False}):
        fig, ax = plt.subplots(figsize=(w, h), dpi=dpi)
        fig.patch.set_facecolor("white")
        handles, ends = [], []
        for name, key, sign, col in rows:
            s = m.get(key) or []
            pts = [(i * 24 / len(s), sign * v / 1000) for i, v in enumerate(s) if v is not None]
            if not pts:
                continue
            handles += ax.plot([p[0] for p in pts], [p[1] for p in pts], color=col, linewidth=1.5 if key != "load" else 1.9, label=name, zorder=3)
            ends.append([pts[-1][0], pts[-1][1], col])
        _day_frame(ax, "GW", n if runs else 96, runs)
        ax.set_ylim(bottom=0)
        _end_labels(ax, ends, 0)
        _save(fig, ax, handles, path)
    dd = date.fromisoformat(d)
    return {"title": f"Bilan électrique de la France par quart d'heure, {dd.day} {MOIS[dd.month - 1]} {dd.year}", "src": "RTE éCO2mix", "page": "system/generation", "img": path}


def dossier_chart(spec, path, today=None):
    """one chart of the month's dossier: « day_prices:YYYY-MM-DD[:FR,DE_LU] », « day_balance:YYYY-MM-DD » or a catalogue
    id (drawn for the day of publication); returns {img, title, src, page} or None"""
    kind, _, rest = str(spec).partition(":")
    if kind == "day_prices":
        d, _, zs = rest.partition(":")
        return day_prices(d, path, tuple(zs.split(",")) if zs else ("FR", "DE_LU"))
    if kind == "day_balance":
        return day_balance(rest, path)
    if spec in CATALOGUE and today:
        s = CATALOGUE[spec][1](today)
        if s:
            draw2(s, path)
            return {"title": s["title"], "src": s["src"], "page": s["page"], "img": path}
    return None


def dossier_assets(ds, pub, out_dir=None):
    """a dossier file (data/dossiers/<date>.json) ready to show: its charts drawn (each spec of « charts » by
    dossier_chart, a path to an image kept as it is) and its links found in data/news.json (title and outlet; a link the
    feed does not have, or an item marked noai, is left out). out_dir: data/newsletter_img for the edition (paths
    relative to data/), any folder for a preview (absolute paths)"""
    out_dir = out_dir or IMG
    charts = []
    for k, c in enumerate((ds.get("charts") or [])[:4], 1):
        if str(c).endswith((".png", ".jpg")):
            x = {"img": c, "title": "", "src": "PowerKlock", "page": "today"}
        else:
            x = dossier_chart(c, os.path.join(out_dir, f"{pub}_dossier_{k}.jpg"), date.fromisoformat(pub))
        if x:
            if os.path.abspath(x["img"]).startswith(os.path.abspath(D) + os.sep):
                x["img"] = os.path.relpath(x["img"], D)
            charts.append(x)
    feed = {i.get("link"): i for i in (load("news.json") or {}).get("items") or [] if not i.get("noai")}
    links = [{"link": u, "title": feed[u].get("title") or "", "source": feed[u].get("source") or ""} for u in (ds.get("links") or [])[:4] if u in feed]
    return dict(ds, charts=charts, links=links)
