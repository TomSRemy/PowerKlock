"""
Holes in PowerKlock's histories: what is missing where it should be, since when, and whether it
came back. The freshness of each source (is the last update recent?) is on the Data status page;
this is the other half: a day, a zone or a slot missing inside a series, which silently biases
every average, capture rate and chart built on it.

Checks (each issue has a stable id, so it is followed run after run):
  prices      day-ahead daily files, last 400 days: file missing, or a main zone without prices
              (today after 01:00 UTC, tomorrow after 13:30 UTC)
  generation  France production arrays in the daily files, last 60 days (< 88 of 96 quarter-hours)
  rte         RTE éCO2mix month files, from the 1st of last month to yesterday: day missing or
              production / load incomplete
  commodities Brent, TTF, EUA, API2 coal, EU storage: two business days or more missing in a row
              (last 120 days), or the last close older than 4 business days
  forwards    France Cal+1 settlement older than 4 business days
  drivers     What drives the price (data/drivers/frames.json): last final spot day older than 4 days, or last
              forward week older than 4 business days
  cr          ODRÉ output of the parks under complément de rémunération: months up to M-2
  activation  mFRR activation prices, last 60 days
  pricecheck  days whose day-ahead average differs from Energy-Charts by more than 0.5 €/MWh
  flows       cross-border physical flows (Energy-Charts month files), last 400 days: day missing or under half
              of the 12 countries (1-15 Oct. 2026 were never fetched and nothing said so)
  batteries   grid batteries (bess_fleet month files) of France, last 60 days: day missing
  storage     data folder over 0.8 GB, R2 bucket over 8 of its 10 free GB

Repairs: prices and generation are fetched again by scripts/heal_price_gaps.py and the retry
slots of the data fetch; the others are flagged here until their job brings them back.

Out  data/data_gaps.json  {"updated", "open": [...], "resolved": [...last 30 days]}
     issue = {id, dataset, what, repair, what_fr, repair_fr, since (first seen), lastSeen}
     what and repair are in English; what_fr and repair_fr say the same in French for the French Data status page
     (js/status.js), with French dates and numbers (2 déc. 2026, 85,4 €/MWh)
"""
import json, os
from datetime import date, datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'data_gaps.json')
KEY = ['FR', 'DE_LU', 'BE', 'NL', 'ES', 'PT', 'IT_NORD', 'CH', 'AT']
NOW = datetime.now(timezone.utc)
TODAY = NOW.date()

# ── the French lines ──
# each repair in French (tests/test_calculations.py checks that every repair written below has one)
REPAIR_FR = {
    'auto: next fetch': 'auto : prochaine collecte',
    'auto: retried every 20-30 min, then the history repair': 'auto : nouvel essai toutes les 20 à 30 min, puis réparation de l’historique',
    'auto: the next day’s finalisation': 'auto : finalisation le lendemain',
    'flagged: RTE job (3 runs a day)': 'signalé : tâche RTE (3 passages par jour)',
    'flagged: market job': 'signalé : tâche des marchés',
    'flagged: market job (daily)': 'signalé : tâche des marchés (quotidienne)',
    'flagged: not refetched (source keeps its history)': 'signalé : pas relu (la source garde son historique)',
    'flagged: warehouse sync job (after each data fetch)': 'signalé : synchronisation de l’entrepôt (après chaque collecte)',
    'flagged: RTE job (ODRÉ monthly)': 'signalé : tâche RTE (ODRÉ, mensuel)',
    'flagged: holes job, once a day': 'signalé : tâche des trous dans les données, une fois par jour',
    'auto: next daily check': 'auto : prochain contrôle quotidien',
    'auto: asked again to ENTSO-E': 'auto : redemandé à ENTSO-E',
    'older than 30 days: run the repair_prices workflow for this zone': 'plus de 30 jours : lancer la réparation repair_prices pour cette zone',
    'auto: RTE month fetched again': 'auto : mois RTE relu',
    'flagged: market job, next run': 'signalé : tâche des marchés, prochain passage',
    'flagged: check the PowerKlock feed': 'signalé : vérifier le flux PowerKlock',
    'flagged: split or compact the file': 'signalé : découper ou compacter le fichier',
    'flagged: move history to R2': 'signalé : déplacer l’historique vers R2',
    'flagged: clean old files': 'signalé : supprimer les anciens fichiers',
    'auto: the daily job refetches 14 days': 'auto : la tâche quotidienne relit 14 jours',
    'auto: the Energy-Charts job fetches missing days again': 'auto : la tâche Energy-Charts relit les jours manquants',
    'auto: the battery job (weekly full history)': 'auto : la tâche des batteries (historique complet chaque semaine)',
}
FIELD_FR = {'nuclear': 'nucléaire', 'wind': 'éolien', 'solar': 'solaire', 'hydro': 'hydraulique', 'gas': 'gaz', 'load': 'consommation'}
MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
MOIS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']


