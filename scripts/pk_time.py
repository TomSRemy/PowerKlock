"""The delivery day on the zone's own clock, shared by the price readers
(scripts/fetch_data.py, scripts/enrich_summary.py; tests/test_prices_dst.py)."""
from datetime import datetime, timedelta, timezone


def local_slots(best, carry_forward):
    """96 quarter-hour values of the delivery day on the zone's own clock.
    best: the ENTSO-E period kept ({'start', 'end', 'res_minutes'}); carry_forward(n): its n values.
    A normal day has 96 quarter-hours (24 hours). The clock-change days do not: the last Sunday
    of October has 100 (one hour twice), the last Sunday of March 92 (one hour skipped). All
    European zones change at the same instant, 01:00 UTC, so each position is placed by its local
    time: the repeated hour is averaged into its slots, the skipped hour left empty (never filled
    with a copy of the previous price)."""
    res = best['res_minutes']
    std = 24 * 60 // res
    n = std
    if best.get('start') and best.get('end'):
        n = int(round((best['end'] - best['start']).total_seconds() / 60 / res))
    if n not in (std - 60 // res, std, std + 60 // res):
        n = std                                    # unexpected length: keep the plain grid
    vals = carry_forward(n)
    per = res // 15
    if n == std or not best.get('start'):
        return [v for v in vals for _ in range(per)]
    day = (best['start'] + timedelta(hours=12)).date()
    switch = datetime(day.year, day.month, day.day, 1, 0, tzinfo=timezone.utc)
    shift = -60 if n > std else 60                 # long day: the clock goes back an hour; short day: forward
    acc = {}
    for i, v in enumerate(vals):
        t = best['start'] + timedelta(minutes=res * i)
        local = res * i + (shift if t >= switch else 0)
        for q in range(per):
            k = (local + 15 * q) // 15
            if 0 <= k < 96 and v is not None:
                acc.setdefault(k, []).append(v)
    return [round(sum(acc[k]) / len(acc[k]), 4) if k in acc else None for k in range(96)]


class DaySlots(list):
    """The 96 slots of a delivery day, plus every point the source published for it: .day_prices (92, 96 or 100
    quarter-hours; 23, 24 or 25 hours) and .res_minutes, the length of one of those points. The day's figures
    (average, minimum, maximum, negative hours) are counted on those points: on the 25-hour day the 96 slots hold
    the repeated hour once, averaged, so they miss a quarter-hour that was negative only one of the two times
    (Belgium, 25 Oct. 2026: 5.5 h negative as published, 5.0 h on the slots)."""
    day_prices = None
    res_minutes = None


def day_points(best, carry_forward):
    """every value of the delivery day at the source's own step (clock-change days: one hour less or more)"""
    res = best['res_minutes']
    std = 24 * 60 // res
    n = std
    if best.get('start') and best.get('end'):
        n = int(round((best['end'] - best['start']).total_seconds() / 60 / res))
        if n not in (std - 60 // res, std, std + 60 // res):
            n = std
    return [v for v in carry_forward(n) if v is not None]


def day_stats(slots):
    """{'avg', 'min', 'max', 'negH', 'highH'} of a delivery day: on every published point when the reader kept
    them (DaySlots), else on the slots given (numbers, or {'price': …}). Hours are counted to the quarter-hour:
    2.75 h stays 2.75 h, never 2.8 h."""
    pts = getattr(slots, 'day_prices', None)
    step = getattr(slots, 'res_minutes', None)
    if not pts or not step:
        vals = [v.get('price') if isinstance(v, dict) else v for v in slots]
        pts = [v for v in vals if v is not None]
        step = 24 * 60 / len(vals) if vals else 15
    if not pts:
        return None
    return {'avg': round(sum(pts) / len(pts), 2), 'min': round(min(pts), 2), 'max': round(max(pts), 2),
            'negH': round(sum(1 for v in pts if v < 0) * step / 60, 2),
            'highH': round(sum(1 for v in pts if v > 100) * step / 60, 2)}


def slot_weights(day, n=96):
    """How many times each of the day's n slots (Paris clock) was delivered: 2 for the hour 02:00-03:00 of the last
    Sunday of October (played twice, held once in the slots, averaged), 1 otherwise. A monthly average weighted
    this way counts the month's real hours, as EPEX and the CRE do (October 2026: the 25-hour day was cheap, the
    plain mean of the slots read 0.22 EUR/MWh above the CRE's monthly M0)."""
    from datetime import date
    y, m, d = (int(x) for x in str(day)[:10].split('-'))
    w = [1] * n
    if m == 10 and d + 7 > 31 and date(y, m, d).weekday() == 6:
        per = n // 24
        for k in range(2 * per, 3 * per):
            w[k] = 2
    return w
