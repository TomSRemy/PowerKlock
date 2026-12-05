#!/usr/bin/env python3
"""
Fetch gas, carbon, coal and oil market data (plus FR nuclear availability)
from PowerKlock's public "daily" cockpit — the same source and public link
as fetch_fr_market.py, whose API helpers are reused here.

Writes data/commodities.json:
  {
    "updated": ISO-8601 UTC,
    "source":  "...",
    "series": { key: {"name", "unit", "points": [["YYYY-MM-DD", value], ...]} },
    "curves": { "eua": [row...], "ttf": [row...] },    # row = tenor, contract, value, date, varD1Pct, varW1Pct
    "calYears": { "ttf": { "2027": {"marketName", "dates", "values"}, … } }   # fixed delivery years
  }

Series are daily closes as published by the cockpit, trimmed to HISTORY_START.
No credentials needed.
"""
import json
import re
from datetime import datetime, timezone
from pathlib import Path

from fetch_fr_market import (
    get_token, auth_headers, fetch_chart_series, resolve_forward_markets,
    fetch_forward_snapshot, ms_to_date,
)

OUT = Path("data/commodities.json")                       # light: last RECENT_DAYS, loaded on every page
OUT_HIST = Path("data/history/commodities_series.json")   # full history, loaded on demand
RECENT_DAYS = 400
HISTORY_START = "2019-01-01"
HISTORY_DAYS = 8 * 366


def _m(market_id, name, commodity, resource, period, currency, unit, code="", absolut="Absolute"):
    return {
        "marketId": market_id, "marketCode": code, "marketName": name,
        "marketNameCode": f"{name} {code}", "commodity": commodity, "countryName": None,
        "resourcesCode": resource, "periodName": period, "typeName": None, "absolut": absolut,
        "currencyCode": currency, "unitNameCode": unit, "isLive": False, "rowId": None,
    }


# Plain daily series. Contract-type markets (EUA, coal, Brent, JKM) are
# rolled server-side to the current front contract, so their history is a
# continuous front series.
SERIES = {
    "ttf":   (_m(99, "TTF spot", "Natural gas", "TTF", "Spot", "EUR", "MWh"), "TTF day-ahead", "€/MWh"),
    "peg":   (_m(48830, "PEG spot", "Natural gas", "FR-PEG", "Spot", "EUR", "MWh"), "PEG day-ahead", "€/MWh"),
    "the":   (_m(204241, "GE THE spot", "Natural gas", "THE", "Spot", "EUR", "MWh"), "THE day-ahead", "€/MWh"),
    "nbp":   (_m(485, "NBP spot", "Natural gas", "NBP", "Spot", "GBpence", "therm"), "NBP day-ahead", "p/therm"),
    "jkm":   (_m(53411, "LNG Asia JKM M+1", "Natural gas", "LNG", "Month", "USD", "MMBtu", "M+1", "Relative"), "JKM front-month", "$/MMBtu"),
    # The server rolls on marketCode: this cockpit's "M+5" EUA template always
    # resolves to the front December contract.
    "eua":   (_m(13324, "CO2 EUA Dec 2025", "Green", "CO2 EUA", "Month", "EUR", "tonne", "M+5"), "EUA front-December", "€/t"),
    "coal":  (_m(38766, "Coal ARA CIF Cal2025", "Coal", "Coal ARA CIF", "Year", "USD", "tonne", "Y+1"), "API2 coal Cal+1", "$/t"),
    "brent": (_m(9422, "Brent M+1", "Oil", "Brent", "Month", "USD", "bbl", "M+1", "Relative"), "Brent front-month", "$/bbl"),
    "eurusd": (_m(629, "Rate EUR/USD", "Rates", "Rate", "Spot", "EUR", "USD"), "EUR/USD", "USD per EUR"),
    "gbpusd": (_m(630, "Rate GBP/USD", "Rates", "Rate", "Spot", "GBP", "USD"), "GBP/USD", "USD per GBP"),
    "agsi":  (_m(81916, "GIE AGSI Gas Storage Total Daily", "Natural gas", "Gas Storage", "Spot", None, "%"), "EU gas storage (AGSI)", "% full"),
}

