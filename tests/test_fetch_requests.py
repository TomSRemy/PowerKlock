"""The ENTSO-E requests of scripts/fetch_data.py (python3 tests/test_fetch_requests.py).
A fake ENTSO-E answers every request with a synthetic document (a few fail: 599 once, 599 always, 400). The whole
script runs twice in a temporary folder, one request at a time (ENTSOE_WORKERS=1) and eight at a time: the files it
writes and its log must be the same, each distinct request must be sent once (plus one retry when it failed with a
5xx), a 400 is not retried, and the requests stay spaced under the per-minute limit."""
import difflib
import contextlib, hashlib, io, json, os, runpy, shutil, sys, tempfile, threading, time
from datetime import datetime, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT = os.path.join(ROOT, 'scripts', 'fetch_data.py')
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
os.environ.setdefault('ENTSOE_TOKEN', 'test')
import requests  # noqa: E402

_real_sleep = time.sleep

NS_P = 'urn:iec62325.351:tc57wg16:451-3:publicationdocument:7:3'
NS_G = 'urn:iec62325.351:tc57wg16:451-6:generationloaddocument:3:0'


def _iso(s):
    return f'{s[:4]}-{s[4:6]}-{s[6:8]}T{s[8:10]}:{s[10:12]}Z'


def _num(*parts, lo=0, hi=100):
    h = int(hashlib.sha1('|'.join(map(str, parts)).encode()).hexdigest()[:8], 16)
    return lo + h % (hi - lo)


def _doc(p):
    t, a, b = p['documentType'], p['periodStart'], p['periodEnd']
    if t == 'A44':
        eic = p['in_Domain']
        if eic.endswith('A93C'):   # Malta: never published
            return ('<Acknowledgement_MarketDocument><Reason><code>999</code><text>No matching data found for Data item '
                    'ENERGY_PRICES</text></Reason></Acknowledgement_MarketDocument>')
        pts = ''.join(f'<Point><position>{i}</position><price.amount>{_num(eic, a, i, lo=-20, hi=300)}.5</price.amount></Point>'
                      for i in range(1, 97))
        return (f'<Publication_MarketDocument xmlns="{NS_P}"><TimeSeries><Period><timeInterval><start>{_iso(a)}</start>'
                f'<end>{_iso(b)}</end></timeInterval><resolution>PT15M</resolution>{pts}</Period></TimeSeries>'
                '</Publication_MarketDocument>')
    if t in ('A75', 'A69'):
        dom = p['in_Domain']
        ts = ''
        for psr in ('B19', 'B18', 'B16', 'B14', 'B04'):
            pts = ''.join(f'<Point><position>{i}</position><quantity>{_num(t, dom, psr, a, i, hi=5000)}</quantity></Point>'
                          for i in range(1, 97))
            ts += (f'<TimeSeries><MktPSRType><psrType>{psr}</psrType></MktPSRType><Period><timeInterval><start>{_iso(a)}'
                   f'</start><end>{_iso(b)}</end></timeInterval><resolution>PT15M</resolution>{pts}</Period></TimeSeries>')
        return f'<GL_MarketDocument xmlns="{NS_G}">{ts}</GL_MarketDocument>'
    if t in ('A65', 'A11'):
        dom = p.get('outBiddingZone_Domain') or p['in_Domain'] + p['out_Domain']
        res, n = ('PT15M', 96) if t == 'A65' else ('PT60M', 24)
        pts = ''.join(f'<Point><position>{i}</position><quantity>{_num(t, p.get("processType"), dom, a, i, hi=9000)}</quantity></Point>'
                      for i in range(1, n + 1))
        return (f'<GL_MarketDocument xmlns="{NS_G}"><time_Period.timeInterval><start>{_iso(a)}</start></time_Period.timeInterval>'
                f'<TimeSeries><Period><timeInterval><start>{_iso(a)}</start><end>{_iso(b)}</end></timeInterval>'
                f'<resolution>{res}</resolution>{pts}</Period></TimeSeries></GL_MarketDocument>')
    raise AssertionError(f'unexpected request {p}')