def fr_day(d):
    """a day the French way: 2 déc. 2026 (the ISO date stays in the ids and the English line); text that is not a date stays as it is"""
    try:
        d = d if isinstance(d, date) else date.fromisoformat(str(d)[:10])
    except ValueError:
        return str(d)
    return f'{d.day} {MOIS[d.month - 1]} {d.year}'


def fr_month(ym):
    """a month the French way: 2026-10 → octobre 2026"""
    y, m = str(ym)[:7].split('-')
    return f'{MOIS_LONG[int(m) - 1]} {y}'


def fr_num(v):
    """a number the French way: 1 234,5 (narrow no-break space between thousands, decimal comma); – when there is none"""
    if v is None:
        return '–'
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return format(v, ',').replace(',', ' ').replace('.', ',')
    return str(v).replace('.', ',')


def load(rel):
    try:
        return json.load(open(os.path.join(ROOT, rel)))
    except (OSError, ValueError):
        return None


def bdays_between(a, b):
    """business days strictly after a, up to and including b"""
    n, d = 0, a + timedelta(days=1)
    while d <= b:
        n += d.weekday() < 5
        d += timedelta(days=1)
    return n


STORAGE = {}


def _r2_size():
    """total bytes in the R2 bucket (S3 API, credentials from the R2_* secrets); None if not reachable"""
    try:
        import boto3
        c = boto3.client('s3', endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
                         aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'], aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'], region_name='auto')
        n = 0
        for page in c.get_paginator('list_objects_v2').paginate(Bucket=os.environ['R2_BUCKET']):
            n += sum(o['Size'] for o in page.get('Contents', []))
        return n
    except Exception as e:
        print('R2 size not read:', e)
        return None


def _check_daily_files(add):
    """day-ahead prices and France production in the daily files, 400 days"""
    # prices and generation, daily files
    last_day = TODAY + timedelta(days=1) if NOW.hour * 60 + NOW.minute >= 13 * 60 + 30 else TODAY
    for k in range(-1, 400):
        d = last_day - timedelta(days=k + 1) if k >= 0 else last_day
        if d > last_day:
            continue
        j = load(f'data/history/daily/{d.isoformat()}.json')
        if j is None:
            if d >= date(2020, 1, 1):
                add('prices', d.isoformat(), f'{d.isoformat()}: no day-ahead file', 'auto: next fetch',
                    f'{fr_day(d)} : pas de fichier day-ahead')
            continue
        z = j.get('zones') or {}
        miss = [c for c in KEY if not (isinstance(z.get(c), dict) and z[c].get('avg') is not None)]
        if miss:
            add('prices', d.isoformat(), f'{d.isoformat()}: no day-ahead price for {", ".join(miss)}', 'auto: retried every 20-30 min, then the history repair',
                f'{fr_day(d)} : pas de prix day-ahead pour {", ".join(miss)}')
        if (TODAY - d).days in range(1, 61):
            fr = z.get('FR') if isinstance(z.get('FR'), dict) else {}
            nuc = fr.get('nuclear')
            n = sum(1 for v in nuc if v is not None) if isinstance(nuc, list) else 0
            size = len(nuc) if isinstance(nuc, list) and len(nuc) in (24, 96) else 96   # hourly files (Energy-Charts history) hold 24 values
            if n < size * 0.92:
                add('generation', d.isoformat(), f'{d.isoformat()}: France production by source {n}/{size} {"hours" if size == 24 else "quarter-hours"}', 'auto: the next day’s finalisation',
                    f'{fr_day(d)} : production France par source {n}/{size} {"heures" if size == 24 else "quarts d’heure"}')