NUCLEAR = {
    "fr_nuc_avail": ({"marketId": 256447, "marketCode": "", "marketName": "FR Nuclear Capacity Actual",
                      "marketNameCode": "FR Nuclear Capacity Actual ", "commodity": "Power", "countryName": "France",
                      "resourcesCode": None, "periodName": None, "typeName": None, "absolut": None,
                      "currencyCode": None, "unitNameCode": "MW", "isLive": False, "rowId": None},
                     "FR nuclear available capacity", "MW"),
    "fr_nuc_avail_fc": ({"marketId": 256448, "marketCode": "", "marketName": "FR Nuclear Capacity Forecast",
                         "marketNameCode": "FR Nuclear Capacity Forecast ", "commodity": "Power", "countryName": "France",
                         "resourcesCode": None, "periodName": None, "typeName": None, "absolut": None,
                         "currencyCode": None, "unitNameCode": "MW", "isLive": False, "rowId": None},
                        "FR nuclear available capacity (forecast)", "MW"),
}


def _fwd(market_id, tenor, name, period, commodity, resource, currency, unit):
    return (tenor, period.lower(), _m(market_id, name, commodity, resource, period, currency, unit, tenor))


# Forward curve templates — base contracts the server rolls to the live ones.
CURVES = {
    "eua": [
        _fwd(13324, "M+5", "CO2 EUA Dec 2025", "Month", "Green", "CO2 EUA", "EUR", "tonne"),
        _fwd(13325, "M+17", "CO2 EUA Dec 2026", "Month", "Green", "CO2 EUA", "EUR", "tonne"),
        _fwd(13326, "M+29", "CO2 EUA Dec 2027", "Month", "Green", "CO2 EUA", "EUR", "tonne"),
    ],
    "ttf": [
        _fwd(24954, "M+1", "TTF Sep24", "Month", "Natural gas", "TTF", "EUR", "MWh"),
        _fwd(24955, "M+2", "TTF Oct24", "Month", "Natural gas", "TTF", "EUR", "MWh"),
        _fwd(24956, "M+3", "TTF Nov24", "Month", "Natural gas", "TTF", "EUR", "MWh"),
        _fwd(24985, "Q+1", "TTF Q4 24", "Quarter", "Natural gas", "TTF", "EUR", "MWh"),
        _fwd(24986, "Q+2", "TTF Q1 25", "Quarter", "Natural gas", "TTF", "EUR", "MWh"),
        _fwd(24987, "Q+3", "TTF Q2 25", "Quarter", "Natural gas", "TTF", "EUR", "MWh"),
        _fwd(43085, "S+1", "TTF Win2024", "Season", "Natural gas", "TTF", "EUR", "MWh"),
        _fwd(43081, "S+2", "TTF Sum2025", "Season", "Natural gas", "TTF", "EUR", "MWh"),
        _fwd(24909, "Y+1", "TTF Cal2025", "Year", "Natural gas", "TTF", "EUR", "MWh"),
        _fwd(57784, "Y+2", "TTF Cal2026", "Year", "Natural gas", "TTF", "EUR", "MWh"),
        _fwd(57785, "Y+3", "TTF Cal2027", "Year", "Natural gas", "TTF", "EUR", "MWh"),
    ],
}


def _points(item):
    out = {}
    for p in item.get("value") or []:
        if p.get("value") is None or p.get("milisec") is None:
            continue
        d = ms_to_date(p["milisec"])
        if d >= HISTORY_START:
            out[d] = round(float(p["value"]), 4)   # one close per day (last wins)
    return [[d, out[d]] for d in sorted(out)]


def fetch_series(h, table):
    markets = [m for m, _, _ in table.values()]
    items = fetch_chart_series(h, markets, HISTORY_DAYS)
    by_id = {it["marketID"]: it for it in items}
    out = {}
    for key, (m, name, unit) in table.items():
        it = by_id.get(m["marketId"])
        # Rolled contracts come back under the live contract's id; fall back
        # to matching on the order of the request.
        if it is None:
            idx = markets.index(m)
            it = items[idx] if idx < len(items) else None
        pts = _points(it) if it else []
        out[key] = {"name": name, "unit": unit, "contract": it.get("marketName") if it else None, "points": pts}
        last = pts[-1] if pts else None
        print(f"  {key:14s} {len(pts):5d} pts  last={last}  ({out[key]['contract']})")
    return out


