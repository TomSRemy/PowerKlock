"""The monthly price files (data/history/monthly/<YYYY-MM>.json), rebuilt from the daily files.

A monthly file holds, per zone and delivery day, the day's published figures of data/history/daily/<D>.json:
average (`avg`, which counts the repeated hour of a 25-hour day), min, max, negative hours, and the peak / off-peak
averages, renewable share and dominant fuel computed as in summary.json (enrich_summary.build_entry_from_daily).
It is a copy of the daily files, never a fetch of its own.

Why (11 Dec. 2026): the fetch wrote a monthly row only for the day it ran on, from its own fetch, and nothing
rewrote it afterwards. Every later correction of a daily file (parser fixes re-backfilled in Oct. 2026, the DE_LU/AT
and ALL repairs, heal_price_gaps refetches and removals) reached the daily files and summary.json, never the monthly
files: 4,175 zone-days disagreed (FR 21 May 2026: 81.53 in the monthly file, 60.53 in the daily file and on
Energy-Charts). Now every writer of the daily prices rebuilds the months it touched from the daily files
(fetch_data.py, and enrich_summary.recalc_summary_from_daily() which repair_prices.py, heal_price_gaps.py and the
backfill jobs call).

Idempotent: a second run changes nothing.      python3 scripts/build_monthly.py [YYYY-MM ...]   (none: every month
that has a monthly file)"""
import glob
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from enrich_summary import build_entry_from_daily  # noqa: E402
H = os.path.join(ROOT, 'data', 'history')
KEYS = ('avg', 'min', 'max', 'negH', 'peakAvg', 'offAvg', 'renPct', 'domFuel')


def row(d, zd):
    """the monthly row of one zone-day, or None when the daily file holds no price for it"""
    if not isinstance(zd, dict) or zd.get('avg') is None:
        return None
    e = build_entry_from_daily(d, zd)
    r = {'d': d}
    for k in KEYS:
        if e.get(k) is not None:
            r[k] = e[k]
    return r


def month_rows(ym, hist=H):
    """{zone: [rows by day]} of month `ym` from the daily files"""
    out = {}
    for fp in sorted(glob.glob(os.path.join(hist, 'daily', ym + '-[0-3][0-9].json'))):
        d = os.path.basename(fp)[:10]
        try:
            with open(fp) as f:
                zones = json.load(f).get('zones') or {}
        except (OSError, ValueError):
            continue
        for z, zd in zones.items():
            r = row(d, zd)
            if r:
                out.setdefault(z, []).append(r)
    return out


def rebuild(months=None, hist=H, dry=False):
    """Rebuild the monthly files of `months` (default: every month that has one) from the daily files.
    Returns {'changed': n, 'added': n, 'removed': n} rows; a file is written only when it changes, in its own layout
    (compact, or indented by 2 as some were)."""
    mdir = os.path.join(hist, 'monthly')
    if months is None:
        months = sorted(os.path.basename(p)[:7] for p in glob.glob(os.path.join(mdir, '*.json')))
    n = {'changed': 0, 'added': 0, 'removed': 0}
    for ym in sorted(set(months)):
        fresh = month_rows(ym, hist)
        path = os.path.join(mdir, ym + '.json')
        old, indented = {'month': ym, 'zones': {}}, False
        try:
            with open(path) as f:
                txt = f.read()
            old, indented = json.loads(txt), txt.startswith('{\n')
        except (OSError, ValueError):
            if not fresh:
                continue
        before = {(r.get('d'), z): r for z, rows in (old.get('zones') or {}).items() for r in rows or []}
        after = {(r['d'], z): r for z, rows in fresh.items() for r in rows}
        n['added'] += sum(1 for k in after if k not in before)
        n['removed'] += sum(1 for k in before if k not in after)
        n['changed'] += sum(1 for k in after if k in before and before[k] != after[k])
        # the zones in the file's order, new ones after
        order = [z for z in (old.get('zones') or {}) if z in fresh] + [z for z in fresh if z not in (old.get('zones') or {})]
        new = {'month': ym, 'zones': {z: fresh[z] for z in order}}
        if new == old or dry:
            continue
        os.makedirs(mdir, exist_ok=True)
        with open(path, 'w') as f:
            if indented:
                json.dump(new, f, indent=2)
            else:
                json.dump(new, f, separators=(',', ':'))
    return n


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    res = rebuild(args or None, dry='--dry-run' in sys.argv)
    print(f"monthly files: {res['changed']} rows changed, {res['added']} added, {res['removed']} removed"
          + (' (dry run)' if '--dry-run' in sys.argv else ''))
