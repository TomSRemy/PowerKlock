# PowerKlock: rules for anyone changing the site (people or AI agents)

PowerKlock is a French and European power-market dashboard: a static site (vanilla JS, Chart.js) fed by GitHub
Actions jobs that write JSON into `data/`. These rules come from the owner; follow them on every change.

## Reader
- **The reader is the French power professional who is not a trader** (origination, PPA buyers and sellers, industrial
  energy managers, developers, consultants, specialised journalists; owner, 18 Dec. 2026): no need to explain spot, Cal
  or TTF, every text and chart says what changed and why. Beginners come through the site, never through the mails.
  It stays a personal project for fun and may go in every direction: new ideas are welcome, as long as each one
  reuses the same figures and the same daily reading (one writer) rather than telling the day again its own way.

## Before pushing
- **Run `scripts/check_before_push.sh`** before every push (or once per clone `git config core.hooksPath .githooks`:
  the pre-push hook runs it). It runs the fast "Site tests" checks in about 2 minutes (lint, JS syntax, calculations,
  site logic, same figures everywhere and page weight). The smoke test of every page in French and English (four
  parts side by side, about 5 minutes; `SMOKE_SHARD=k/4` runs one part) runs in "Site tests"; add `--full` to run it locally too, for a change that touches many pages.
  "Publish" only deploys code that passed Site tests: a red Site tests means nothing reaches the live site. When the
  merged code is the same as a branch that already passed, Publish does not run the tests a second time.
- **Urgent or small changes** (owner, 18 Dec. 2026: « tu push et tu testes après »): push to main, then start Publish
  with `urgent=true` (`gh api -X POST repos/TomSRemy/PowerKlock/actions/workflows/publish.yml/dispatches -f ref=main
  -F 'inputs[urgent]=true'`, or the Run workflow button): it deploys at once, without waiting for another publish, then runs
  the tests in the same job (a failure e-mails the owner: fix it at once). Only `tv/` changed: its own test, about 1 minute.
- After pushing, check that the commit's "Site tests" and "Publish" runs are green.
- Never skip, disable or loosen a test to get green: find the cause. An urgent publish moves the tests after the deploy; it never skips them.

## Language
- **Every visible text exists in French and English**: static labels, generated sentences, chart legends and axes,
  widgets, messages. French is the default. Write English in the code and add the French to `assets/i18n_fr.json`
  (templates with numbers in `assets/i18n_fr_tpl.json`), or branch with a fr/en helper in the script.
- The brand **PowerKlock** is never translated (mark split wordmarks `translate="no"`).
- Code that finds a button or tab by its English text breaks in French: compare with `pkEN(text)`.