def _contract_label(name):
    """'CO2 EUA Dec 2026' -> 'Dec-26', 'TTF Nov26' -> 'Nov-26', 'TTF Q1 27' -> 'Q1-27',
    'TTF Sum2027' -> 'Sum-27', 'TTF Cal2028' -> 'Cal-28'."""
    import re
    m = re.search(r"(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s?(\d{2,4})$", name)
    if m:
        return f"{m.group(1)}-{m.group(2)[-2:]}"
    m = re.search(r"(Q[1-4])\s(\d{2})$", name)
    if m:
        return f"{m.group(1)}-{m.group(2)}"
    m = re.search(r"(Sum|Win|Cal)(\d{4})$", name)
    if m:
        return f"{m.group(1)}-{m.group(2)[-2:]}"
    return name


def fetch_curve(h, template, use_contract_label=False):
    resolved = resolve_forward_markets(h, template)
    rows = [r for r in fetch_forward_snapshot(h, template, resolved) if r.get("value") is not None]
    for r in rows:
        r["label"] = _contract_label(r["contract"])
        if use_contract_label:
            r["tenor"] = r["label"]
    for r in rows:
        print(f"  {r['tenor']:5s} {r['contract']:22s} {r['value']} ({r['date']})")
    return rows


OUT_TTF_CONTRACTS = Path("data/history/ttf_contracts.json")


def write_ttf_contracts(h):
    """M+1…M+12, Q+1…Q+8, S+1…S+6, Y+1…Y+6 of TTF: each code resolved to the contract it designates today,
    with that contract's whole life; a contract no longer quoted stays in the file (same format as fr_market_contracts.json)"""
    from fetch_fr_market import resolve_forward_markets, fetch_chart_series, contract_label, ms_to_date, BACKFILL_DAYS
    from datetime import date
    out = json.loads(OUT_TTF_CONTRACTS.read_text()) if OUT_TTF_CONTRACTS.exists() else {}
    resolved = dict(resolve_forward_markets(h, CURVES["ttf"]))
    got = []
    for base_code, (pref, top) in {"M+1": ("M", 12), "Q+1": ("Q", 8), "S+1": ("S", 6), "Y+1": ("Y", 6)}.items():
        if base_code not in resolved:
            continue
        for k in range(1, top + 1):
            code = f"{pref}+{k}"
            m = dict(resolved[base_code])
            m.update({"marketCode": code, "marketNameCode": m["marketName"] + " " + code})
            try:
                series = fetch_chart_series(h, [m], BACKFILL_DAYS)
            except Exception as e:   # one contract of the chain: the others go on
                print(f"  {code}: history not read ({e})")
                series = []
            if not series:
                break
            item = series[0]
            lab = contract_label(re.sub(r"^TTF\s+", "", item.get("marketName") or "", flags=re.I))
            if not lab:
                continue
            label, kind, a, b = lab
            c = out.setdefault("TTF", {}).setdefault(label, {"marketName": item["marketName"], "kind": kind, "deliveryStart": a, "deliveryEnd": b, "currency": "EUR", "points": {}})
            for p in item.get("value") or []:
                d = ms_to_date(p["milisec"])
                if p.get("value") is not None and d < date.today().isoformat():   # today's intraday value is not a settlement
                    c["points"][d] = round(float(p["value"]), 3)
            c["points"] = dict(sorted(c["points"].items()))
            c["lastCode"], c["lastSeen"] = code, date.today().isoformat()
            got.append(label)
    if not got:
        raise RuntimeError("no TTF contract returned")
    OUT_TTF_CONTRACTS.write_text(json.dumps(out, separators=(",", ":")))
    print(f"  TTF: {len(got)} contracts quoted today ({', '.join(got)})")


from zoneinfo import ZoneInfo
PARIS_TZ = ZoneInfo("Europe/Paris")
NUC_FLEET_DAYS = 7