def _check_rte(add):
    """RTE éCO2mix days of this month and the previous one"""
    # RTE éCO2mix
    first = (TODAY.replace(day=1) - timedelta(days=1)).replace(day=1)
    d = first
    while d < TODAY:
        m = load(f'data/history/rte/{d.strftime("%Y-%m")}.json')
        day = ((m or {}).get('days') or {}).get(d.isoformat())
        if not day:
            add('rte', d.isoformat(), f'{d.isoformat()}: no RTE éCO2mix day', 'flagged: RTE job (3 runs a day)',
                f'{fr_day(d)} : pas de journée RTE éCO2mix')
        else:
            bad = [f for f in ('nuclear', 'wind', 'solar', 'load') if sum(1 for v in (day.get(f) or []) if v is not None) < 88]
            if bad:
                add('rte', d.isoformat(), f'{d.isoformat()}: RTE éCO2mix incomplete ({", ".join(bad)})', 'flagged: RTE job (3 runs a day)',
                    f'{fr_day(d)} : RTE éCO2mix incomplet ({", ".join(FIELD_FR[f] for f in bad)})')
        d += timedelta(days=1)


def _check_commodities(add):
    """commodity series: last close and business days missing"""
    # commodities
    cs = (load('data/history/commodities_series.json') or {}).get('series') or {}
    for k, lab, lab_fr in (('brent', 'Brent', 'Brent'), ('ttf', 'TTF day-ahead', 'TTF day-ahead'), ('eua', 'EUA', 'EUA'), ('coal', 'API2 coal', 'Charbon API2'),
                           ('agsi', 'EU gas storage', 'Stocks de gaz UE')):
        pts = [p[0] for p in (cs.get(k) or {}).get('points') or []]
        if not pts:
            add('commodities', k, f'{lab}: no series', 'flagged: market job', f'{lab_fr} : pas de série'); continue
        lastd = date.fromisoformat(pts[-1])
        if bdays_between(lastd, TODAY) > 4:
            add('commodities', k + ':stale', f'{lab}: last close {pts[-1]}', 'flagged: market job (daily)', f'{lab_fr} : dernière clôture le {fr_day(lastd)}')
        recent = [date.fromisoformat(p) for p in pts if p >= (TODAY - timedelta(days=120)).isoformat()]
        for a, b in zip(recent, recent[1:]):
            if bdays_between(a, b) - 1 >= 2:
                add('commodities', f'{k}:{a.isoformat()}', f'{lab}: {bdays_between(a, b) - 1} business days missing after {a.isoformat()}', 'flagged: not refetched (source keeps its history)',
                    f'{lab_fr} : {bdays_between(a, b) - 1} jours ouvrés manquants après le {fr_day(a)}')


def _check_forwards(add):
    """France calendar forwards: last settlement"""
    # forwards
    ch = ((load('data/history/fr_market_calchain.json') or {}).get('FR') or {}).get('years') or {}
    if ch:
        y = sorted(ch)[0]
        lastd = date.fromisoformat(ch[y]['dates'][-1])
        if bdays_between(lastd, TODAY) > 4:
            add('forwards', 'cal1', f'France Cal {y}: last settlement {lastd.isoformat()}', 'flagged: market job (daily)',
                f'France Cal {y} : dernière cotation le {fr_day(lastd)}')
    else:
        add('forwards', 'cal1', 'France calendar forwards: no file', 'flagged: market job (daily)', 'Forwards calendaires France : pas de fichier')


