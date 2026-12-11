#!/usr/bin/env python3
"""Evaluate the site users' alert rules and e-mail the new alerts.

Rules live in Supabase (public.alert_rule, written by the site, js/alerts.js).
Run by GitHub Actions after each data fetch: for today and tomorrow (Paris)
it checks every active rule against the repository's data files, records
each triggered alert once in public.alert_event and e-mails it.

Rule kinds
  neg_price   at least `min_hours` (default 0.25, one quarter-hour) hours of negative day-ahead
              price in one of `zones`
  base_above  daily baseload above `threshold` €/MWh
  base_below  daily baseload below `threshold` €/MWh
  pp          RTE signals a PP peak day (France, data/rte_pp.json; PP1 and PP2 until 31 Oct. 2026)
  ppa_move    the PPA benchmark (solar or wind) moved by `threshold` €/MWh or more over 7 days
              (data/history/ppa_benchmark.json)
  corr_break  a watched pair's correlation moved by `threshold` or more between the last year and
              the last 60 days (data/corr_watch.json, scripts/corr_watch.py)
  cal_move    an annual forward contract (params: country FR, DE, NL or UK; cal 1, 2 or 3 for Cal+1…+3;
              period 1d or 1w; unit eur or pct) moved by `threshold` or more, up or down
  cal_above   the contract's latest price above `threshold`
  cal_below   the contract's latest price below `threshold`
              (data/history/fr_market_calchain.json; the United Kingdom is quoted in £/MWh)

Environment
  SUPABASE_DB_URL (or WAREHOUSE_DB_URL)   database (owner role)
  SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, ALERT_FROM
      mail server; without it alerts are recorded (sent_at null), not sent.
  ALERTS_DRY_RUN=1   evaluate and print, write nothing.
  Notifications: each new alert also goes to the member's devices that turned notifications on
  (public.push_subscription, Web Push signed with the site's key in vault.secrets, scripts/push_keys.py; migration 040).
  ALERTS_DAYS=2026-10-17,2026-10-18   evaluate these days instead (tests).
  The e-mail and the notification are laid out by scripts/alert_mail.py: the alert first (rule, what happened, the figure,
  the gap to the threshold, in text), then its recent history as a chart attached to the mail (cid:) and four figures.
"""
import json
import os
import smtplib
import sys
from collections import defaultdict
from datetime import date, datetime, timedelta
from email.message import EmailMessage
from email.utils import formataddr
from zoneinfo import ZoneInfo

import psycopg

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import alert_mail  # noqa: E402  the mail and notification layout

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# every alert kind this script sends; the same list as the two forms (js/alerts.js, js/onboarding.js) and the database
# check (warehouse/migrations): tests/test_consistency.py fails when one of them differs
KINDS = ('neg_price', 'base_above', 'base_below', 'pp', 'cal_move', 'cal_above', 'cal_below', 'ppa_move', 'corr_break', 'grid_stress')
DAILY = os.path.join(ROOT, 'data', 'history', 'daily')
PARIS = ZoneInfo('Europe/Paris')
SITE = 'https://powerklock.com/'


def day_file(d):
    try:
        with open(os.path.join(DAILY, d.isoformat() + '.json')) as f:
            return json.load(f).get('zones') or {}
    except (OSError, ValueError):
        return None


def pp_days():
    try:
        with open(os.path.join(ROOT, 'data', 'rte_pp.json')) as f:
            return json.load(f).get('days') or {}
    except (OSError, ValueError):
        return {}


def _load(path):
    try:
        with open(os.path.join(ROOT, 'data', *path.split('/'))) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


CAL_NAME = {'FR': 'France', 'DE': 'Germany', 'NL': 'Netherlands', 'UK': 'United Kingdom'}


def cal_series(chain, country, n):
    """(dates, values) of the rolling Cal+n of a country, gaps removed"""
    s = ((chain.get(country) or {}).get('rolling') or {}).get(f'Cal+{n}') or {}
    pts = [(d, v) for d, v in zip(s.get('dates') or [], s.get('values') or []) if v is not None]
    return [d for d, _ in pts], [v for _, v in pts]