def remit_unavailable():
    """day → mean nuclear MW unavailable over the Paris day from the ENTSO-E REMIT messages (per unit and hour the
    largest unavailability among its messages); the same calculation as scripts/build_drivers.py, without numpy, which
    this job does not install"""
    from datetime import date, timedelta
    try:
        j = json.loads((Path(__file__).resolve().parent.parent / "data" / "history" / "fr_outages.json").read_text())
    except (OSError, ValueError):
        return None
    pa = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00"))  # noqa: E731
    ev = []
    for e in j.get("events") or []:
        try:
            if e.get("fuel") == "nuclear" and e.get("start") and e.get("end") and e.get("unavail") is not None:
                ev.append((e.get("unit"), pa(e["start"]), pa(e["end"]), float(e["unavail"]), float(e["nominal"]) if e.get("nominal") else None))
        except (TypeError, ValueError):
            continue
    if not ev:
        return None
    first = min(e[1] for e in ev)

    def U(day):
        d = date.fromisoformat(day)
        s = datetime(d.year, d.month, d.day, tzinfo=PARIS_TZ).astimezone(timezone.utc)
        e = (datetime(d.year, d.month, d.day, tzinfo=PARIS_TZ) + timedelta(days=1)).astimezone(timezone.utc)
        if s < first:
            return None
        hours = int((e - s).total_seconds() // 3600)
        tot = 0.0
        for h in range(hours):
            t = s + timedelta(hours=h, minutes=30)
            per = {}
            for unit, a, b, x, nom in ev:
                if a <= t < b:
                    per[unit] = min(max(per.get(unit, 0.0), x), nom) if nom else max(per.get(unit, 0.0), x)
            tot += sum(per.values())
        return tot / hours
    return U


def extend_nuclear(s):
    """When the feed stops publishing the actual available nuclear capacity (from 27 Nov. 2026 it answers « None »),
    the days after its last value are estimated as on Markets › What drives the price (scripts/build_drivers.py):
    the fleet capacity seen over the last 7 published days (published availability + ENTSO-E REMIT unavailability of
    the day, data/history/fr_outages.json) minus the REMIT unavailability of each later day. The feed's value replaces
    the estimate as soon as it is published again; the series says which days are estimated (« estimated_from »)."""
    if not s or not s.get("points"):
        return
    from datetime import date, timedelta
    U = remit_unavailable()
    if U is None:
        return
    pts = [p for p in s["points"] if p[1] is not None]
    last = pts[-1][0]
    fleet = [v + U(d) for d, v in pts[-NUC_FLEET_DAYS:] if U(d) is not None]
    if not fleet:
        return
    cap = sum(fleet) / len(fleet)
    today = datetime.now(timezone.utc).astimezone(PARIS_TZ).date()
    d, added = date.fromisoformat(last) + timedelta(days=1), []
    while d <= today:
        u = U(d.isoformat())
        if u is not None:
            added.append([d.isoformat(), round(cap - u, 2)])
        d += timedelta(days=1)
    if added:
        s["points"] = pts + added
        s["estimated_from"] = added[0][0]
        s["estimate"] = "fleet capacity over the last 7 published days minus the ENTSO-E REMIT unavailability of the day"
        print(f"  nuclear availability estimated from {added[0][0]} to {added[-1][0]} (fleet {cap:.0f} MW, REMIT)")


GAS_STORAGE = Path("data") / "history" / "gas_storage.json"   # read, not written: AGSI+ open data, stays public


def agsi_from_gie(series):
    """EU gas storage straight from GIE AGSI+ (data/history/gas_storage.json, written by fetch_gas_storage.py), so every
    page, widget, the TV screen and the newsletters show the same figure as Carbon & Fuels › Gas (owner, 5 Dec. 2026).
    The market-data series stays only if the AGSI+ file is missing."""
    try:
        rows = json.loads(GAS_STORAGE.read_text())["areas"]["EU"]["rows"]
    except (OSError, KeyError, ValueError):
        print("  AGSI+ file missing: EU gas storage from the market-data feed")
        return
    series["agsi"] = {"name": "EU gas storage (GIE AGSI+)", "unit": "% full", "contract": "GIE AGSI+ EU",
                      "points": [[r[0], r[1]] for r in rows if r[1] is not None]}


def main():
    h = auth_headers(get_token())
    out = {
        "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "PowerKlock",
        "series": {},
        "curves": {},
    }
    print("Fetching commodity series...")
    out["series"].update(fetch_series(h, SERIES))
    agsi_from_gie(out["series"])
    print("Fetching FR nuclear availability...")
    try:
        out["series"].update(fetch_series(h, NUCLEAR))
    except Exception as e:
        print(f"  nuclear availability skipped: {e}")
    try:
        extend_nuclear(out["series"].get("fr_nuc_avail"))
    except Exception as e:   # the estimate must never stop the prices
        print(f"  nuclear availability estimate skipped: {e}")
    for name, template in CURVES.items():
        print(f"Fetching {name.upper()} forward curve...")
        try:
            out["curves"][name] = fetch_curve(h, template, use_contract_label=(name == "eua"))
            try:
                before = len((json.loads(OUT_HIST.read_text()).get("curves") or {}).get(name) or [])
            except Exception:
                before = 0
            if len(out["curves"][name]) < max(1, before // 2):
                # the feed answered with a strip cut short (17 Nov. 2026: no EUA contract, one TTF): treat it as not returned
                raise ValueError(f"{len(out['curves'][name])} contract(s) against {before} before")
        except Exception as e:
            # a curve the feed did not return this time keeps its last published version (each row carries its
            # own settlement date, so the page shows how old it is) rather than vanishing from the site
            prev = None
            try:
                prev = (json.loads(OUT_HIST.read_text()).get("curves") or {}).get(name)
            except Exception:
                pass
            if prev:
                out["curves"][name] = prev
                print(f"  {name} curve not returned ({e}): previous one kept, settlement {prev[0].get('date', '?')}")
            else:
                print(f"  {name} curve skipped: {e}")

    # Fixed delivery-year TTF calendar contracts, each over its own life
    print("Fetching TTF calendar-year contracts...")
    try:
        from fetch_fr_market import fetch_country_cal_years
        yrs = fetch_country_cal_years(h, {"forward": CURVES["ttf"]}, HISTORY_DAYS)
        out["calYears"] = {"ttf": {str(y): {"marketName": v["marketName"], "dates": v["dates"],
                                            "values": [None if x is None else round(float(x), 3) for x in v["values"]]}
                                   for y, v in sorted(yrs.items())}}
        for y, v in sorted(yrs.items()):
            print(f"  Cal{y}: {len(v['dates'])} points, last {v['dates'][-1] if v['dates'] else '-'}")
    except Exception as e:
        print(f"  TTF calendar years skipped: {e}")

    # Every TTF contract still quoted (months, quarters, seasons, years), each with its own life,
    # kept contract by contract like the power ones (data/history/ttf_contracts.json)
    print("Fetching TTF contracts...")
    try:
        write_ttf_contracts(h)
    except Exception as e:
        print(f"  TTF contracts skipped: {e}")

    # Never overwrite a good file with an empty fetch.
    if not any(s["points"] for s in out["series"].values()):
        raise SystemExit("No commodity data returned — keeping the previous file.")
    OUT_HIST.parent.mkdir(parents=True, exist_ok=True)
    OUT_HIST.write_text(json.dumps(out, separators=(",", ":")))
    print(f"Wrote {OUT_HIST} ({OUT_HIST.stat().st_size // 1024} KB)")

    from datetime import date, timedelta
    cutoff = (date.today() - timedelta(days=RECENT_DAYS)).isoformat()
    light = dict(out, series={k: dict(v, points=[p for p in v["points"] if p[0] >= cutoff])
                              for k, v in out["series"].items()})
    if out.get("calYears"):
        light["calYears"] = {c: {y: dict(v, dates=[d for d in v["dates"] if d >= cutoff],
                                         values=[x for d, x in zip(v["dates"], v["values"]) if d >= cutoff])
                                 for y, v in ys.items()} for c, ys in out["calYears"].items()}
    OUT.write_text(json.dumps(light, separators=(",", ":")))
    print(f"Wrote {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