def _check_drivers(add):
    """What drives the price (scripts/build_drivers.py): the last week of the spot and of the forwards"""
    j = load('data/drivers/frames.json') or {}
    for k, lab, limit in (('spot', 'spot', None), ('cal', 'forward', 4)):
        w = (j.get(k) or {}).get('w') or []
        if not w:
            add('drivers', k, f'What drives the price: no {lab} frames', 'flagged: warehouse sync job (after each data fetch)',
                f'Ce qui fait le prix : aucune semaine {lab}'); continue
        # the spot's latest days can be provisional frames (forecasts, estimated nuclear): watch the last final one
        lastd = date.fromisoformat((j.get(k) or {}).get('firm') or w[-1]['d'])
        late = bdays_between(lastd, TODAY) > limit if limit else (TODAY - lastd).days > 4
        if late:
            add('drivers', k + ':stale', f'What drives the price: last {lab} week ends on {lastd.isoformat()}', 'flagged: warehouse sync job (after each data fetch)',
                f'Ce qui fait le prix : la dernière semaine {lab} se termine le {fr_day(lastd)}')


def _check_cr(add):
    """output of the parks under complément de rémunération"""
    # CR parks' output (ODRÉ, monthly, about six weeks late)
    cr = (load('data/history/cr_production.json') or {}).get('days') or {}
    m2 = (TODAY.replace(day=1) - timedelta(days=40)).replace(day=1)
    months = {k[:7] for k in cr}
    if cr and m2.strftime('%Y-%m') not in months and TODAY.day > 20:
        add('cr', m2.strftime('%Y-%m'), f'Parks under complément de rémunération: {m2.strftime("%Y-%m")} not published or not read', 'flagged: RTE job (ODRÉ monthly)',
            f'Parcs sous complément de rémunération : {fr_month(m2.strftime("%Y-%m"))} non publié ou non lu')


def _check_price_second_source(add):
    """day-ahead prices against the second source"""
    # second source: days whose average differs from Energy-Charts (scripts/verify_prices.py)
    pc = load('data/history/price_check.json') or {}
    # the check itself must keep running: a second source not consulted for 2 days is a hole too
    try:
        age = (NOW - datetime.fromisoformat(pc['updated'])).total_seconds() / 3600
    except (KeyError, TypeError, ValueError):
        age = 999
    if age > 48:
        add('pricecheck', 'stale', f'Second source (Energy-Charts) not consulted for {int(age)} h', 'flagged: holes job, once a day',
            f'Seconde source (Energy-Charts) non consultée depuis {int(age)} h')
    # a zone repaired after its last comparison: its old differences are not shown, the check is pending
    rl = load('data/history/repair_log.json') or {}
    pending = set()
    for z, r in (rl.get('zones') or {}).items():
        checked = ((pc.get('zones') or {}).get(z) or {}).get('checked') or pc.get('updated') or ''
        if r.get('days_changed') and rl.get('run', '') > checked:
            pending.add(z)
            add('pricecheck', f'pending:{z}', f"{z}: history repaired on {rl['run'][:16].replace('T', ' ')}, second-source check not run since", 'auto: next daily check',
                f"{z} : historique réparé le {fr_day(rl['run'])} à {rl['run'][11:16]}, contrôle par la seconde source pas relancé depuis")
    for z, info in (pc.get('zones') or {}).items():
        if z in pending:
            continue
        for row in info.get('days') or []:
            recent = (NOW.date() - date.fromisoformat(row['day'])).days <= 30
            add('pricecheck', f"{row['day']}:{z}", f"{row['day']}: {z} day-ahead {row['ours']} €/MWh here, {row['ec']} at Energy-Charts",
                'auto: asked again to ENTSO-E' if recent else 'older than 30 days: run the repair_prices workflow for this zone',
                f"{fr_day(row['day'])} : day-ahead {z} {fr_num(row['ours'])} €/MWh ici, {fr_num(row['ec'])} chez Energy-Charts")