class _Resp:
    def __init__(self, url, status, text, headers=None):
        self.url, self.status_code, self.text, self.headers = url, status, text, headers or {}

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f'{self.status_code} Server Error: status code {self.status_code} for url: {self.url}',
                                     response=self)


class FakeEntsoe:
    """answers like ENTSO-E; counts each request; some fail (see _fail)"""

    def __init__(self, transient=True, delay=0.002, d1_only=None):
        self.calls, self.lock, self.transient, self.delay = {}, threading.Lock(), transient, delay
        self.d1_only = d1_only                           # EIC codes that have tomorrow's prices (None: all)
        self.d1 = (datetime.utcnow() + timedelta(days=1)).strftime('%Y%m%d') + '0000'
        self.d0 = (datetime.utcnow()).strftime('%Y%m%d') + '0000'
        self.dm1 = (datetime.utcnow() - timedelta(days=1)).strftime('%Y%m%d') + '0000'

    def _fail(self, p, n):
        dom = p.get('in_Domain', '') + p.get('out_Domain', '')
        if p['documentType'] == 'A44' and dom.startswith('10YCZ') and p['periodStart'] == self.dm1:
            return 599                                   # always down: the change on the previous day is left empty
        if p['documentType'] == 'A65' and p.get('processType') == 'A01' and p['outBiddingZone_Domain'].startswith('10YPL'):
            return 400                                   # a bad request: never retried
        if self.transient and n == 1 and (p['documentType'] == 'A11' or
                                          (p['documentType'] == 'A44' and dom.startswith('10YFR') and p['periodStart'] == self.d0)):
            return 599                                   # fails once, answers on the retry
        return None

    def get(self, url, params=None, timeout=None, **kw):
        if not url.startswith('https://web-api.tp.entsoe.eu/'):
            raise requests.ConnectionError('no network in tests')
        p = {k: v for k, v in params.items() if k != 'securityToken'}
        key = tuple(sorted(p.items()))
        with self.lock:
            n = self.calls[key] = self.calls.get(key, 0) + 1
        _real_sleep(self.delay)
        code = self._fail(p, n)
        if code:
            return _Resp(url, code, '')
        if (self.d1_only is not None and p['documentType'] == 'A44' and p['periodStart'] == self.d1
                and p['in_Domain'] not in self.d1_only):
            return _Resp(url, 200, '<Acknowledgement_MarketDocument><Reason><text>No matching data found</text>'
                                   '</Reason></Acknowledgement_MarketDocument>')
        return _Resp(url, 200, _doc(p))


def _seed(folder, d1_zones=()):
    """yesterday's daily file with a gap in France's prices (finalize fills it) and generation to refresh"""
    y = (datetime.utcnow() - timedelta(days=1)).strftime('%Y-%m-%d')
    hourly = [50.0] * 96
    hourly[40:44] = [None] * 4
    zones = {'FR': {'avg': 50.0, 'min': 50.0, 'max': 50.0, 'negH': 0, 'hourly': hourly},
             'DE_LU': {'avg': 60.0, 'min': 60.0, 'max': 60.0, 'negH': 0, 'hourly': [60.0] * 96}}
    os.makedirs(os.path.join(folder, 'data', 'history', 'daily'))
    with open(os.path.join(folder, 'data', 'history', 'daily', f'{y}.json'), 'w') as f:
        json.dump({'date': y, 'zones': zones, 'slotTz': 'Europe/Paris'}, f)
    if d1_zones:
        d1 = (datetime.utcnow() + timedelta(days=1)).strftime('%Y-%m-%d')
        old = {c: {'avg': 1.0, 'min': 1.0, 'max': 1.0, 'negH': 0, 'hourly': [1.0] * 96} for c in d1_zones}
        with open(os.path.join(folder, 'data', 'history', 'daily', f'{d1}.json'), 'w') as f:
            json.dump({'date': d1, 'zones': old, 'pricesOnly': True}, f)


