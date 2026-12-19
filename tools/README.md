# Profile charts

The profile combines two [native GitHub disclosures](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/organizing-information-with-collapsed-sections). Click a row or focus it with Tab and press Enter or Space. Each opens a chart or a list of notices with dated attribution at the bottom. Browsers that support grouped disclosures close the other row automatically.

## Automatic updates

[Refresh profile data](../.github/workflows/refresh.yml) runs on GitHub Actions on the default branch. The schedule requests a check at 23 minutes past each hour and extra checks at 04:04 and 05:04 UTC to cover local midnight in Ottawa. GitHub can [delay scheduled jobs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). These are dated snapshots. Opening a profile never queries the data providers.

Each source updates independently. The builder keeps the last verified date if a source fails. It removes deadlines that have already elapsed, even during a Gazette outage. A total outage with no expirations fails the job. The workflow checks the output, stages only the generated section and its files, and skips publication if nothing changed or the branch has moved forward. Changes outside the profile markers are protected. Place personal Markdown above or below the two markers.

The source package is configured for salmad3/salmad3. Its calendar and CSV links refer to that public repository. Opening or rebuilding a local copy will never publish changes.

## Reading the rows

**Overnight rate** shows the latest Canadian Overnight Repo Rate Average (CORRA). The copper line passes through all 60 completed trading sessions, with the most recent observation marked at the right. Monotone interpolation between observations preserves their values and prevents extra highs or lows. The lines behind it are progressively smoother versions of the same series. They describe history and have no forecast component.

The expanded rows show how CORRA compared with the Bank of Canada’s policy target. The date at the left is the first trading session under the new target. Each number below the small chart is CORRA minus the target in basis points, in session order. Both plots share a vertical scale. Each period includes up to six sessions and ends before the next policy change. The two periods always have the same length. The “At target” column counts exact matches. Wider layouts also display average daily eligible repo volume in Canadian dollars.

If fewer than two recent changes are available, the view uses one period. A row opens the Bank’s announcement for that effective date when it has been verified. Other periods open the Bank's underlying observations for the corresponding dates. The [CSV](../data/overnight-60.csv) contains daily rates in basis points and volumes in Canadian dollars. The [Bank of Canada Valet API](https://www.bankofcanada.ca/valet/docs) supplies the [CORRA](https://www.bankofcanada.ca/rates/interest-rates/corra/) observations, policy target, percentiles and volume.

**Consultations** counts proposals open for public comment in the [Canada Gazette, Part I table](https://gazette.gc.ca/consult/consult2-eng.html). A smooth peak at each deadline gives a sense of how closely proposals are grouped. Each contour is normalized to its own maximum. The horizontal position of the copper point marks the earliest closing date. The expanded list gives exact dates. Month boundaries separate groups of notices. On wider screens, each row also shows the number of calendar days remaining from the printed date in Ottawa. Ruler ticks normally represent a week and scale to multiple weeks on long timelines.

Follow the title for the official notice and closing time. The full title and precise deadline appear in the link description and the calendar. Right-click or long-press the calendar area on the right to save the .ics file. GitHub may display calendar files as plain text. Copy the Calendar link into a calendar app’s subscription field to follow all open proposals. The official notice governs.

## Build locally

Use Node.js 22 or newer. The build uses the included data. The refresh command queries both official sources and rebuilds the profile. The tests run offline.

```sh
npm ci --ignore-scripts
npm run build
npm test
npm run refresh
```

The five layouts account for the GitHub sidebar changing position. Images inherit the embedding page’s color scheme. The page selects separate static files for reduced motion. Letter shapes are embedded in the SVGs, so the artwork requires no external font files. The included Instrument Sans instances come from Fontsource 5.3.1 and use the [SIL Open Font License](../fonts/instrument-sans-LICENSE.txt).