def _check_market_second_sources(add):
    """production, Brent and EUR/USD against their second sources"""
    # second sources for France production (RTE vs Energy-Charts), Brent and EUR/USD (FRED): scripts/verify_markets.py
    mc = load('data/history/market_check.json') or {}
    for row in ((mc.get('generation') or {}).get('days') or []):
        add('gencheck', f"{row['day']}:{row['field']}", f"{row['day']}: France {row['field']} {row['rte']} MW (RTE) vs {row['ec']} MW (Energy-Charts), {row['pct']} %", 'auto: RTE month fetched again',
            f"{fr_day(row['day'])} : {FIELD_FR.get(row['field'], row['field'])} en France {fr_num(row['rte'])} MW (RTE) contre {fr_num(row['ec'])} MW (Energy-Charts), {fr_num(row['pct'])} %")
    for k, lab in (('brent', 'Brent'), ('eurusd', 'EUR/USD')):
        if (mc.get(k) or {}).get('error'):   # a check that compared nothing is a problem, not a pass
            add('mktcheck', f'{k}:error', f"{lab}: second source not compared ({mc[k]['error']})", 'flagged: market job, next run',
                f"{lab} : seconde source non comparée ({mc[k]['error']})")
        if (mc.get(k) or {}).get('stale_since'):
            add('mktcheck', f'{k}:stale', f"{lab}: same value every day since {mc[k]['stale_since']} while FRED moves (feed stuck?)", 'flagged: check the PowerKlock feed',
                f"{lab} : même valeur chaque jour depuis le {fr_day(mc[k]['stale_since'])} alors que FRED bouge (flux bloqué ?)")
        for row in ((mc.get(k) or {}).get('days') or [])[-10:]:
            add('mktcheck', f"{row['day']}:{k}", f"{row['day']}: {lab} {row['ours']} here vs {row['ref']} (FRED), {row['pct']} %", 'flagged: market job',
                f"{fr_day(row['day'])} : {lab} {fr_num(row['ours'])} ici contre {fr_num(row['ref'])} (FRED), {fr_num(row['pct'])} %")
    try:
        mage = (NOW - datetime.fromisoformat(mc['updated'])).total_seconds() / 3600
    except (KeyError, TypeError, ValueError):
        mage = 999
    if mage > 48:
        add('mktcheck', 'stale', f'Second sources for production and markets not consulted for {int(mage)} h', 'flagged: holes job, once a day',
            f'Secondes sources de la production et des marchés non consultées depuis {int(mage)} h')


def _check_storage(add):
    """storage: data folder, large files, R2 bucket"""
    # storage: the data folder (GitHub: 1 GB advised for the whole repository) and, once used, the R2 bucket
    # (10 GB free, then billed): flagged at 80 % of the limit
    tot = 0
    for root, _, files in os.walk(os.path.join(ROOT, 'data')):
        for f in files:
            try:
                tot += os.path.getsize(os.path.join(root, f))
            except OSError:
                pass
    STORAGE['data_mb'] = round(tot / 1e6, 1)
    # one file over 25 MiB stops the Cloudflare deployment of the whole site: flagged from 20 MB
    for root, _, files in os.walk(os.path.join(ROOT, 'data')):
        for f in files:
            fp = os.path.join(root, f)
            try:
                sz = os.path.getsize(fp)
            except OSError:
                continue
            if sz > 20e6:
                rel = os.path.relpath(fp, ROOT)
                add('storage', 'file:' + rel, f'{rel} is {sz / 1e6:.1f} MB (Cloudflare refuses files over 25 MiB)', 'flagged: split or compact the file',
                    f'{rel} pèse {fr_num(f"{sz / 1e6:.1f}")} Mo (Cloudflare refuse les fichiers de plus de 25 Mio)')
    if tot > 0.8 * 1e9:
        add('storage', 'data', f'Data folder {tot / 1e9:.2f} GB (GitHub advises under 1 GB per repository)', 'flagged: move history to R2',
            f'Dossier data {fr_num(f"{tot / 1e9:.2f}")} Go (GitHub conseille moins de 1 Go par dépôt)')
    r2 = os.environ.get('R2_BUCKET') and _r2_size()
    if r2:
        STORAGE['r2_gb'] = round(r2 / 1e9, 3)
        if r2 > 8e9:
            add('storage', 'r2', f'R2 bucket {r2 / 1e9:.2f} GB of the 10 GB free (billed beyond)', 'flagged: clean old files',
                f'Bucket R2 {fr_num(f"{r2 / 1e9:.2f}")} Go sur les 10 Go gratuits (facturé au-delà)')


def _check_activation(add):
    """mFRR activation prices"""
    # activation prices
    act = (load('data/history/fr_activation.json') or {}).get('days') or {}
    if act:
        for k in range(2, 61):
            d = (TODAY - timedelta(days=k)).isoformat()
            if d >= min(act) and not (act.get(d) or {}).get('mfrr'):
                add('activation', d, f'{d}: no mFRR activation price', 'auto: the daily job refetches 14 days', f'{fr_day(d)} : pas de prix d’activation mFRR')