def run_script(workers, fake, d1_zones=()):
    """the whole fetch_data.py in a fresh folder; returns ({path: content}, log)"""
    folder = tempfile.mkdtemp(prefix='pk-fetch-')
    cwd, env = os.getcwd(), os.environ.get('ENTSOE_WORKERS')
    saved = requests.get, requests.Session.get
    try:
        _seed(folder, d1_zones)
        os.chdir(folder)
        os.environ['ENTSOE_WORKERS'] = str(workers)
        requests.get = lambda url, **kw: fake.get(url, **kw)
        requests.Session.get = lambda self, url, **kw: fake.get(url, **kw)
        time.sleep = lambda s: _real_sleep(min(s, 0.001))   # the 0.2 s spacing and 2 s retry pause, shortened here
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            runpy.run_path(SCRIPT, run_name='__main__')
        files = {}
        for base, _, names in os.walk('data'):
            for n in names:
                with open(os.path.join(base, n)) as f:
                    files[os.path.join(base, n)] = f.read()
        return files, out.getvalue()
    finally:
        requests.get, requests.Session.get = saved
        time.sleep = _real_sleep
        os.chdir(cwd)
        if env is None:
            os.environ.pop('ENTSOE_WORKERS', None)
        else:
            os.environ['ENTSOE_WORKERS'] = env
        shutil.rmtree(folder, ignore_errors=True)


def _same_moment(fn):
    """run fn again when the UTC hour turned during it (the D+1 prices start at 11:00 UTC, dates at midnight)"""
    for _ in range(3):
        h = datetime.utcnow().strftime('%Y%m%d%H')
        r = fn()
        if datetime.utcnow().strftime('%Y%m%d%H') == h:
            return r
    raise AssertionError('the hour kept turning')


def _clean(files, log):
    stamp = None
    for line in log.splitlines():
        if line.startswith('PowerDesk fetch — '):
            stamp = line.split('— ')[1]
    files = {k: v.replace(stamp, 'TS') for k, v in files.items()}
    log = '\n'.join(line for line in log.replace(stamp, 'TS').splitlines() if not line.startswith('[entsoe]'))
    return files, log


def test_same_files_and_log():
    def both():
        f1, l1 = run_script(1, FakeEntsoe())
        fake8 = FakeEntsoe()
        f8, l8 = run_script(8, fake8)
        return f1, l1, f8, l8, fake8
    repo_months = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'history', 'monthly')
    snap = lambda: {n: open(os.path.join(repo_months, n), 'rb').read() for n in sorted(os.listdir(repo_months))} if os.path.isdir(repo_months) else {}
    before = snap()
    f1, l1, f8, l8, fake8 = _same_moment(both)
    # the run works in its own folder: the repository's monthly files are not touched (11 Dec. 2026: they were)
    assert snap() == before, 'a test run changed the repository monthly files'
    assert '[entsoe]' in l8 and 'retried' in l8
    f1, l1 = _clean(f1, l1)
    f8, l8 = _clean(f8, l8)
    assert sorted(f1) == sorted(f8), (sorted(f1), sorted(f8))
    for k in f1:
        assert f1[k] == f8[k], f'{k} differs between one and eight requests at a time'
    assert l1 == l8, 'the log differs between one and eight requests at a time:\n' + '\n'.join(   # the lines that differ, to find why
        difflib.unified_diff(l1.splitlines(), l8.splitlines(), 'one at a time', 'eight at a time', lineterm='', n=1))
    prices = json.loads(f8['data/prices.json'])['zones']
    fr = next(z for z in prices if z['code'] == 'FR')
    assert fr['vsYday'] is not None, 'France today failed once and must come back on the retry'
    cz = next(z for z in prices if z['code'] == 'CZ')
    assert cz['vsYday'] is None, 'Czechia previous day always fails'
    assert 'MT' not in {z['code'] for z in prices}
    # each distinct request sent once, twice when it failed with a 5xx the first time, never three times
    retried = {k for k, n in fake8.calls.items() if n == 2}
    assert max(fake8.calls.values()) <= 2, max(fake8.calls.values())
    assert all(dict(k)['documentType'] in ('A11', 'A44') for k in retried), retried
    pl_fc = [n for k, n in fake8.calls.items() if dict(k).get('processType') == 'A01'
             and dict(k).get('outBiddingZone_Domain', '').startswith('10YPL')]
    assert pl_fc == [1], f'a 400 is not retried: {pl_fc}'
    xb = [k for k in fake8.calls if dict(k)['documentType'] == 'A11']
    assert len(xb) == 34, f'17 borders, both directions, once each: {len(xb)}'
    print('ok same files and log, each request sent once')


