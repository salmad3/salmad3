# Profile charts

The profile combines seven [native GitHub disclosures](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/organizing-information-with-collapsed-sections). Click a row or focus it with Tab and press Enter or Space. Each opens a chart or a list of notices with dated attribution at the bottom. Browsers that support grouped disclosures close the other row automatically.

## Automatic updates

[Refresh profile data](../.github/workflows/refresh.yml) checks ten feeds on GitHub Actions. EBA and ESMA share one calendar, so the run summary shows eleven source checks. A successful check can leave the Git history unchanged.

The [timer](../.github/workflows/timer.yml) requests a full refresh of the latest default branch after each 50-minute wait. GitHub holds the job without a runner. Each sequence makes 24 attempts in order, covering about 20 hours. A schedule requests a successor every three hours. GitHub keeps one active sequence and at most one pending. The timer can continue through a gap in [scheduled events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). Runner delays, source outages or a gap that exhausts both sequences can still interrupt hourly updates.

Scheduled checks at 23 and 53 minutes past the hour skip a fetch only if a complete refresh started within the past 40 minutes. Extra checks at 04:04, 05:04, 22:04 and 23:04 UTC cover local midnight in Ottawa, New York and Brussels.

Changes to the workflow, generator scripts or package files on `main` also trigger a refresh. The [run summaries](https://github.com/salmad3/salmad3/actions/workflows/refresh.yml) show when the feeds were checked, the latest date for each source, any saved data used and the publication result. These are dated snapshots. Opening a profile never queries the data providers.

Each source updates independently. The ECB and Federal Register readers retry a timed-out request or a temporary server error once. They skip the retry on rate limits, a `Retry-After` header or invalid data. The builder keeps the last verified date if a source fails. It removes deadlines that have already elapsed, even during a source outage. A total outage with no expirations fails the job. The workflow checks the output, stages only the generated section and its files, and skips publication if nothing changed or the branch has moved forward. A partial refresh publishes any valid changes first, then reports failure with the affected sources listed in the summary. This keeps the retry eligible. Changes outside the profile markers are protected. Place personal Markdown above or below the two markers.

The [pull request check](../.github/workflows/check.yml) uses read-only repository permissions. It builds from checked-in data, runs the test suite and checks for uncommitted output. It never runs the publisher.

For a missed update, check the [timer runs](https://github.com/salmad3/salmad3/actions/workflows/timer.yml) and the “Record complete refresh” step in the [refresh runs](https://github.com/salmad3/salmad3/actions/workflows/refresh.yml). If the timer is idle, run **Profile refresh timer** on `main`. The `profile-timer` environment needs a [50-minute wait rule](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments#wait-timer) and no secrets. The [waiting job](../.github/workflows/tick.yml) rejects waits under 49 minutes and creates no deployment.

The source package is configured for salmad3/salmad3. Its calendar and CSV links refer to that public repository. Opening or rebuilding a local copy will never publish changes.

## Notes on trading systems

Articles appear in one list, newest first. Each 44px row keeps its 14px title and inline arrow at the same size across layouts. Compact labels preserve space for the diagrams. Every link retains the original headline as its accessible name.

The builder takes the ten newest public posts from the [Alpaca author feed](https://alpaca.markets/api/learn/posts?author=danny&page=1&limit=10). The [author page](https://alpaca.markets/learn/author/danny) provides a fallback when its article list is complete. Incomplete responses leave the last verified list intact.

The six original illustrations stay attached to their article URLs. For subsequent posts, the title and URL select two parts of a diagram in [trading-topics.mjs](trading-topics.mjs). A quote stream can feed a price signal, a risk check or a replay. The article URL also determines the spacing and timing. Unrecognized subjects get a variation on a text diagram. Each image has a matching still for readers who prefer reduced motion. The generator runs locally with no model or API key.

## Canada

**Overnight rate** shows the latest Canadian Overnight Repo Rate Average (CORRA). The copper line passes through all 60 completed trading sessions, with the most recent observation marked at the right. Monotone interpolation between observations preserves their values and prevents extra highs or lows. The lines behind it are progressively smoother versions of the same series. They describe history and have no forecast component.

The expanded rows show how CORRA compared with the Bank of Canada’s policy target. The date at the left is the first trading session under the new target. Each number below the small chart is CORRA minus the target in basis points, in session order. Both plots share a vertical scale. Each period includes up to six sessions and ends before the next policy change. The two periods always have the same length. The “At target” column counts exact matches. Wider layouts also display average daily eligible repo volume in Canadian dollars.

If fewer than two recent changes are available, the view uses one period. A row opens the Bank’s announcement for that effective date when it has been verified. Other periods open the Bank's underlying observations for the corresponding dates. The [CSV](../data/overnight-60.csv) contains daily rates in basis points and volumes in Canadian dollars. The [Bank of Canada Valet API](https://www.bankofcanada.ca/valet/docs) supplies the [CORRA](https://www.bankofcanada.ca/rates/interest-rates/corra/) observations, policy target, percentiles and volume.

**Consultations** counts proposals open for public comment in the [Canada Gazette, Part I table](https://gazette.gc.ca/consult/consult2-eng.html). A smooth peak at each deadline gives a sense of how closely proposals are grouped. Each contour is normalized to its own maximum. The horizontal position of the copper point marks the earliest closing date. The expanded list gives exact dates. Month boundaries separate groups of notices. On wider screens, each row also shows the number of calendar days remaining from the printed date in Ottawa. Ruler ticks normally represent a week and scale to multiple weeks on long timelines.

Follow the title for the official notice and closing time. The full title and precise deadline appear in the link description and the calendar. Right-click or long-press the calendar area on the right to save the .ics file. GitHub may display calendar files as plain text. Copy the Calendar link into a calendar app’s subscription field to follow all open proposals. The official notice governs.

**CAD stablecoins** tracks two Canadian-dollar tokens. The [supply breakdown](../data/stablecoins.md) links each amount to the issuer-listed token contract or mint. The five peaks correspond to networks in table order. Each edge shows how one token is distributed across those networks. The copper point marks the largest CADD share.

The refresh reads finalized supplies on all five networks. It retains the last complete snapshot if any network fails. A change in raw supply or a new UTC day advances the snapshot. [Stablecorp](https://stablecorp.ca/transparency) and [CAD Digital](https://tetradg.com/legal/cadd-reserve-attestations) refresh independently. Before accepting an issuer report, the adapters check the published contract listings against the addresses used for chain reads. A confirmed mismatch retains the prior issuer and supply snapshots for review. A transient listing outage retains only the affected issuer report. The Actions summary shows the age of the CADD report separately from the fetch time. Coverage compares each issuer’s reserves and supply in the same report. The policy link follows the open Stablecoin Regulations notice, then returns to the Bank of Canada.

## United States

**Fed funds rate** is the [New York Fed’s effective federal funds rate](https://www.newyorkfed.org/markets/reference-rates/effr). The copper line follows 60 completed sessions. The latest observation can differ from the midpoint of the [FOMC’s target range](https://www.federalreserve.gov/monetarypolicy/openmarket.htm).

The comparison uses the latest two range changes within [120 sessions](../data/effr.csv) and begins on the effective dates. Each window covers up to six sessions and ends before the next range change. Both rows use the same number of sessions. A dot locates the arithmetic mean on the scale between the two bounds. If the observations differ, a line shows their span. The scale extends beyond the target to retain any outlying observations. In-range counts include both endpoints. Daily volume is the mean of the New York Fed’s daily totals in US dollars. These comparisons are calculated for this profile.

If there was one change, only that period appears. During a long hold the two rows compare adjacent six-session windows. Dates open verified FOMC statements when available and otherwise open observations from the New York Fed. Expand the source line for the daily CSV and [New York Fed terms](https://www.newyorkfed.org/privacy/termsofuse).

The Effective Federal Funds Rate (EFFR) is subject to the Terms of Use posted at newyorkfed.org. The New York Fed is not responsible for publication of the EFFR by salmad3, does not sanction or endorse any particular republication, and has no liability for your use.

**Financial rules** covers proposed rules with public comment dates published in the [Federal Register](https://www.govinfo.gov/app/collection/fr) by the Federal Reserve, FDIC, OCC, SEC, CFTC, CFPB and NCUA. The [snapshot](../data/us-docket.json) records the exact API request. The count excludes other agencies, general notices, unpublished proposals and rules without a closing date. Check the official notice for opening conditions, filing instructions and the precise cutoff.

The chart and [calendar](../data/us-docket.ics) cover the full financial list. Longer lists open at the earliest dates. The last disclosure reveals later proposals. Each date is an all-day calendar entry, shown through the closing day in New York. Where an extension can be matched, the revised notice sets the date and the original proposal stays linked from the calendar. Dates on screen use the last successful verification.

## European Union

**Euro area €STR** shows the [euro short-term rate](https://www.ecb.europa.eu/stats/financial_markets_and_interest_rates/euro_short-term_rate/html/index.en.html) for 60 trading sessions. The ECB publishes observations on the following business day. Dates refer to trades. The [CSV](../data/estr-60.csv) pairs each rate with the [ECB deposit facility rate (DFR)](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html) effective on that day. Rate fields are in basis points. Volume is the daily euro amount before trimming.

The two rows compare the latest six sessions with the previous six. If a row would contain multiple deposit rates, both periods shorten equally until each has one rate. Each point is €STR minus DFR in basis points. The date downloads the period’s original €STR data. The spreads and arithmetic averages are profile calculations using [ECB statistics](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html).

**Consultations** includes public consultations and calls for evidence listed by the [European Banking Authority](https://www.eba.europa.eu/publications-and-media/consultations) and the [European Securities and Markets Authority](https://www.esma.europa.eu/press-news/consultations). These registers cover a subset of EU policy. Dates follow the Brussels calendar. The [combined calendar](../data/eu-docket.ics) and individual downloads mark the listed closing day. Check each notice for the submission time and any earlier feedback requests. The two registers are checked separately. If one fails, its entries stay as last verified until they close and the other still updates. The printed date is the older of the two checks. ESMA’s closing-date filter can return unfiltered results, so the refresh reads its register by page, back through a year of openings.

## Build locally

Use Node.js 22 or newer. Install Poppler (`pdftotext`) to refresh the CADD disclosure. The build uses the included data. The refresh command queries the public feeds and rebuilds the profile. The tests run offline.

```sh
npm ci --ignore-scripts
npm run build
npm test
npm run refresh
```

Five layouts account for the GitHub sidebar changing position. Charts use an extra layout for screens up to 374px wide. Dropdown labels match the 14px country headings. Only the plot stretches, and the minimum row height is 44px. Images inherit the embedding page’s color scheme. The page selects separate static files for reduced motion. Letter shapes are embedded in the SVGs, so the artwork requires no external font files. The included Instrument Sans instances come from Fontsource 5.3.1 and use the [SIL Open Font License](../fonts/instrument-sans-LICENSE.txt).