## Data
- **Only useful sources that update automatically**: APIs, open-data portals (ODRÉ, ENTSO-E, RTE Data Portal,
  Energy-Charts, CRE open data, EEX…), or official files republished in the same form every year (parsed by a job
  each year). Official pages republished in the same form (CRE, ministry consultations…) may be read when they have
  no feed. A source is used when its licence or terms of use allow it (open licence such as
  Etalab 2.0 / CC BY, or terms permitting automated access); robots.txt matters only where the publisher's terms
  incorporate it (e.g. Google). Credit every source as its licence requires (owner, 12 Dec. 2026: the law decides,
  not robots.txt; no source is blocked for now, the risks are listed in the sources report: Google News, Yahoo,
  the forward-price cockpit).
  Paywalled press and sites that forbid automated collection (LinkedIn): titles, links and the page's public
  summary (its description) only, never the article's text. Exception: a LinkedIn post the owner sends from
  their phone, which opens the page while sharing (like a link preview), may give its public description; the server never opens LinkedIn. A site whose robots.txt
  refuses AI crawlers but lets other readers see its pages (AleaSoft): titles and links only, from its pages or sitemap,
  items marked `noai`, never given to an AI step (brief, newsletter, week's context, Ask, MCP). Press-search outlets get a
  trust level (official, press, state, activist, commercial, association, unverified: `config/news_sources.json` › vetting); every level shows a badge
  (« presse » and « officiel » too, since 4 Dec. 2026), and all but these and association are `noai` too; new outlets are sorted each morning by the brief task
  from name and address only (`data/news_vetting.json`), the owner's choice on the site (`news_vetting`) wins; only off-topic sites, forums and social networks are left out. Free only: no paid API.
- PowerKlock is **not commercial** for now (owner, 12 Dec. 2026). Open-Meteo's free API is for non-commercial use
  (CC BY 4.0: « Weather data by Open-Meteo.com » wherever its data is shown): when PowerKlock becomes commercial,
  Open-Meteo needs its commercial plan or a replacement (MET Norway).
- Every figure shown is traceable: the source is named under the chart, and Methodology describes the calculation.
- Dates are **delivery days in Paris time** (`data/history/daily/<D>.json` = prices for delivery day D). A 25-hour
  day keeps 96 quarter-hours in its series: use the published daily average (`avg`), never the mean of the series.
- A dated event (regulation, market, geopolitics, nuclear, grid, weather) goes into `data/events.json` only with a
  date checked against its source.
- When two sources disagree (PowerKlock vs RTE, EEX, CRE…), find and write down the cause before showing both.

- **When jobs run**: in `workers/scheduler/schedule.json` (a Cloudflare Worker starts them on time), never a GitHub
  `schedule:` (late by hours, often dropped). A job reading its slot uses `inputs.cron`. `tests/test_scheduler.py` checks it.

## Secrets
- No key, token or password in the repository, in a commit, in a log or in a chat. Secrets live in GitHub
  (Settings › Secrets › Actions) and jobs read them as `${{ secrets.NAME }}`.

## Design and layout
- **Mockup before any large change** (new page, redesign): show it, wait for the go.
- New pages follow Markets › Day-ahead: sticky bar `.pr-tabs-sticky > .pr-tabs-bar` (breadcrumb Section › Page, tabs,
  filters), then collapsible `.hist-section.hist-section-strong` sections, standard `.kpi-card`.
- Rising prices in red, falling in green, everywhere. Straight lines between data points (no smoothing that invents
  values). Charts side by side start at the same height; titles and units wrap, never cut.
- Every `.kpi-card` carries a comparison (previous period, last year, or national for a region) and takes its
  colour from `js/kpi-tone.js` (rise red, fall green, grey only when steady under 0.5 %); never a row of grey cards.
  A tool's result card (PPA pricer, Carbon, BESS, BOA, forecast) compares too: default scenario, national average,
  last year or market benchmark (owner, D3, 10 Dec. 2026).
- **Good / bad tone for physical quantities** (owner, D2, 10 Dec. 2026): a card in MW, %, CO₂… says which way is good
  with `data-good="up"` (renewables, nuclear availability, gas in store: rise green) or `data-good="down"` (CO₂,
  fossil, outages, consumption: rise red); prices keep rise red, fall green. One rule per card, never two on a page.
- A chart compares what matters to the reader (a region against the national figure, a day against the day before),
  never two unrelated series joined by lines.
- Explanations and sources under a chart stay short (one line: source and what is shown); anything longer (method,
  caveats, formulas) goes in a folded « Méthode et sources » block the reader can open.
  Exception: Home's mini-charts are teasers linking to full pages; one page-level source line (owner, 11 Dec. 2026).
- Mockups follow these same rules: build them inside the real beta page with the site's own classes and Chart.js,
  so nothing the owner has already asked for needs saying twice.
- **Prices in steps**: a price delivered over a time step (day-ahead quarter-hour or hour, intraday, imbalance) is drawn
  flat over its whole step (one price per step; joining the points invents prices in between). Physical quantities
  (generation, load, flows, weather) and series of one point per day or month keep straight lines. The chart system
  (`js/pk-chart-system.js`, pkSteps) applies it to lines in €/MWh on an axis finer than a day; opt out with `pkSteps: false`.
- Check small screens: 390, 1024, 1180 and 1280 px wide, no horizontal scroll.
- **Two marks, one rule** (owner, 7 Dec. 2026): the clock with its hand (`assets/logo-header-beta.png`, the wordmark)
  when PowerKlock presents itself (site header, newsletter, landing page, documents); the lightning « ! »
  (`assets/icon-192.png`, `logo-icon-yellow.png`) when PowerKlock warns the reader (alert e-mails, notifications) and
  wherever the clock is unreadable (favicon, app icon, phone header). Yellow is the brand colour.
- Shared dashboards (`#solo=`) contain no link back to the rest of the site.

## How to work
- Non-structural changes (layout, texts, charts): do them and push. Structural changes (data pipeline, storage,
  backend, removing a feature): propose first.
- A question asking for information gets an answer, not a site change.
- Site notes (the "Note" button) arrive in `data/site_notes.json`; answer each in `config/note_replies.json`.
- Commit messages say what changed for the reader of the site, in plain words.
- Group small changes into one push: each push to the site costs a test run of about 5 minutes.