def test_old_request_count():
    """without failures, the run sends far fewer requests than the 214 of the sequential version"""
    fake = FakeEntsoe(transient=False)
    _same_moment(lambda: run_script(8, fake))
    total = sum(fake.calls.values())
    assert total <= 175, total
    print(f'ok {total} requests a run')


@contextlib.contextmanager
def _afternoon():
    """the scripts see 15:00 UTC today (tomorrow's prices are read after 11:00)"""
    import datetime as dtm
    real = dtm.datetime

    class Afternoon(real):
        @classmethod
        def utcnow(cls):
            return real.utcnow().replace(hour=15)
    dtm.datetime = Afternoon
    try:
        yield
    finally:
        dtm.datetime = real


def test_next_day_merge():
    """a run that reads few zones for tomorrow adds them to what an earlier run saved; with no earlier file, it
    waits for 20 zones as before"""
    eic = {'FR': '10YFR-RTE------C', 'IT_NORD': '10Y1001A1001A73I'}
    d1 = (datetime.utcnow() + timedelta(days=1)).strftime('%Y-%m-%d')
    path = f'data/history/daily/{d1}.json'
    earlier = ['FR', 'DE_LU', 'BE', 'NL', 'ES', 'PT', 'AT', 'CH', 'CZ', 'SK', 'HU', 'RO', 'HR', 'SI', 'RS', 'GR',
               'BG', 'DK_W', 'DK_E', 'SE', 'NO_1']
    with _afternoon():
        files, log = _same_moment(lambda: run_script(8, FakeEntsoe(transient=False, d1_only=set(eic.values())), earlier))
        zones = json.loads(files[path])['zones']
        assert set(zones) == set(earlier) | {'IT_NORD'}, sorted(zones)
        assert zones['FR']['avg'] != 1.0, 'France read again this run'
        assert zones['DE_LU']['avg'] == 1.0, 'Germany kept from the earlier run'
        assert '[D+1] 2 zones read this run, 20 kept from an earlier run' in log, log[-400:]
        files, log = _same_moment(lambda: run_script(8, FakeEntsoe(transient=False, d1_only=set(eic.values()))))
        assert path not in files and '[D+1] only 2 zones published yet' in log
    print('ok tomorrow: late zones added to the earlier file, 20 zones needed for a first file')


def test_rate_and_breaker():
    import importlib.util
    spec = importlib.util.spec_from_file_location('fd_rate', SCRIPT)
    fd = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(fd)
    fd.MAX_PER_MIN = 3000                             # one request every 20 ms
    fd.RETRY_PAUSE = 0
    starts, lock = [], threading.Lock()

    def once(p):
        with lock:
            starts.append(time.monotonic())
        return 'ok'
    fd._once = once
    fd.WORKERS = 8
    fd.prefetch([{'documentType': 'A44', 'n': str(i)} for i in range(25)])
    for i in range(25):
        assert fd.fetch({'documentType': 'A44', 'n': str(i)}) == 'ok'
    starts.sort()
    span = starts[-1] - starts[0]                     # 24 gaps of 20 ms at least (a sleep can run late, never early)
    assert span >= 24 * 0.020 * 0.95, f'25 requests in {span:.3f} s: closer than the limit allows'

    # ENTSO-E answering nothing but errors: after ten failures in a row, no more retries
    calls = []

    def down(p):
        calls.append(p)
        r = _Resp('u', 599, '')
        r.raise_for_status()
    fd._once = down
    for i in range(15):
        try:
            fd.fetch({'documentType': 'A11', 'n': str(i)})
        except requests.HTTPError:
            pass
    assert len(calls) < 30, f'{len(calls)} calls: retries went on while ENTSO-E was down'
    assert len(calls) >= 15
    print(f'ok 25 requests in {span:.2f} s, {len(calls)} calls for 15 requests while down')


if __name__ == '__main__':
    test_rate_and_breaker()
    test_same_files_and_log()
    test_old_request_count()
    test_next_day_merge()
    print('all fetch request tests passed')
