# Newsletter brief: written by Claude every morning

A scheduled Claude task (claude.ai, the owner's account) writes `data/newsletter_brief.json` every day at 05:47 Paris,
before the newsletter (07:00). The owner asked for it on 25 Nov. 2026: the free models of the site write vague French and
wrong causes. It is « Le point du matin » of the newsletter: `daily` for 7 O'Klock, `weekly` for PowerBrunch on Monday
(scripts/news_letter.py › claude_brief). Since 10 Dec. 2026 the brief is also the site's reference reading of the day:
since 12 Dec. 2026 it is the only written analysis of the site: the Expert view's context, the app's « Pourquoi ça bouge »,
the TV and the reel show its topics word for word (data/market_digest.json, built without AI by scripts/market_digest.py).

## The order of the morning, never changed (the owner, 7 Dec. 2026: « règle ce qui n'a pas fonctionné »)
7 Dec. 2026 the web searches ran after the brief was published, and an article chosen at 05:50 had left the feed at
06:00. Each morning, in this order, without skipping a step:
1. update the prices (below) and run `python3 scripts/brief_events.py`;
2. read the files, the Expert view and the news;
3. **run the web searches** (« A web search just before writing »): before writing a single sentence;
4. write the brief, then **proofread it** with `python3 scripts/brief_check.py` (figures against the day's data, length,
   repetition, a fact of the day, causes, what it changes ahead), correct what it points out and run it again; it
   never blocks (the owner, 18 Dec. 2026: « relecture puis correction, mais pas de blocage : le pire, c'est de ne pas
   envoyer la newsletter »): whatever remains, commit and push before 06:55 and list the remaining points in the final
   message. Each new remark from the owner on the brief becomes a check in that script, so it serves every day;
5. check that the newsletter finds every article chosen, on a fresh pull:
   `git pull -q --rebase origin main && python3 -I -c "import sys,json; sys.path.insert(0,'scripts'); import news_letter as n; it=[i for i in json.load(open('data/news.json'))['items'] if not i.get('noai')]; b=json.load(open('data/newsletter_brief.json')); print(len(n.claude_articles(b['asof'],False,it)), len(b['articles']))"`
   (on Monday also with `True` and `articles_week`); when a number is short, replace the missing article and push again;
6. sort the new outlets, then the final message (with the proofreading points left uncorrected, if any).

## First: update the site's prices (the owner, 1 Dec. 2026)
Before reading any file, start the price collection and wait for it, so the text uses the latest closes (the CO₂ and
Brent closes of the evening often arrive overnight):
```
gh api -X POST repos/TomSRemy/PowerKlock/actions/workflows/fetch_fr_market.yml/dispatches -f ref=main
sleep 10; id=$(gh api "repos/TomSRemy/PowerKlock/actions/workflows/fetch_fr_market.yml/runs?per_page=1" --jq '.workflow_runs[0].id')
until s=$(gh api repos/TomSRemy/PowerKlock/actions/runs/$id --jq '.status'); [ "$s" = completed ]; do sleep 15; done
git fetch origin main && git checkout -B main origin/main
```
It takes about three minutes. If it fails or runs beyond 10 minutes, carry on with the files as they are and say it in
the final message.

## What to read (branch `main` of TomSRemy/PowerKlock)
- `data/newsletter_brief.json`: yesterday's text (do not repeat it).
- `data/market_digest.json`: yesterday's context is your own brief; its week-ahead bubbles are computed from the 7-day price moves.
- `data/history/daily/<today>.json` and `<yesterday>.json`: spot of every zone (`zones.<Z>.avg`, never the mean of the series).
- `data/history/summary_fr.json`: French spot by day (`zones.FR`, `d`, `avg`).
- `data/history/commodities_series.json`: `series.ttf`, `agsi` (EU gas storage %), `eua`, `brent`, `fr_nuc_avail` and
  `fr_nuc_avail_fc` (MW: available and the operator's forecast).
- `data/history/fr_market_calchain.json`: `FR.years` (Cal prices by day).
- `data/history/fr_forward_monthly.json`: month-ahead forwards.
- `data/weather_outlook.json`: `countries.FR.series` temp / wind / solar, `mean` against `normal`, by day.
- `data/news.json`: the news of the last days (titles and summaries), for regulation and geopolitics. Leave out every item marked `"noai": true` (an outlet whose robots.txt refuses AI use, such as AleaSoft): never read, cite or choose it.
- `data/newsletter.json` › `markets`: the tiles of the day.

## Forward closes (1 Dec. 2026)
The forwards (`fr_market_calchain.json`, `fr_forward_monthly.json`) and the commodity closes are collected again at 20:00
and 22:00 Paris, so at 05:47 the latest close is normally yesterday's (on Monday, Friday's). Check its date in the file
and give the day in the text (« à la clôture d'hier », « à la clôture de vendredi »). When the source had not published it
by 22:00, the latest close is older: still use it, with its day, and never report it as a missing figure.

## A web search just before writing, every morning (the owner, 1 Dec. 2026)
Never skipped, even when the site's news look complete: after reading the files and just before writing the text, run
at least these searches (standard mode, the last 24 hours, extended mode when a result is thin or dated):
1. « European gas prices TTF » and « prix électricité France » for what moved the markets yesterday and overnight;
2. the geopolitics that move gas, oil or power (Hormuz, Red Sea, Russia and Ukraine, Norway, LNG, sanctions);
3. French power news of the day: EDF's fleet and outages, RTE, the CRE, the government.
Use only facts dated and given by two reputable outlets; the figures stay the site's. In the final message, list the
searches run and what they added to the text (or « rien de nouveau »).

## Nuclear availability estimated (1 Dec. 2026)
`commodities_series.json` › `fr_nuc_avail` may end with estimated days (`estimated_from`: the feed stopped publishing
the actual availability; the site estimates it from the declared reactor outages). For those days write « environ X GW
d'après les arrêts déclarés », never as an observed figure.

## Price events: run the events script before writing (the owner, 4 Dec. 2026: « ce type d'événement est à identifier »)
After the price update, run `python3 scripts/brief_events.py` (yesterday and today). It prints, from the site's files:
the rank of the French daily average in its year, the dearest and cheapest quarter-hours with their time, the hours when
France has the same price as a neighbour and the widest gaps, and at the dearest quarter-hour the French load, exports
and output by source. Its last lines give the reference points over the whole history (since 2015): the rank of the
dearest quarter-hour in its year and the last day with a dearer one, the last day with as many quarter-hours above
500 €/MWh, and the last « peak coupling » of similar size. Use them for the « depuis » of the text (« le quart d'heure le
plus cher depuis le 30 août 2022 »); before Oct. 2025 the files hold hourly prices, so say « prix horaire » for a date
before then. `--year 2026` lists every day, the ten dearest quarter-hours and every peak coupling of the year.
Read it before writing and tell the events it shows, with the mechanism the figures give:
- a yearly high or low leads the text (see « Records first »);
- a peak France takes from a neighbour: France has the same price as Germany or Belgium only in the hours of its peak
  while it stays far cheaper the rest of the day, its exports and load at that time say why (3 Dec. 2026: 851 €/MWh at
  19:00, the German price, with load at 68 GW, every French source at its ceiling and exports falling; the rest of the
  day the links were full and France stayed near 400 €/MWh). Write « la France a pris le prix allemand » with the hours;
  « les liaisons étaient saturées » only when the flows or the exports show it;
- the opposite, France decoupled and far cheaper or dearer than all its neighbours, is an event too;
- quarter-hours above 500 €/MWh or at zero and below: give their number and hours when they are unusual.
- imbalance prices (the line « imbalance prices » of the script, ENTSO-E A85): a peak above 1 000 €/MWh or a low under
  −500 €/MWh is an event (7 Dec. 2026: first published at 8 186 €/MWh at 15:15, revised by ENTSO-E to 4 711 €/MWh on 10–12 Dec., still the
  series' highest; missed by the brief). ENTSO-E revises these prices for several days: give them as provisional
  (« prix provisoire ») until a week has passed. Say what it means: the price RTE paid for the last balancing
  offers activated (aFRR at the top of its offer curve), with the conditions of that hour (load, wind, exchanges).
- explain every event with articles, or say none does (the owner, 4 Dec. 2026: « il faut trouver des articles qui
  expliquent ou au moins le dire »): look in `data/news.json` and on the web for articles on that event; put the ones
  that explain it in `links` (« À lire ») and add their outlet or search to the watch when it was missing. When no
  article explains the mechanism the figures show, write it in the text: « Aucun article n'explique encore ce mécanisme »,
  with what the press says instead (4 Dec. 2026: Montel and Bloomberg gave wind and cold, not France taking the German
  price). The explanation also goes on the site's copy (`daily`), as its own topic right after the record.

## Every thing noticed is backed by articles, or said to have none (the owner, 8 Dec. 2026: « quand tu remarques un truc, essaie de trouver des articles qui le justifient »)
Whatever the brief notices in the figures (a price or imbalance record, a decoupling, a demand peak, an outage, a gas
or curve move, a nuclear change), search `data/news.json` then the web for articles that explain or confirm it, before
writing it. Write the cause they give when two reputable outlets agree; put the best one in `links` (« À lire »); add the
missing outlet or search to the watch (« The watch learns every morning »). When none is found, the figure stays, with
« aucun article ne l'explique encore » and the mechanism the data show. List in the final message what was noticed and
which articles back it.

## When the site has no news on a subject: search the web (the owner, 27 Nov. 2026)
The site's news (`data/news.json`) misses subjects, geopolitics above all (27 Nov. 2026: the Strait of Hormuz attacks
were in the Expert view, from the e-mailed market notes, but in none of the site's news). Search the web every morning:
- always: the geopolitics that move gas, oil or power (Hormuz, Red Sea, Russia and Ukraine, Norway, LNG, sanctions),
  for the last 48 hours;
- each time the Expert view, a price move or a market note names an event that `data/news.json` does not have;
- for a cause the figures alone do not give (a gas jump, an outage, a regulation date).
Keep a fact only when two reputable outlets (press agencies, the business press, an official body) give it, and with
its date. Web figures never replace the site's: prices, forwards, storage and nuclear come from the files above; when the
web gives another level, keep the site's and leave the web's out (say it in your final message). Name no source in the
brief; the web is never used for `articles`, which stay chosen in `data/news.json`. In the final message, list the
subjects found only on the web: the owner adds the searches the news job lacks.

## The Expert view feeds the brief (the owner, 25 Nov. 2026)
Today › Expert is the first source of the brief, not only a check: start from what it shows the same morning (its
computed sentences, its market context, its week-ahead calls), keep its readings, and add what the newsletter brings:
why it moves, what changed since yesterday, how the market reads it. The other files below complete it.

## Never against the Expert view
The newsletter and Today › Expert are read by the same people: the brief never says the opposite of what the Expert
view shows the same morning. Before writing, read what it shows:
- its computed sentences, the same as the site's (spot, Cal against gas alone, weather, nuclear, gas, carbon):
  `python3 -I -c "import sys; sys.path.insert(0, 'scripts'); import news_letter as n; print(n.expert_brief('<today>'))"`
  from the repository's root (with a clone; with the GitHub tools only, compute them from the same files);
- its week-ahead bubbles in `data/market_digest.json` (`outlook`: tone up / down / flat, computed from the 7-day move
  of the next Cal, TTF, Brent and EUA, ±1 %); its `context` is yesterday's brief and the 17:30 « Depuis ce matin » line.
Then check each sentence of the brief against them: same direction for each market (a market shown rising is not
« en baisse »), same cause where the Expert view gives one (if it says « nucléaire et demande détendus » on the Cal,
do not write that demand drives the Cal up). When the figures disagree with an Expert sentence, leave that point out
rather than contradict it, and say why in your final message so the owner can fix the site. Say the horizon of a move
(« sur la veille », « depuis trois jours », « sur la semaine »): the Expert view's « stable sur la semaine » compares two
7-day averages, and a three-day rise inside it is not a contradiction once the horizon is written.

## Site conventions (the owner, 10 Dec. 2026: one reading of the day, the same reasoning everywhere)
The brief's `daily` is the only written reading of the day (the owner, 12 Dec. 2026: « un seul rédacteur »).
scripts/market_digest.py (06:30 and 16:30 UTC, every day) copies its topics word for word into the site's context and
gives each an arrow computed from its text (scripts/market_conv.py › topic_tone: the net effect of the causes, the one
after « malgré » counting less); in the afternoon it adds a computed « Depuis ce matin » line (next day's day-ahead, TTF,
nuclear), no AI. So the arrow is right only if the causes are plain: a topic that weighs a down cause against an up one
writes « malgré » before the minor one (« Le vent revient dimanche, mais faiblit du 14 au 16 malgré la douceur »). Write so that each topic's cause is plain, with these conventions
(scripts/market_conv.py and js/pk-market-conv.js hold them):
- gas plant cost = TTF / 0.4913 + 0.411 × EUA, in €/MWh (the market's clean spark convention); no other formula;
- effect sign of each cause: more nuclear, wind, solar, hydro or imports → prices down; cold, higher load, dearer gas or
  CO₂ → up; a topic mixing a down cause and an up cause says « malgré » before the minor one and takes the net sign;
- nuclear: the signal is the available fleet against the operator's forecast (below the forecast supports prices);
- « stable », « hausse », « baisse » say what they are measured against (« sur la journée », « sur la semaine »);
- units in full: €/MWh, €/t, GW, $/b, never a bare « € » for a price.

## What to write
`{"asof": "<today, Paris>", "written": "<ISO time>", "daily": [...], "weekly": [...], "history": [...], "articles": [...], "articles_week": [...], "links": [...], "links_week": [...], "parliament": [...]}` (`parliament` optional: see « Au Parlement » below), each item
`{"topic", "topic_en", "text", "text_en"}`; `history` keeps the `daily` of the last 10 days (`{"asof", "daily"}`, newest
first): add yesterday's, drop the oldest.

- `daily`: a market analyst's reading (the owner, 27 Nov. 2026): what moved, which driver moved it (weather, wind,
  nuclear, gas, carbon, a neighbour, a regulation), whether the curve confirms it (spot against month-ahead and Cal, the
  shape of the curve) and what comes next. One line of reasoning from the first sentence to the last; no advice to a
  buyer or a producer (« pour un acheteur… », « se couvrir coûte… »): the reader draws it. The tiles and charts already give the figures: a number only to support an explanation. As many topics
  as the day has important changes, each with its fact, its cause when known and what it changes, with no word limit
  (see « Coverage before length »). The newsletter shows the daily as **one flowing text,
  without the topic names** (the owner, 25 Nov. 2026): write each topic's text so that it follows from the one before,
  as a single paragraph read from start to end; `topic` stays in the file for the order only. This is a guide, not a cap: good French comes first. A
  slightly longer text in full, natural sentences is better than a short one cut down into notes or broken French
  (the owner, 25 Nov. 2026). Cut a topic rather than squeeze the sentences.
- `weekly`: rewrite it on Monday: the week before, complete and longer (prices, weather, nuclear, gas, forwards,
  regulation, geopolitics, 2 to 4 sentences each, about 250 to 350 words, longer if the week needs it), with what it means for the weeks ahead. From
  one week to the next it may repeat a situation that lasts, saying so (« la situation reste la même : … », « le froid
  dure pour la troisième semaine »). The other days keep the file's.
- On Monday also write PowerBrunch's top (the owner's mockup v4, 25 Nov. 2026): `week_title` (the week in one sentence,
  a headline of 8 to 14 words, e.g. « Le spot a fondu de moitié, mais l'hiver revient dès ce lundi »), `week_text` (one or
  two sentences under it), and `week_keys`: three `{"bold", "text"}`, the three things to remember of the week, `bold` a
  few words that say it (« Le spot divisé par deux »), `text` one sentence with the figure or the date.
- On Monday also write `brunch`: PowerBrunch v2, the week's market analysis like the desks' notes (the owner's mockup,
  27 Nov. 2026; scripts/news_letter.py › build_brunch, scripts/morning_mail.py › brunch_v2). Readers are buyers,
  producers and decision makers, not traders: analysis first, figures only to support it (the tables are computed by
  the site). Style « naturel pro »: clear professional French, full sentences, no slang, no filler; every price with its
  unit: €/MWh for power and gas (spot and forwards alike, never « 114 € »), €/t for CO₂, $/b for Brent, GW for
  capacity. Schema (French only):
  `{"title": "<the week in one headline, 8 to 16 words>", "lead": ["<what happened and why>", "<the turn of the week>",
  "<À retenir : what it means>"], "sections": [{"key": "price_build", "kicker": "Ce qui a fait le prix", "title": "...",
  "text": ["<2 paragraphs from the fundamentals, see « Fondamentaux » below>"], "chart": null}, {"key": "power", "kicker": "Électricité France", "title": "...",
  "text": ["<1 or 2 paragraphs>"], "chart": "<a catalogue id or null>"}, {"key": "forwards_gas", "kicker": "Terme et gaz", ...},
  {"key": "co2_oil", "kicker": "CO₂ et pétrole", ...}], "desks": {"title": "...", "theses": [{"desk": "Opéra Énergie",
  "date": "YYYY-MM-DD", "lean": "up|down|flat", "text": "<its thesis in one sentence, in our words>"}], "reading":
  "<our reading of the desks against the week>"}, "marks": {"title": "<where prices stand>", "text": ["<1 paragraph:
  the year-ahead contracts and gas against their three-month range and a year ago>"], "up": "<what would push prices up
  (facts and dates)>", "down": "<what would push them down>"}, "watch": [{"label":
  "<a day or a subject>", "text": "..."}], "facts": [{"label": "...", "text": "..."}], "scenarios": [{"label": "<the
  scenario in a few words>", "text": "<what would happen and its order of magnitude in €/MWh>"}]}` (3 facts, 2 to 4
  watch items, 2 or 3 scenarios). The dossier of the month is not in this schema: it has its own file (see below).
  - Charts: read `data/brunch_charts.json` (the catalogue: id and what each shows) and `data/brunch_charts_used.json`
    (the ids of the last editions). Give 2 or 3 sections a chart that shows what their text talks about: a text about
    the wind gets `spot_wind`, about nuclear `spot_nuclear` or `nuc_avail`, about the forwards and gas `cal_gas`, about
    neighbours `spot_zones`, about carbon `eua`, about negative hours `neg_hours`… Change charts from week to week to
    show the breadth of the site: not last week's ids unless they are the week's subject. A chart id only from the catalogue.
  - Desks: read `data/desk_views.json` (each desk's latest note: date, link, section headlines, the lean of its words).
    Name the desks (ENGIE, Opéra Énergie, TotalEnergies, ElCom, Axpo); give each thesis in one sentence of our own words,
    never the note's sentences; `lean` is the desk's expected direction for power or gas. In `reading`, say by name which
    desks' reading the week bore out and which argument stays open (the owner, 27 Nov. 2026: « la baisse a donné raison à
    TotalEnergies et ENGIE ; le rebond de vendredi rappelle l'argument d'Opéra et d'Axpo »): factual and neutral, never
    « raté », « s'est trompé » or a score.
  - Look ahead (the owner, 29 Nov. 2026: « on parle du passé mais on se projette peu dans l'avenir »): at least half of
    the analysis is about the weeks ahead. The lead's second paragraph and the second paragraph of each section say what
    comes next, with dates: the weather outlook (`data/weather_outlook.json`, temperature and wind against normal, day by
    day), the operator's nuclear forecast against today's availability, the shape of the curve (months M+1 to M+3 in
    `data/history/fr_forward_monthly.json`: which month the market prices highest), gas storage, dated events
    (`data/events.json`, OPEC+, a vote, a tender, a rule that starts). `watch` lists only future dates or subjects.
  - Titles (the owner, 29 Nov. 2026: « drôles de titres »): a factual headline that says what happens or will happen,
    with a date or a figure when it helps (« Décembre : un répit jusqu'au 4, puis le froid revient avec un vent faible »,
    « Le marché place le pic de l'hiver en janvier »). No wordplay, no personified market (« une courbe qui n'y croit
    pas »), no « réagit », « se raffermit » or other press clichés.
  - No repeats: a figure or an idea is given once in the whole edition. The lead says the week and the turn ahead in a
    few figures; the sections add their own details; `facts` and `week_keys` use figures not already in the text;
    `weekly` and `week_title` are written for the other format, so they may share the subject but not the sentences.
  - Desks and PowerKlock look ahead (the owner, 29 Nov. 2026: « des analyses pour la semaine à venir, des desks et de
    PowerKlock »): `desks.title` speaks of the weeks ahead (« Ce qu'attendent les desks pour décembre »); each thesis says
    what the desk expects next, in our words, from its headlines and its `lean` (never the note's text), with the date of
    its note; `desks.reading` opens with one sentence on what the past week bore out, then gives PowerKlock's own reading
    of the week ahead: the expected direction for spot, forwards and gas, the two or three facts it rests on (weather by
    date, nuclear forecast, storage, curve), and what would prove it wrong. A reading of the market, never a
    recommendation.
  - A risk is said in full (the owner, 29 Nov. 2026: « Ormuz reste le risque, c'est pas très clair »): what could happen,
    through which channel, on which market, in which direction (« une attaque contre des méthaniers réduirait les
    livraisons de GNL vers l'Europe et ferait monter le gaz, donc l'électricité les jours où les centrales au gaz fixent le
    prix »). Never a risk named without its mechanism.
  - Figures: every figure from the site's files (as for the daily); the week is Monday to Sunday before the edition.
  - `marks` (« Repères pour décider », the owner, 27 Nov. 2026: help readers decide without telling them what to do):
    the site draws each contract's three-month range (`week_figures` › ranges in scripts/news_letter.py: last, min, max,
    average, a year ago; compute the same from the files); your text reads them (« aux trois quarts de sa fourchette »,
    « deux fois son niveau d'il y a un an ») and `up` / `down` name the concrete drivers that would move prices (weather,
    reactors, storage, LNG, dates), never a recommendation.
  - No advice to the reader (the owner, 27 Nov. 2026: « intrusif »): never « vous devriez », « étalez vos achats », no
    buyers' or producers' box. When the week has a practical consequence, say it once in `lead` or a section as a
    reading of the market (« le niveau du Cal-27 dépend désormais surtout de la météo »), never as a recommendation.
  - Fondamentaux (the owner, 7 Dec. 2026: « trop superficiel »): the analysis quantifies, it does not only tell. Before
    writing, run `python3 scripts/news_letter.py --fundamentals <the Monday, YYYY-MM-DD>` (the same figures the mail
    shows in « Ce qui a fait le prix », scripts/news_letter.py › week_fundamentals): the gas plant's short-run cost
    (49.13 % efficiency, 0.411 tCO₂/MWh: TTF ÷ 0.4913 + 0.411 × EUA at the week's last closes), the week's spot and the
    scarcity premium between them, against the week before; the French balance in GW (load, nuclear, wind, solar,
    hydro, gas, exchanges with − = exports) and its change; the FR–DE spread and the hours at the same price; the curve
    (M+1 and the Cal against the cost and the spot); the sensitivities (+10 €/MWh of TTF = +20 €/MWh on the cost,
    +10 €/t of CO₂ = +3.7 €/MWh). Every figure of the analysis comes from these or from the site's files, never from
    memory. The analysis says:
    · what set the price: the spot against the gas plant's cost, the premium and why it moved (« le gaz a baissé, la
      prime a doublé : c'est la rareté qui a fait le prix »);
    · the balance in GW: which change explains the move (« l'éolien a perdu 2 GW, la consommation en a gagné 1 ; le
      nucléaire et le gaz ont compensé, sans marge à la pointe »); `price_build`'s two paragraphs are about this and the
      premium, without repeating the table's figures one by one;
    · the curve's reading in the forwards section: M+1 and the Cal against the cost and the spot, and what the market
      expects from it (« janvier cote 13 €/MWh au-dessus du coût du gaz : le marché paie un risque de pointe, pas la
      répétition de la semaine »);
    · the FR–DE spread when it moved: where the tension came from;
    · the desks confronted with the figures: which desk's argument the figures support and which they do not, by name
      (« la hausse de la consommation donne raison à … ; le gaz en baisse ne confirme pas … »);
    · `scenarios`: 2 or 3, each a concrete trigger with its order of magnitude computed from the sensitivities or the
      premium (« un TTF à +10 €/MWh porterait le coût d'une centrale au gaz vers 213 €/MWh »); arithmetic the reader
      can redo, never a forecast presented as certain.
    Still a reading of the market, never advice; « naturel pro » French.
- Le dossier du mois (the owner, 7 Dec. 2026: « une analyse avancée sur un sujet du mois », « on commence deux semaines
  avant la publication, tu fais une version en respectant une DA et on le retravaille ensemble »):
  - Publication: the first Monday of each month, in PowerBrunch, about the previous month's main subject for French
    and European power: a record or a price episode, a regulation, a change of market design, a geopolitical shock.
  - Two weeks before (the third Monday of the month): propose the subject in « À valider » (the recommended subject
    first, one or two others after it) and write the first draft the same morning, without waiting for the answer, in
    `data/dossiers/<publication Monday, YYYY-MM-DD>.json`: `{"status": "draft", "subject": "...", "started":
    "<today>", "kicker": "Le dossier du mois", "title": "...", "lead": "<2 or 3 sentences: the question and the
    answer>", "text": ["<4 to 7 paragraphs, 600 to 900 words>"], "figures": [{"label": "...", "value": "<figure
    and unit>", "note": "<its comparison: since when, against what>"}] (3 to 5), "charts": ["day_prices:YYYY-MM-DD",
    "day_balance:YYYY-MM-DD", or a catalogue id] (1 to 3), "links": ["<data/news.json links used, 4 at most, never a
    noai item>"], "sources": "<one line: the data and documents used>"}`. If the owner names another subject, the next
    Monday's task rewrites the draft on it.
  - The owner and Claude rework the draft together during the two weeks; preview it with `python3 scripts/morning_mail.py
    --dossier data/dossiers/<date>.json --out <file.html>` (the same rendering as in the mail). The task never sets
    `"status": "validated"`: only the owner does, and PowerBrunch shows a dossier only once it is validated
    (scripts/news_letter.py › dossier_for); a draft is never sent.
  - Structure: the facts with their figures; the mechanism (why it happened); what the data show beyond the press,
    computed from the site's files (e.g. `python3 scripts/brief_events.py <days>` or `--year`, the RTE balance, the
    fundamentals); the comparison with history (« le plus cher depuis … », « sans précédent depuis 2015 »); what it
    means for prices and the curve; what to watch. Every figure checked against the files, each with its date.
  - Sources named only as data and documents (ENTSO-E, RTE éCO2mix, EEX, a CRE deliberation…), never an article's text;
    no advice; « naturel pro » French. Look and layout: STYLEGUIDE.md › 10.
- Geopolitics: an event with a large effect on prices (gas or oil supply, a strait, a pipeline, sanctions, a conflict
  that moves TTF or Brent) is always in the daily the day it appears or changes, first if it is the day's main move; a
  geopolitical topic without an effect on prices is left out.
- Same text in English in `topic_en` / `text_en`.

The week's LinkedIn carousel (the owner, 19 Dec. 2026: one a week, « en mode PowerBrunch », published by hand at the
start of the week, in PowerKlock's poster style, no advertising page). On Monday, with PowerBrunch, write `carousel`
at the top level of data/newsletter_brief.json (the words only: `scripts/brunch_carousel.py` computes the figures and
draws the pages; its docstring gives the schema): `spot` (one white and one yellow sentence under the week's change),
`curve` (a two-line title and a two-line sub-title, only when Cal+1 and Cal+2 tell something), `nuclear` (white and
yellow sentences under the gap to the operator's forecast), `europe` (true: France among five neighbours, computed),
`news` (the week in up to four dated facts, each `day`, a `big` word or figure and one sentence: the dates are
checked against their sources, as for data/events.json) and `ahead` (« passé et projection », the owner, 19 Dec.
2026: what the coming week holds; a two-line `title` and a `sub` sentence read from the wind and temperature
forecasts against their normals, and `watch`, up to three dated things expected in the next three weeks: reactors
due back per the operator's declared outages, votes, decisions, publications; no forecast of a price). A page without words is left out; same rules as the brief (no advice, no cause
the figures do not give, every figure checked). After publishing the brief, run `python3 scripts/brunch_carousel.py`,
look at the pages (out/carousel/, not in the repository), send the PDF to the owner in the final message with a post
text of five short paragraphs in the same register (no emoji, no hook question, no call to subscribe). Nothing is
posted to LinkedIn by the site or the task.

The day's headline (the owner, 18 Dec. 2026, mock-up 1b: the mail opens on the news, not on the brand). Each
morning write `headline` and `headline_en` at the top level of data/newsletter_brief.json, with the daily: the main
fact of the day in 8 to 12 words, as a newspaper would title it (« Ormuz : huit pétroliers frappés, le pétrole et le
gaz remontent »). It names the fact and, when there is one, its effect on prices; no figure unless it is the news;
no question, no wordplay, no final full stop, never the same as one of the last five days. It must say the same as
the first topic of the daily, not something else. The mail shows it in large type above the text;
`scripts/brief_check.py` checks its length and that it is new (keep each day's `headline` in its `history` entry,
beside `asof` and `daily`). On Monday it titles the daily (the weekly has
`week_title`).

Specific, not generic (the owner, 17 Dec. 2026: « j'aimerais qu'on soit plus spécifique dans le texte »). On 17 Dec.
the brief wrote « le nucléaire recule à environ 50 GW » while the declared outages named the cause: Chooz 2 stopped
16–20 Dec. (1.5 GW, declared a few hours ahead), Chinon 3 off until 20 Dec., Cruas 4 stopped by a strike, and
Flamanville 1 and Blayais 1 declared back on 24 and 30 Dec. Not every day and not every detail (the owner: « pas
toujours, mais quand ça vaut le coup et qu'il y a une info importante, globalement sur tous les sujets »): when a topic
carries an important piece of information (a named cause, an unusual event, a date that changes the outlook), give
it precisely, on every subject; when nothing notable is behind a figure, keep it short. The aim (the owner: « l'idée
c'est que ça paraisse moins générique à chaque fois »): each brief must read as written for that day and no other, so
every brief carries at least one concrete, dated fact that only that day has (a named unit, asset, decision, figure
or date), and no sentence that could be pasted unchanged into last week's brief:
- Nuclear: read the « == nuclear » lines of `scripts/brief_events.py` (units, type, declared reason, end, pushed
  returns) and name the units and their return date (« Chooz 2 et Chinon 3, arrêtés jusqu'au 20 décembre »). A strike,
  a forced outage of 900 MW or more or a return pushed by a week or more is news: say it. These lines come from the
  operator's own declarations (official): one source is enough to state them, credited « selon les arrêts déclarés
  par EDF ».
- Gas, curve, weather: the contract, the date, the region or the asset (Troll, Ormuz, a named tanker, a cold spell
  dated « du 23 au 25 décembre ») rather than « le gaz », « les prévisions ».
- News: the who, how much and when (« le Sénat a adopté le 14 décembre… », « 630 MW », « 1 Md€ »).
Specific does not mean longer or exhaustive: one precise name replaces a vague clause, only the detail that matters
is written.

Less repetitive (the owner, 14 Dec. 2026: « les briefs du matin sont un peu répétitifs »). From 10 to 14 Dec. every
brief opened on « Le spot français… », ran the same four topics (spot, gas, curve, ahead) at 130 to 195 words, and
repeated « coût d'une centrale au gaz », « sous la prévision de l'exploitant » and « d'après les arrêts déclarés » five
times in five days, with no news topic at all. From now on:
- Open on the day's most important change, whatever it is (a decision, an outage, a geopolitical event, a forecast that
  turned, a record). Open on the spot only when it moves more than 15 % or sets a record; never the same first three
  words as the day before.
- A standing figure is written only when it changed: nuclear only if it moved by 1 GW or more since the last brief or
  crossed the operator's forecast; the gas plant cost only if gas moved 3 % or more; the curve only if January or the
  Cal moved 3 % or more. Otherwise it is left to the Expert view and the tiles, which show it every day.
- At least one topic from the news when the feed has a decision, an outage, a deal or a geopolitical fact that touches
  prices or the French power business (EDF's six EPR2, the S21 vote, a tender): the brief is a market note, not only a
  price report.
- Coverage before length (the owner, 18 Dec. 2026: « je veux surtout qu'on couvre tous les sujets changeants et
  importants. Si un jour il faut plus, je préfère. Le principal, c'est la pertinence du texte »): every important
  change of the day has its topic (a record, a move above the thresholds of « A standing figure… », a nuclear unit
  of 900 MW or more, a strike, a decision, a geopolitical event that moved a price). No word limit and no topic limit:
  a quiet day may take 2 topics and 80 words, a busy one 5 topics and 250 words. What stays out is what did not
  change or does not matter, and filler. `scripts/brief_check.py` lists the day's important changes the text does not
  mention.
- The reader reads it every day, and gets the full picture on Monday (the owner, 18 Dec. 2026: « imagine que la
  personne le lit tous les jours, et qu'il a un truc plus complet le lundi »). So the daily says what is new since
  yesterday's brief: a fact given yesterday is not told again unless it changed (a new level, a return date that
  moved, a strike that ended), and is then told as a change (« Cruas 4 est reparti »). No recap of the week in the
  daily: the week's picture, its causes and the curve go to Monday's weekly and PowerBrunch.
- The whole curve, not only Cal+1 (the owner, 16 Dec. 2026: « tu dis pas que les tensions ont l'air de se transmettre aux
  années suivantes »): compare Cal+1, Cal+2 and Cal+3 over the week and since the start of the month; when the later
  years move the other way (Cal 27 −3 % while Cal 28 +11 % and Cal 29 +8 % since 1 Dec. 2026), say it: the near curve
  follows gas, the tension moves to the later years.
- A wording used in the last five briefs is not reused word for word: say it another way or leave it out (« d'après
  les arrêts déclarés » once a week is enough; then « environ 51,8 GW »).

Not the same text every day (the owner, 25 Nov. 2026):
- Read `history` first (the daily only; the weekly may repeat, see above). Do not repeat an idea already written in the last days unless it changed (a new level, a
  reversal, a date that moved): then say what changed (« le vent revient plus tôt que prévu », « EDF repousse… »).
- No fixed list of topics: write the things that changed and matter today, as many as there are. The topics of the example are not a template;
  a quiet day can be 2 topics, a day with a CRE decision or a reversal starts with it.
- Vary the angle: one day the curve, another the producers' capture price, the negative hours, a neighbour, the month
  ahead, a fuel, a regulation's effect on prices. Lead with the surprise of the day, not with the spot by habit.
- Records first (the owner, 4 Dec. 2026: « rien sur le pic de prix d'hier, record sur l'année ? »): before writing, rank
  today's spot and yesterday's among the year's daily averages (`data/history/summary_fr.json`) and look at the highest
  quarter-hour of the day (`data/history/daily/<D>.json` › `hourly`); a yearly (or multi-year) high or low, for the spot,
  a neighbour or a forward, is the lead of the text, with its cause.
- Every sentence must follow from the one before: no topic that drops in without a link (the owner, 27 Nov. 2026:
  « tombe comme un cheveu sur la soupe »). A sentence the reasoning does not need is cut.
- Do not reuse a sentence of the example or of `history` word for word.
- A day with little change says so in one line and gives the one thing to watch.

Style (the owner's rules): simple French sentences, one idea each; no semicolons (the owner, 30 Nov. 2026: a colon, a
comma or a new sentence instead); no clumsy or approximate turns (« ce répit des températures », « jusque vers le 13 »:
say « la douceur ne durera pas », « jusqu'au 13 », « pendant la majeure partie de la période »; the owner, 18 Dec.
2026, « quelques formulations bizarres, pas très françaises »: « toute la courbe suit cette fois », « le vent fait
l'inverse », « au prix de l'Espagne », « côté nucléaire », « s'est arrêté de façon imprévue » are calques or
shortcuts; write what moves and how: « les échéances plus lointaines montent aussi », « en France, le vent pousse le
prix à la baisse », « au même prix que l'Espagne », « Cruas 3 est à l'arrêt fortuit »; reread every sentence as a
French market note would print it); no filler words (toutefois, néanmoins, en effet, par
ailleurs, autrement dit, dans ce contexte); a cause only when the figures or the news give it; never contradict the
figures; every price with its full unit, every time (the owner, 27 Nov. 2026): spot, forwards (month, quarter, Cal),
gas and spreads in €/MWh, carbon in €/t, Brent in $/bbl, never « 115 € » alone; no decimals; capacity in GW with one
decimal, moves in % without decimals; no source or outlet named, nothing copied.

Register (the owner, 27 Nov. 2026): « naturel pro ». Complete, sober sentences, as in a professional market note;
a technical term is explained in passing when needed. No familiar turns (« n'y est pour rien », « prochain test »,
« le marché parie »), no journalistic effects, no exclamation.

Example of a day (30 Nov. 2026, validated by the owner: « cette version est top »), for the reasoning, the register and
the flow only (not a template), as the reader sees it:
> Le spot français remonte à 241 €/MWh pour ce lundi, en hausse de 18 % sur dimanche, alors que les températures sont
> au-dessus des normales. Le vent souffle à environ la moitié de son niveau habituel et le nucléaire disponible, à
> 46,1 GW, reste 7,5 GW sous la prévision de l'exploitant : ces deux facteurs maintiennent la tension. L'Allemagne
> cote plus haut, à 252 €/MWh. La douceur ne durera pas : les températures repasseraient nettement sous les normales
> du 5 au 14 décembre, avec un vent faible pendant la majeure partie de cette période, ce qui expose le spot à un
> nouvel épisode de tension. Côté pétrole, l'Opep+ a maintenu sa production dimanche et repoussé à juin 2027 ses
> nouvelles références de quotas, ce qui laisse l'offre inchangée.

## Saturday and Sunday: the site's edition (the owner, 30 Nov. 2026)
No e-mail goes out on Saturday and Sunday, but the site's page (News › Top stories, Today) shows an edition built at
07:30 Paris from this file. On those days write `daily` as on a weekday (the same rules, about the weekend's prices and
the week ahead) and `articles`: 8 to 12 articles published since Friday's edition was sent (Friday 07:00 Paris) up to
now, the weekend's included. Saturday's and Sunday's articles are not « sent »: Monday's newsletter may choose them again.
Keep `weekly`, `brunch` and the week fields as they are.

## « À lire » under the brief (the owner, 27 Nov. 2026)
`links` (and `links_week` on Monday): 0 to 3 links of `data/news.json` (exactly as there) that the text relies on, when
they help the reader go further (the Hormuz attacks, a CRE decision, an outage); the mail and the site show them under
the brief as « À lire : outlet · outlet ». None on a day the text rests on the figures alone. They may also be among
`articles`.

## The articles (the owner, 25 Nov. 2026)
Also write `articles` (every day) and, on Monday, `articles_week`: the newsletter's articles, chosen in `data/news.json`.
- Daily: 10 to 12 articles published since the last edition sent (`data/newsletter_sent.json` › `daily`, sent at
  07:00 Paris that day; on Monday since Friday's), up to now; weekly: 14 to 18 of the last 7 days. Look at every article
  of that window. Cover several subjects: every section that has something useful gets 1 to 3 articles. Leave out only
  the articles already sent (the owner, 27 Nov. 2026): the links of the editions of `data/newsletter_history.json` up to
  the last day sent, Saturday's and Sunday's left aside (built for the site only, never sent: the owner, 30 Nov. 2026),
  and another article on a step already told. The edition built in the night for the site (today's
  key in the history) is not sent: its articles may be chosen. A new step of a story already sent (an amendment filed,
  a decision) is new.
- An article found only on the web (see above) and worth the newsletter is not in `data/news.json`, so it cannot be
  chosen yet: the watch must learn to catch it (see « The watch learns every morning » below), then choose it once the
  news run has brought it.
- One article per news (the owner, 4 Dec. 2026): an item of `data/news.json` with `other_sources` is one fact told by
  several outlets, its link is the best article; choose that link, never one of `other_sources`, and never two items
  telling the same fact. The newsletter shows « N articles sur cette information : aussi chez … » by itself.
- Never an item marked `"noai": true` in `data/news.json` (its outlet refuses AI use): neither in `articles` nor in
  `links`, and its title is not read for the brief.
- `section`, one of: `regulation` (CRE, ministries, Brussels, tenders, support schemes), `markets` (prices, gas,
  geopolitics, carbon), `nuclear_grid` (EDF's fleet, RTE, networks, interconnections), `deals` (PPAs, acquisitions,
  contracts), `projects` (new capacity, storage, renewables), `supply` (suppliers, tariffs, consumers, industry).
- Leave out what does not touch the French or European power and gas business: general climate pieces, consumer tips,
  technical curiosities, adverts.
- Each article: `{"link" (exactly as in news.json), "section", "what", "what_en"}`.
  `what` (« À retenir »): a short description of the article, 1 to 2 sentences, what happens, who, how much, when; no
  analysis, no opinion, no « impact » line (the owner, 25 Nov. 2026). Use only the title and the public summary of
  news.json: never the text of a paid article.
  Never the title again (the owner, 4 Dec. 2026: « À retenir ne peut pas redire le titre sinon il sert à rien »): the
  reader sees the title just above, so `what` gives at least one fact the title does not (volume, term, start date,
  site, amount, lenders, court and date, what the parties ask). Take it from the public summary, else from a web search
  on the same news (public pages, press releases, trade press); check that the figure is about the same deal and date.
  When nothing more can be found, choose another article rather than repeat the title.

## « Au Parlement »: the adopted amendments on energy (the owner, 9 Dec. 2026)
`parliament` (optional, 7 O'Klock only): 0 to 3 amendments adopted by the Senate or the Assemblée nationale that change
something for the French power or gas business, shown in the mail after the regulation articles as « Sénat · adopté ·
I-2631 », your summary and a link to the amendment. No `parliament` key, or an empty list, on a day without one worth it:
then the mail has no block.
- Where: the items of `data/news.json` with a `parliament` field (outlet « Sénat » or « Assemblée nationale », title
  « Amendement adopté I-2631 · … »), read by the news job from the official amendment pages
  (`scripts/fetch_news.py` › `read_parliament`, the followed texts in `config/news_sources.json` › pages › « Parlement »).
  Choose among those dated since the last edition sent; an item marked `"backlog": true` (found at the first read of a
  text, adopted earlier) only when nothing newer matters and it was never sent (`data/newsletter_history.json`).
- Which: an adopted amendment that changes a tax, a support contract, a tariff, a network or market rule, a royalty or a
  budget line of energy (accise on electricity or gas, IFER, S06/S10/S21 contracts, CSPE, hydro royalty, C3IV, ARENH/VNU,
  capacity). Not a request for a report, not a drafting amendment, not one the brief already told. One line per change:
  several identical amendments (same objet, different groups) are one line, the lowest number shown.
- Each: `{"link" (exactly as in news.json, the amendment's own page), "what", "what_en"}`. `what`: 1 to 2 sentences,
  what changes, for whom, how much, from when (« Les installations photovoltaïques de plus de 100 kW mises en service
  avant 2021 ne paient plus la majoration d'IFER votée en 2025, à partir de 2027. »), and that the vote is not final
  when the text still goes to the other chamber or a CMP (« vote du Sénat, à confirmer en CMP »).
- Written by you, from the amendment itself: open its link (senat.fr / assemblee-nationale.fr, official pages that allow
  reading) and read its dispositif and its objet; check each figure and date there. Never from the press alone, never a
  text asked to the site's AI proxy (the Ask Worker, Workers AI); never invent an amount the amendment does not state
  (say « montant non chiffré dans l'amendement »).
- An amendment told in `parliament` is not also in `articles`; a press article about the same vote may be, when it adds
  what the amendment does not (the government's reaction, the CMP's date).

## The watch learns every morning (the owner, 27 Nov. 2026)
Every outlet used on the web for the brief joins the watch the same morning (the owner, 27 Nov. 2026: « si utilisé,
c'est que c'est intéressant, donc dans la base »): a press search `site:<domain>` on the subjects it was used for (as the
others in `config/news_sources.json`; titles and links only), unless it is paid-only or refuses automated reading. List
them in the final message.
Each interesting article or subject found on the web and missing from `data/news.json` is a gap of the watch: fix the
watch so it is caught from then on, every day, not only this morning.
1. Find why it is missing: no search on that subject, an outlet the watch does not read, or a `require` filter that
   rejects its title (`config/news_sources.json`; `scripts/fetch_news.py` › `add_items`).
2. Fix it in `config/news_sources.json`: add a press search in the same form as the others (`q`, `tags`, `lang`), a
   public RSS feed of the outlet (free, robots.txt allowing it), or widen the `require` filter of that outlet. Prefer a
   search on the subject (« Ormuz pétrole navires ») to one on the exact title. Never a paid source, never LinkedIn.
3. Push that file alone (message `News: the watch now catches <subject> (Claude)`): the push starts a news run (about
   10 minutes). Check in the new `data/news.json` that the article is there, then choose it.
4. A gap that needs a change of `scripts/fetch_news.py` (a new kind of source, a scoring that buries the subject) is
   not pushed: describe it in the final message for the owner.
5. Add a line to `config/news_gaps.md` (date, subject, the article missed, the cause, the fix, caught: yes/no), the
   watch's improvement log; when the same gap comes back after a fix, say it in the final message.
If the news run would end after 06:55 Paris, publish the brief without that article and keep the fix: tomorrow's
watch catches it.

## Widening the watch every Monday (the owner, 3 Dec. 2026)
On Monday, after sorting the new outlets, look at the outlets sorted `press` in `data/news_vetting.json` that brought at
least 3 useful articles on the French or European power, gas or carbon business in the last 7 days (count them in
`data/news.json`). Propose them in « À valider » as followed sources (a press search `site:<domain>` on those subjects,
as in `config/news_sources.json`), the energy trade press first. Without an answer the next morning, add them.

## Watch report on the first Monday of each month (the owner, 12 Dec. 2026: the watch shrinks instead of growing)
On the first Monday of the month, run `python3 scripts/watch_report.py`: for the last 30 days, each search, feed and
page of `config/news_sources.json` with its items, the items chosen in the editions and its off-topic share, and a
verdict « à garder » (one item chosen or more), « à surveiller » (none chosen, on-topic) or « à retirer » (none chosen
and 60 % off-topic or more, or no item in 30 days); then up to 5 « candidats », outlets sorted `press` that brought 3
on-topic items or more without being followed.
Put its « à retirer » and its « candidats » in « À valider ». Recommended: remove the « à retirer » (a source marked in
error at the last run: say so, its feed may only need a new address); add no candidate unless it brought 3 items or
more worth choosing. Never remove a source the same morning: wait for the owner's answer the next morning, then the
usual rule of « À valider » applies. Removals go in one commit of `config/news_sources.json` alone (message `News: the
watch drops <n> sources that brought nothing in a month (Claude)`).

## Sorting new outlets (the owner, 28 Nov. 2026)
The press searches bring outlets that no list of `config/news_sources.json` › vetting knows: they show « non vérifiée »
and stay out of the AI. Each morning, sort them:
1. Read `data/news_vetting_queue.json` (outlet name, web address, number of articles). Read only these fields: never
   open, read or quote the articles of these outlets (they are noai), and do not visit their sites.
2. For each outlet, from what you know of it: `official` (an institution publishing its own texts: an EU institution,
   a ministry, a regulator, a grid operator; the owner, 5 Dec. 2026), `press` (a known newsroom: general, business or trade press, agency,
   public-service broadcaster of a democracy), `state` (government-owned or -controlled outlet or agency), `activist`
   (militant or with a very marked political line), `commercial` (comparison site, broker, stock-market or price site,
   data vendor, content marketing), `association` (association, NGO, think tank, trade body), `unverified` (in doubt,
   aggregator, unknown or machine-made site). **In doubt, `unverified`.** `press` only for an outlet you know: it is the
   only level that lets its articles reach the AI.
3. Add each one to `data/news_vetting.json` › `outlets`: `"<name exactly as in the queue>": {"level": …, "why": {"fr":
   "<one short sentence>", "en": "<the same in English>"}, "date": "<today>"}`. Never change or remove an outlet already
   there: the owner corrects them on the site (Veille › Sources), and the owner's choice wins.
4. Commit it with the brief (or alone, message `News: new outlets sorted <date> (Claude)`); the next news run applies
   the levels. List in the final message the outlets sorted `press`, `state` or `activist`.

## Tools for the checks
The session's container may be new: when `scripts/check_before_push.sh` stops on a missing module, install them with
`pip install -q "playwright==1.63.0" scipy scikit-learn "matplotlib==3.9.2"` (Playwright 1.63 matches the browser already in
`/opt/pw-browsers`) and run it again. Never push a config file with the checks failing.

## « À valider » at the end of each final message (the owner, 27 Nov. 2026)
End every final message with a numbered list « À valider » (in French): each point the owner has to decide (a figure
that disagrees with another source, a site sentence to fix, a fix of the watch that needs `scripts/fetch_news.py`, a
change the task did not make on its own), with the option recommended first. Empty list: write « À valider : rien ».
If the owner has not answered by the next morning's run, do the recommended option of yesterday's points (« if I don't
answer, proceed »), in its own commit after the brief, with `scripts/check_before_push.sh` passing, and say it in the
message. Still left waiting, whatever the delay: removing a feature, a secret, a paid source, a change of the storage
or of the data pipeline's structure (CLAUDE.md › How to work).
Never proposed nor changed by this task: the Expert view (Today › Expert: `data/market_digest.json`, `js/market-brief.js`
and the sentences of `scripts/news_letter.py` › `expert_brief`); the owner, 27 Nov. 2026: « ne touche pas la vue experte ».
When the brief disagrees with it, leave the point out of the brief, as said above.

When a price of the site is compared with the press, compare closing prices of the same contract and the same day
(27 Nov. 2026: the site's Brent is the settlement of the front month; a press quote taken during the session differs).

## How to publish
Write `data/newsletter_brief.json` on `main` (one commit, message `data: newsletter brief <date> (Claude)`). The only
other files the task may change are `config/news_sources.json`, `config/news_gaps.md` and `data/news_vetting.json` (above). If a figure is
missing or a file is late, write without that topic; never invent a figure.
