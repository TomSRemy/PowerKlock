// protected-data.js · the market-data files that hold third-party market prices (forward and futures closes of power,
// gas, carbon, coal and oil, read by scripts/fetch_fr_market.py and scripts/fetch_commodities.py, and the monthly copy of
// the forward curve by scripts/build_forward_monthly.py). They may be under the data provider's licence, so the site
// only serves them to a signed-in, approved account: worker.js checks the visitor's Supabase session before answering
// them, and js/net.js adds the signed-in user's token to the site's own requests for them.
// Indicators computed from these prices (spreads, PPA benchmark, BESS index, M0 forecast, market digest…) stay public.
// One list for both: worker.js imports this file, index.html loads it before js/net.js. The same files are left out of
// the static assets (.assetsignore), so only the Worker can answer them. An entry ending in * is a prefix.
globalThis.PK_PROTECTED_DATA = Object.freeze([
  'data/fr_market.json',                      // forward closes of the day (FR, DE, NL, UK: months to Cal+3), fetch_fr_market.py
  'data/history/fr_market/*',                 // one snapshot of those closes per day
  'data/history/fr_market_series.json',       // their daily history by tenor
  'data/history/fr_market_calchain.json',     // calendar-year contracts, each with its whole life
  'data/history/fr_market_contracts*',        // every dated contract (month, quarter, season, year), all countries and _FR/_DE/_NL/_UK
  'data/history/fr_market_rolling.json',      // the provider's rolling M+1 … Q+4 series
  'data/commodities.json',                    // TTF, PEG, THE, NBP, JKM, EUA, API2 coal, Brent, FX closes, fetch_commodities.py
  'data/history/commodities_series.json',     // their daily history
  'data/history/ttf_contracts.json',          // every dated TTF contract
  'data/history/fr_forward_monthly.json',     // the forward curve month by month (closes spread over months), build_forward_monthly.py
]);
// 'data/history/x.json' or '/data/history/x.json' (query string ignored) → true when it is one of the files above
globalThis.pkProtectedData = function (path) {
  const p = String(path || '').split(/[?#]/)[0].replace(/\/{2,}/g, '/').replace(/^\//, '');
  return globalThis.PK_PROTECTED_DATA.some(e => e.endsWith('*') ? p.startsWith(e.slice(0, -1)) : p === e);
};
