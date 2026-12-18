#!/usr/bin/env bash
# The tests Publish runs before moving the site (or right after, for an urgent publish).
# TVONLY=yes: only tv/ changed, the TV screen's own test.
set -eo pipefail
if [ "$TVONLY" = "yes" ]; then
  pip install -q playwright==1.48.0
  python -m playwright install chromium || { sudo rm -f /etc/apt/sources.list.d/microsoft*.list /etc/apt/sources.list.d/microsoft*.sources || true; python -m playwright install --with-deps chromium; }
  python tests/test_tv.py; exit 0
fi
pip install -q playwright==1.48.0 requests==2.33.1 ruff==0.17.2
# the runner image lists Microsoft's package source, which sometimes answers 403 and stops apt (and so the
# browser install) although the site needs nothing from it (11 Dec. 2026): left out before installing
sudo rm -f /etc/apt/sources.list.d/microsoft*.list /etc/apt/sources.list.d/microsoft*.sources || true
python -m playwright install --with-deps chromium
ruff check scripts tests warehouse
for f in js/*.js js/*/*.js; do case "$f" in js/vendor/*) continue;; esac; node --check "$f" || exit 1; done
python tests/test_calculations.py
python tests/test_prices_dst.py
python tests/test_monthly_daily.py
python tests/test_fetch_requests.py
python tests/test_site_worker.py
python tests/test_site_logic.py
python tests/test_ppa_frozen.py
python tests/test_consistency.py
python tests/test_style_rules.py
python tests/test_mail_darkmode.py
python tests/smoke.py
