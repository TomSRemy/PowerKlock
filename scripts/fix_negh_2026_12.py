"""One-off repair (owner's go, 11 Dec. 2026): the negative hours stored in data/history/daily/*.json, recounted on
the stored slots with the corrected rule of scripts/pk_time.py (day_stats, commit 9f5ed899f).

Why: the history repair rounded hours to a tenth, so 2.75 h was stored as 2.8 h and 0.25 h as 0.2 h (742 zone-days
from Oct. 2025 to Oct. 2026). Only negH is rewritten, and only where the recount differs; average, min, max and the
slots are left as they are.

The 25-hour days (last Sunday of October: 2025-10-26, 2026-10-25) are NOT rewritten: their 96 stored slots hold the
repeated hour 02:00-03:00 once, averaged, so a quarter-hour negative only one of the two times cannot be seen in them
(Belgium 25 Oct. 2026: 5.5 h published, 5.0 h on the slots). Those zone-days whose repeated hour could hide a
negative price are listed for a refetch from ENTSO-E (token needed), never guessed.

Then the copies that carry the daily negH follow: data/history/summary.json (each zone-day row, in place: a full
recalc_summary_from_daily() would also rewrite thousands of rows for unrelated rounding), summary_fr.json (its light
copy, scripts/summary_lite.py), data/history/monthly/*.json, and the monthly and yearly totals of
data/history/bilan.json and bilan_zones.json (scripts/build_bilan.py, build_bilan_zones.py).

Idempotent: a second run finds nothing to change.      python3 scripts/fix_negh_2026_12.py [--dry-run]"""
import glob
import json
import os
import subprocess
import sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from pk_time import day_stats  # noqa: E402

H = os.path.join(ROOT, 'data', 'history')
DAILY = os.path.join(H, 'daily')
REPEATED = slice(8, 12)   # 02:00-03:00 on the Paris clock, the hour played twice on the 25-hour day
SUSPECT = 15.0            # an averaged repeated-hour slot under this (€/MWh) may hide one negative quarter-hour


def long_day(d):
    """last Sunday of October: 25 hours"""
    y, m, dd = (int(x) for x in d.split('-'))
    return m == 10 and dd + 7 > 31 and date(y, m, dd).weekday() == 6


def load(path):
    with open(path) as f:
        txt = f.read()
    return json.loads(txt), txt.startswith('{\n')


def dump(path, obj, indented=False):
    """the file's own layout kept: compact, or indented by 2 (some monthly files)"""
    with open(path, 'w') as f:
        if indented:
            json.dump(obj, f, indent=2)
        else:
            json.dump(obj, f, separators=(',', ':'))


def fix_daily(dry):
    """{(day, zone): new negH} for every zone-day whose stored value differs from the recount; the 25-hour days
    listed apart"""
    changed, unsure, stored = {}, [], {}
    for fp in sorted(glob.glob(os.path.join(DAILY, '*.json'))):
        d = os.path.basename(fp)[:10]
        snap, ind = load(fp)
        touched = False
        for z, e in (snap.get('zones') or {}).items():
            h = (e or {}).get('hourly')
            if not h or e.get('negH') is None:
                continue
            if long_day(d):
                rep = [v for v in h[REPEATED] if v is not None]
                if any(v < SUSPECT for v in rep):
                    unsure.append((d, z, e['negH'], [round(v, 2) for v in rep]))
                continue
            st = day_stats(h)
            if st and abs(st['negH'] - e['negH']) > 1e-9:
                changed[(d, z)] = (e['negH'], st['negH'])
                e['negH'] = st['negH']
                touched = True
            stored[(d, z)] = e['negH']
        if touched and not dry:
            dump(fp, snap, ind)
    return changed, unsure, stored


def patch_rows(rows_by_zone, stored):
    """the rows whose negH is the daily file's value rounded to a tenth take the exact one; 25-hour days are not in
    `stored`"""
    n = 0
    for z, rows in (rows_by_zone or {}).items():
        for r in rows or []:
            v = stored.get((r.get('d'), z))
            # only the tenth-rounding of the same count (2.8 for 2.75): a row that disagrees by more came from
            # another source or another day's run and is left for its own job
            if v is not None and r.get('negH') is not None and 1e-9 < abs(r['negH'] - v) <= 0.05 + 1e-9:
                r['negH'] = v
                n += 1
    return n


def main():
    dry = '--dry-run' in sys.argv
    changed, unsure, stored = fix_daily(dry)
    print(f'daily files: {len(changed)} zone-days with a different negH'
          f' on {len({d for d, _ in changed})} days, {len({z for _, z in changed})} zones' + (' (dry run)' if dry else ''))
    for (d, z), (a, b) in sorted(changed.items())[:10]:
        print(f'  {d} {z}: {a} -> {b}')
    if len(changed) > 10:
        print('  …')
    print(f'25-hour days not rewritten (repeated hour held once in the slots), {len(unsure)} zone-days to refetch:')
    for d, z, v, rep in unsure:
        print(f'  {d} {z}: negH {v} stored, repeated hour {rep}')
    if dry:
        return changed, unsure

    # summary.json and its light copy
    sp = os.path.join(H, 'summary.json')
    summ, ind = load(sp)
    ns = patch_rows(summ.get('zones'), stored)
    if ns:
        dump(sp, summ, ind)
        from summary_lite import write_lite
        write_lite(summ, os.path.join(H, 'summary_fr.json'))
    print(f'summary.json: {ns} rows')
    # monthly files
    nm = 0
    for fp in sorted(glob.glob(os.path.join(H, 'monthly', '*.json'))):
        m, ind = load(fp)
        k = patch_rows(m.get('zones'), stored)
        if k:
            dump(fp, m, ind)
            nm += k
    print(f'monthly files: {nm} rows')
    # monthly and yearly totals (negative hours per month and year)
    if ns:
        for s in ('build_bilan.py', 'build_bilan_zones.py'):
            subprocess.run([sys.executable, os.path.join(HERE, s)], cwd=HERE, check=True, stdout=subprocess.DEVNULL)
        print('bilan.json, bilan_zones.json rebuilt')
    return changed, unsure


if __name__ == '__main__':
    main()