def cal_hits(rules, days):
    """Cal alerts: the latest session of each watched contract against the session before, or a week before"""
    out, chain = [], None
    for r in rules:
        if r['kind'] not in ('cal_move', 'cal_above', 'cal_below') or r['threshold'] is None:
            continue
        chain = chain if chain is not None else (_load('history/fr_market_calchain.json') or {})
        p = r.get('params') or {}
        c = p.get('country') or ((r['zones'] or ['FR'])[0])
        n = int(p.get('cal') or 1)
        ds, vs = cal_series(chain, c, n)
        if len(ds) < 2:
            continue
        d = date.fromisoformat(ds[-1])
        if d < min(days) - timedelta(days=3):     # the latest session, not an old one
            continue
        v, unit, name = vs[-1], ('£' if c == 'UK' else '€'), f'{CAL_NAME.get(c, c)} Cal+{n} ({d.year + n})'
        key = f'{c} Cal+{n}'
        if r['kind'] == 'cal_move':
            if p.get('period') == '1w':
                prev = [i for i, x in enumerate(ds) if x <= (d - timedelta(days=7)).isoformat()]
                if not prev:
                    continue
                a, span = vs[prev[-1]], 'over a week'
            else:
                a, span = vs[-2], 'since the previous session'
            move = v - a
            size = abs(move) / a * 100 if p.get('unit') == 'pct' and a else abs(move)
            if size >= r['threshold']:
                out.append((r, d, key, f'{name} {move:+.2f} {unit}/MWh ({move / a * 100:+.1f} %) {span}, at {v:.2f} {unit}/MWh on {fmt_day(d)}.'))
        elif r['kind'] == 'cal_above' and v > r['threshold']:
            out.append((r, d, key, f'{name} at {v:.2f} {unit}/MWh on {fmt_day(d)}, above {r["threshold"]:g}.'))
        elif r['kind'] == 'cal_below' and v < r['threshold']:
            out.append((r, d, key, f'{name} at {v:.2f} {unit}/MWh on {fmt_day(d)}, below {r["threshold"]:g}.'))
    return out


def fmt_day(d):
    return d.strftime('%a %d %b')


def zone_stats(zones, z):
    h = (zones or {}).get(z, {}).get('hourly')
    if not isinstance(h, list) or not h:
        return None
    v = [x for x in h if x is not None]
    if not v or all(x == 0 for x in v):      # unpublished or broken (flat 0.00) feed
        return None
    per = len(h) / 24
    neg = [i for i, x in enumerate(h) if x is not None and x < 0]
    span = ''
    if neg:
        a, b = neg[0] / per, (neg[-1] + 1) / per
        span = f'{int(a):02d}:{int(a % 1 * 60):02d}–{int(b):02d}:{int(b % 1 * 60):02d}'
    return {'base': sum(v) / len(v), 'min': min(v), 'negH': len(neg) / per, 'span': span}


def evaluate(rules, days):
    """→ list of (rule, day, zone, detail)."""
    out = []
    pp = pp_days()
    out += cal_hits(rules, days)
    # PPA benchmark: the latest run against the one 7 days before
    if any(r['kind'] == 'ppa_move' for r in rules):
        b = (_load('history/ppa_benchmark.json') or {}).get('days') or {}
        ks = sorted(b)
        if ks and date.fromisoformat(ks[-1]) >= min(days) - timedelta(days=3):
            last = ks[-1]
            prev = [k for k in ks if k <= (date.fromisoformat(last) - timedelta(days=7)).isoformat()]
            if prev:
                for r in rules:
                    if r['kind'] != 'ppa_move' or r['threshold'] is None:
                        continue
                    for t, name in (('solar', 'solar'), ('wind', 'wind')):
                        a, c = (b[prev[-1]].get(t) or {}).get('ppa'), (b[last].get(t) or {}).get('ppa')
                        if a is not None and c is not None and abs(c - a) >= r['threshold']:
                            out.append((r, date.fromisoformat(last), 'FR', f'PPA benchmark {name} {c:.2f} €/MWh on {fmt_day(date.fromisoformat(last))}, '
                                                                         f'{c - a:+.2f} € over 7 days (from {a:.2f}).'))
    # correlation breaks of the watched pairs
    if any(r['kind'] == 'corr_break' for r in rules):
        w = _load('corr_watch.json') or {}
        wd = (w.get('updated') or '')[:10]
        if wd and date.fromisoformat(wd) >= min(days) - timedelta(days=3):
            for r in rules:
                if r['kind'] != 'corr_break':
                    continue
                thr = r['threshold'] if r['threshold'] is not None else 0.3
                for p in w.get('pairs') or []:
                    if abs(p['delta']) >= thr:
                        out.append((r, date.fromisoformat(wd), p['a'] + '/' + p['b'], f'Correlation {p["a"]} / {p["b"]}: {p["c365"]:+.2f} over a year, '
                                                                                f'{p["c60"]:+.2f} over 60 days ({"tightening" if p["delta"] > 0 else "breaking"}).'))
    # grid under stress (France): the days of the last three with a threshold met, data/history/grid_stress.json
    # (scripts/fetch_grid_stress.py, 05:00 Paris): imbalance price, frequency, forecast error
    if any(r['kind'] == 'grid_stress' for r in rules):
        g = (_load('history/grid_stress.json') or {}).get('days') or {}
        for ds, rec in sorted(g.items()):
            d = date.fromisoformat(ds)
            if d < min(days) - timedelta(days=2) or not rec.get('stress'):
                continue
            s, w = rec['stress'], []
            if 'imb' in s and rec.get('imb'):
                w.append(f'imbalance price PRE− at {rec["imb"]["shortMax"]:,.0f} €/MWh')
            if 'freq' in s and rec.get('freq'):
                w.append(f'frequency under 49.95 Hz for {rec["freq"]["longestMin"]:.0f} min in a row (lowest {rec["freq"]["min"]:.3f} Hz)')
            if 'gap' in s and rec.get('fe'):
                w.append(f'{rec["fe"]["residMaxMW"] / 1000:.1f} GW short of the day-ahead forecasts at {rec["fe"]["residAt"]}')
            for r in rules:
                if r['kind'] == 'grid_stress':
                    out.append((r, d, 'FR', f'Grid under stress in France on {fmt_day(d)}: ' + '; '.join(w) + '.'))
    for d in days:
        zones = day_file(d)
        for r in rules:
            kind = r['kind']
            if kind in ('cal_move', 'cal_above', 'cal_below', 'ppa_move', 'corr_break', 'grid_stress'):
                continue
            if kind == 'pp':
                e = pp.get(d.isoformat())
                if e and (e.get('pp') or e.get('pp1') or e.get('pp2')):
                    out.append((r, d, 'FR', f'{fmt_day(d)} is a PP day (RTE peak-period signal).'))
                continue
            for z in r['zones'] or []:
                st = zone_stats(zones, z)
                if not st:
                    continue
                if kind == 'neg_price' and st['negH'] >= (r['min_hours'] or 0.25):
                    out.append((r, d, z, f'{z}: {st["negH"]:g} h of negative day-ahead prices on {fmt_day(d)} '
                                         f'(between {st["span"].replace("–", " and ")}, lowest {st["min"]:.2f} €/MWh).'))
                elif kind == 'base_above' and r['threshold'] is not None and st['base'] > r['threshold']:
                    out.append((r, d, z, f'{z}: baseload {st["base"]:.2f} €/MWh on {fmt_day(d)}, above {r["threshold"]:g}.'))
                elif kind == 'base_below' and r['threshold'] is not None and st['base'] < r['threshold']:
                    out.append((r, d, z, f'{z}: baseload {st["base"]:.2f} €/MWh on {fmt_day(d)}, below {r["threshold"]:g}.'))
    return out


