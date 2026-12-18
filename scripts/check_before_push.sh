#!/usr/bin/env bash
# The fast checks of the "Site tests" workflow (about 2 minutes): lint, JS syntax, calculations, site logic, same
# figures everywhere. The browser smoke test of every page (about 10 minutes) runs in "Site tests", which blocks
# "Publish" if it fails; add --full to run it here too. Run before every push (the pre-push hook in .githooks does it):
#   git config core.hooksPath .githooks
# Data-only pushes (data/ alone) and the discussion branch (docs/discussion/ alone) skip the browser tests.
set -eo pipefail   # a failing test fails the script even when its output is piped
cd "$(git rev-parse --show-toplevel)"
# the code that passed last time (everything but data/): a push that only adds the bots' data commits on top
# (git pull --rebase) does not run the 10 minutes again
sig=$( { git ls-tree -r HEAD | grep -v "	data/"; git diff HEAD -- . ':!data' ; } | sha1sum | cut -c1-40)
stamp="$(git rev-parse --git-dir)/pk-last-check"
if [ -f "$stamp" ] && [ "$(cat "$stamp")" = "$sig" ]; then echo "✓ same code as the last full check that passed: safe to push"; exit 0; fi
changed=$(git diff --name-only origin/main...HEAD 2>/dev/null; git diff --name-only; git diff --name-only --cached)
# only the office TV screen (tv/) changed: its own test, about 1 minute (owner, 18 Dec. 2026); Publish does the same
if [ -n "$changed" ] && ! echo "$changed" | grep -qvE '^tv/'; then echo "▸ Office TV screen only"; python3 tests/test_tv.py | tail -1 || exit 1; echo "$sig" > "$stamp"; echo "✓ TV check passes: safe to push"; exit 0; fi
echo "▸ Python lint";        ruff check scripts tests warehouse
if command -v node >/dev/null; then
  echo "▸ JavaScript syntax (node)"; for f in js/*.js js/*/*.js; do case "$f" in js/vendor/*) continue;; esac; node --check "$f"; done
  echo "▸ Workers syntax (ES modules, as Cloudflare builds them)"; for f in workers/*/index.js; do node --input-type=module --check < "$f" || { echo "$f"; exit 1; }; done
else
  echo "▸ JavaScript syntax (browser)"; python3 tests/js_syntax.py
fi
# `|| exit 1`: set -e does not stop on a failure inside an && list (only on its last command), so a failing
# calculation test let this script end with "safe to push" (seen 3 Dec. 2026)
echo "▸ Calculations";       { python3 tests/test_calculations.py | grep FAIL || true; } && python3 tests/test_calculations.py >/dev/null && python3 tests/test_prices_dst.py >/dev/null && python3 tests/test_monthly_daily.py | tail -1 && python3 tests/test_fetch_requests.py 2>/dev/null | tail -1 && python3 tests/test_bess_optim.py >/dev/null && python3 tests/test_genmix_years.py | tail -1 && python3 tests/test_fwd_same_value.py | tail -1 && python3 tests/test_scheduler.py | tail -1 && python3 tests/test_site_worker.py | tail -1 && python3 tests/test_news_sources.py | tail -1 && python3 tests/test_news_repeats.py | tail -1 && python3 tests/test_news_countries.py | tail -1 && python3 tests/test_news_groups.py | tail -1 && python3 tests/test_reserves_afrr.py | tail -1 && python3 tests/test_auction_calendar.py | tail -1 && python3 tests/test_price_events.py | tail -1 && python3 tests/test_watch_report.py | tail -1 && python3 tests/test_news_alt.py | tail -1 && python3 tests/test_sources.py | tail -1 && python3 tests/test_ida.py | tail -1 || exit 1
echo "▸ Newsletter rules, market conventions"; python3 tests/test_newsletter.py | tail -1 && python3 tests/test_market_conv.py | tail -1 && python3 tests/test_norway_gas.py | tail -1 || exit 1
if [ -n "$changed" ] && ! echo "$changed" | grep -qvE '^(data/|docs/discussion/)'; then echo "data or discussion only: browser tests skipped"; exit 0; fi
echo "▸ Site logic";         python3 tests/test_site_logic.py | tail -1 && python3 tests/test_beta_parity.py | tail -1 && python3 tests/test_ppa_frozen.py | tail -1 && python3 tests/test_style_rules.py | tail -1 && python3 tests/test_mail_darkmode.py | tail -1 || exit 1
echo "▸ Phone app: the light data file draws the same screens"; python3 tests/test_app_json.py | tail -1 || exit 1
echo "▸ Same figures everywhere, page weight"; python3 tests/test_consistency.py | tail -1
if [ "$1" = "--full" ]; then echo "▸ Office TV screen"; python3 tests/test_tv.py | tail -1; echo "▸ Smoke tests (about 10 minutes)"; python3 tests/smoke.py | tail -3; else echo "▸ Smoke tests: left to Site tests (scripts/check_before_push.sh --full to run them here)"; fi
echo "$sig" > "$stamp"
echo "✓ fast checks pass: safe to push (Site tests runs the smoke test)"