def _runs(days):
    """consecutive dates grouped: [(first, last), …]"""
    out = []
    for d in sorted(days):
        if out and d == out[-1][1] + timedelta(days=1):
            out[-1][1] = d
        else:
            out.append([d, d])
    return out


def _check_flows(add):
    """cross-border physical flows, last 400 days (one issue per run of missing days)"""
    cache, miss = {}, []
    for k in range(2, 401):   # yesterday is still being completed by the day's runs
        d = TODAY - timedelta(days=k)
        if d < date(2020, 1, 1):
            break
        ym = d.strftime('%Y-%m')
        if ym not in cache:
            cache[ym] = (load(f'data/history/flows/{ym}.json') or {}).get('days') or {}
        if len(cache[ym].get(d.isoformat()) or {}) < 6:
            miss.append(d)
    for a, b in _runs(miss):
        span, span_fr = (a.isoformat(), fr_day(a)) if a == b else (f'{a.isoformat()} → {b.isoformat()}', f'{fr_day(a)} → {fr_day(b)}')
        add('flows', a.isoformat(), f'{span}: no cross-border flows', 'auto: the Energy-Charts job fetches missing days again',
            f'{span_fr} : pas d’échanges transfrontaliers')


def _check_batteries(add):
    """France grid batteries, last 60 days (the weekly backfill of scripts/fetch_bess_fleet.py fills them)"""
    cache, miss = {}, []
    for k in range(2, 61):
        d = TODAY - timedelta(days=k)
        ym = d.strftime('%Y-%m')
        if ym not in cache:
            cache[ym] = (load(f'data/history/bess_fleet/FR/{ym}.json') or {}).get('days') or {}
        if not cache[ym].get(d.isoformat()):
            miss.append(d)
    for a, b in _runs(miss):
        span, span_fr = (a.isoformat(), fr_day(a)) if a == b else (f'{a.isoformat()} → {b.isoformat()}', f'{fr_day(a)} → {fr_day(b)}')
        add('batteries', a.isoformat(), f'{span}: no France battery data', 'auto: the battery job (weekly full history)',
            f'{span_fr} : pas de données batteries France')


def checks():
    """every hole and disagreement, one function per kind of data (same order as before the split)"""
    out = []
    # what and repair in English, what_fr (written by each check) and repair_fr (REPAIR_FR) for the French page
    add = lambda dataset, key, what, repair, what_fr: out.append({'id': f'{dataset}:{key}', 'dataset': dataset, 'what': what, 'repair': repair,
                                                                  'what_fr': what_fr, 'repair_fr': REPAIR_FR.get(repair)})
    for check in (_check_daily_files, _check_rte, _check_commodities, _check_forwards, _check_drivers, _check_cr,
                  _check_price_second_source, _check_market_second_sources, _check_storage, _check_activation,
                  _check_flows, _check_batteries):
        check(add)
    return out


def main():
    prev = load('data/data_gaps.json') or {}
    known = {i['id']: i for i in prev.get('open', [])}
    now = NOW.isoformat(timespec='seconds')
    open_ = []
    for i in checks():
        p = known.pop(i['id'], None)
        i['since'] = p['since'] if p else now
        i['lastSeen'] = now
        open_.append(i)
    resolved = [dict(i, resolvedAt=now) for i in known.values()] + [r for r in prev.get('resolved', []) if r.get('resolvedAt', '') >= (NOW - timedelta(days=30)).isoformat()]
    open_.sort(key=lambda i: (i['dataset'], i['id']), reverse=False)
    json.dump({'updated': now, 'storage': STORAGE, 'open': open_, 'resolved': sorted(resolved, key=lambda r: r['resolvedAt'], reverse=True)[:300]},
              open(OUT, 'w'), ensure_ascii=False, indent=0)
    print(f'{len(open_)} open, {len(resolved)} resolved (30 days)')
    for i in open_[:40]:
        print(' ', i['dataset'], '·', i['what'])


if __name__ == '__main__':
    main()