def smtp_ready():
    return all(os.environ.get(k) for k in ('SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'))


def card(r, d, z, today):
    """the alert laid out for the mail and the notification (scripts/alert_mail.py); None: the plain sentence is used"""
    try:
        return alert_mail.describe(r, d, z, today)
    except Exception as e:
        print(f'  ! {r["kind"]} not laid out: {str(e)[:120]}')
        return None


def send(to, items, today):
    """items: [(card or None, plain sentence)] → one e-mail: each alert first, its context below, charts attached (cid:)"""
    subject, text, html, imgs = alert_mail.build(items, today)
    msg = EmailMessage()
    msg['Subject'] = subject
    msg['From'] = formataddr(('Power.Klock', os.environ.get('ALERT_FROM') or os.environ['SMTP_USER']))
    msg['To'] = to
    msg.set_content(text)
    msg.add_alternative(html, subtype='html')
    part = msg.get_payload()[-1]
    for cid, png in [('pk-logo.png', alert_mail.logo_png())] + imgs:
        part.add_related(png, 'image', 'png', cid=f'<{cid}>')
    with smtplib.SMTP(os.environ['SMTP_HOST'], int(os.environ.get('SMTP_PORT') or 587), timeout=60) as s:
        s.starttls()
        s.login(os.environ['SMTP_USER'], os.environ['SMTP_PASS'])
        s.send_message(msg)


def push(conn, new):
    """the new alerts as notifications on the members' devices (Web Push); a device that is gone is forgotten"""
    try:
        from pywebpush import WebPushException, webpush
    except ImportError:
        print('pywebpush not installed: no notifications')
        return
    with conn.cursor() as cur:
        cur.execute("select to_regclass('public.push_subscription') is not null")
        if not cur.fetchone()[0]:
            return
        cur.execute("select decrypted_secret from vault.decrypted_secrets where name = 'pk_vapid_private'")
        row = cur.fetchone()
        if not row:
            print('no push key yet (Actions › Push keys): no notifications')
            return
        key = row[0]
        users = sorted({r['user_id'] for _, r, _, _ in new})
        cur.execute('select endpoint, user_id, p256dh, auth from public.push_subscription where user_id = any(%s)', (users,))
        subs = defaultdict(list)
        for ep, uid, p, a in cur.fetchall():
            subs[uid].append((ep, p, a))
    sent, gone = 0, []
    for uid in users:
        items = [it for _, r, _, it in new if r['user_id'] == uid]
        if not subs.get(uid):
            continue
        title, body = alert_mail.push_payload(items)   # the figure in the title (scripts/alert_mail.py)
        data = json.dumps({'title': title[:120], 'body': body[:220],
                           'tag': 'pk-alert', 'url': '/?app=1#app/alerts', 'count': len(items)}, ensure_ascii=False)
        for ep, p, a in subs[uid]:
            try:
                webpush({'endpoint': ep, 'keys': {'p256dh': p, 'auth': a}}, data, vapid_private_key=key,
                        vapid_claims={'sub': 'mailto:powerklock.tool@gmail.com'}, ttl=6 * 3600, timeout=20)
                sent += 1
            except WebPushException as e:
                code = getattr(e.response, 'status_code', None)
                if code in (404, 410):
                    gone.append(ep)
                else:
                    print(f'  ! push failed ({code})')
            except Exception as e:
                print(f'  ! push failed: {str(e)[:80]}')
    with conn.cursor() as cur:
        if gone:
            cur.execute('delete from public.push_subscription where endpoint = any(%s)', (gone,))
        cur.execute('update public.push_subscription set last_ok = now() where user_id = any(%s)', (users,))
    conn.commit()
    print(f'{sent} notification(s) sent, {len(gone)} device(s) gone')


def main():
    db = os.environ.get('SUPABASE_DB_URL') or os.environ.get('WAREHOUSE_DB_URL')
    if not db:
        print('No database URL: alerts skipped.')
        return 0
    dry = os.environ.get('ALERTS_DRY_RUN') == '1'
    today = datetime.now(PARIS).date()
    days = [today, today + timedelta(days=1)]
    if os.environ.get('ALERTS_DAYS'):   # testing: comma-separated ISO days
        days = [date.fromisoformat(x) for x in os.environ['ALERTS_DAYS'].split(',')]
    with psycopg.connect(db, prepare_threshold=None) as conn:
        with conn.cursor() as cur:
            cur.execute("select to_regclass('public.alert_rule') is not null")
            if not cur.fetchone()[0]:
                print('public.alert_rule does not exist yet (run the warehouse sync once).')
                return 0
            cur.execute("select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'alert_rule' and column_name = 'email_to')")
            to = 'coalesce(r.email_to, u.email)' if cur.fetchone()[0] else 'u.email'   # migration 022: a rule can name its own address
            cur.execute("select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'alert_rule' and column_name = 'params')")
            params = 'r.params' if cur.fetchone()[0] else "'{}'::jsonb"   # migration 038: a rule's own settings (Cal alerts)
            cur.execute(f"""select r.id, r.user_id, r.kind, r.zones, r.min_hours, r.threshold, r.email, {to}, {params}
                           from public.alert_rule r join auth.users u on u.id = r.user_id where r.active""")
            cols = ['id', 'user_id', 'kind', 'zones', 'min_hours', 'threshold', 'want_email', 'address', 'params']
            rules = [dict(zip(cols, row)) for row in cur.fetchall()]
        hits = evaluate(rules, days)
        print(f'{len(rules)} active rules, {len(hits)} conditions met for {days[0]} and {days[1]}')
        if dry:
            for r, d, z, detail in hits:
                print('  ', r['address'], '·', detail)
            return 0
        new = []
        with conn.cursor() as cur:
            for r, d, z, detail in hits:
                cur.execute("""insert into public.alert_event (rule_id, user_id, day, zone, detail) values (%s, %s, %s, %s, %s)
                               on conflict (rule_id, day, zone) do nothing returning id""", (r['id'], r['user_id'], d, z, detail))
                row = cur.fetchone()
                if row:
                    new.append((row[0], r, detail, (card(r, d, z, today), detail)))
        conn.commit()
        print(f'{len(new)} new alerts')
        if not new:
            return 0
        push(conn, new)
        if not smtp_ready():
            print('SMTP not configured: alerts recorded, not e-mailed.')
            return 0
        by_user = defaultdict(list)
        for eid, r, detail, it in new:
            if r['want_email'] and r['address']:
                by_user[r['address']].append((eid, it))
        for addr, items in by_user.items():
            try:
                send(addr, [x for _, x in items], today)
                with conn.cursor() as cur:
                    cur.execute('update public.alert_event set sent_at = now() where id = any(%s)', ([e for e, _ in items],))
                conn.commit()
                print(f'  sent {len(items)} to {addr.split("@")[0][:2]}…@{addr.split("@")[-1]}')
            except Exception as e:
                print(f'  ! mail to {addr.split("@")[-1]} failed: {e}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
