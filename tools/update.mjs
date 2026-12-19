import { savedEuRates, fetchEuRates, euCSV } from './eu-rates.mjs'
import {
  savedEuDocket,
  live as liveEU,
  expire as expireEU,
  calendar as euCalendar,
  syncCalendars as syncEU,
} from './eu-docket.mjs'
// Refresh local snapshots. Only the workflow's final step can publish them.
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { base, saved } from './data.mjs'
import { fetchRates } from './refresh.mjs'
import { live, savedDocket, expire } from './docket.mjs'
import { csvString } from './editions.mjs'
import { calendar } from './calendar.mjs'
import { syncCalendars } from './singles.mjs'
import { savedFed, fetchFed, fedCSV } from './fed.mjs'
import { savedWriting, fetchWriting } from './writing.mjs'
import {
  savedUsDocket,
  live as liveUS,
  expire as expireUS,
  calendar as usCalendar,
  syncCalendars as syncUS,
} from './us-docket.mjs'

export async function refreshSources(
  prior,
  {
    rates = fetchRates,
    notices = live,
    fedRates = fetchFed,
    usNotices = liveUS,
    euRates = fetchEuRates,
    euNotices = liveEU,
    articles = fetchWriting,
    now,
  } = {},
) {
  const warnings = []
  async function refresh(name, fetchData, previous, prune) {
    try {
      return await fetchData(previous)
    } catch {
      let kept = 'the previous article list'
      if (prune) kept = 'unexpired entries from ' + previous.asOf
      else if (Array.isArray(previous)) kept = 'rates through ' + previous.at(-1)[0]
      warnings.push(name + ' unavailable. Keeping ' + kept + '.')
      return prune ? prune(previous, now) : previous
    }
  }
  const [rows, data, fedRows, usData, euRows, euData, writing] = await Promise.all([
    refresh('Bank of Canada', rates, prior.rows),
    refresh('Canada Gazette', notices, prior.data, expire),
    refresh('New York Fed', fedRates, prior.fedRows),
    refresh('Federal Register', usNotices, prior.usData, expireUS),
    refresh('ECB', euRates, prior.euRows),
    refresh('EBA and ESMA', euNotices, prior.euData, expireEU),
    refresh('Alpaca', articles, prior.writing),
  ])
  // Keep expiry working even through a total outage. Never advance the date
  // on a stale feed just because another source refreshed successfully.
  if (
    warnings.length === 7 &&
    data === prior.data &&
    usData === prior.usData &&
    euData === prior.euData
  )
    throw Error('No public source could be verified.')
  return { rows, data, fedRows, usData, euRows, euData, writing, warnings }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { rows, data, fedRows, usData, euRows, euData, writing, warnings } = await refreshSources({
    rows: saved(),
    data: savedDocket(),
    fedRows: savedFed(),
    usData: savedUsDocket(),
    euRows: savedEuRates(),
    euData: savedEuDocket(),
    writing: savedWriting(),
  })
  for (const warning of warnings) console.warn('::warning::' + warning)

  const feed = calendar(data.events)
  const usFeed = usCalendar(usData.events)
  syncCalendars(data.events)
  syncUS(usData.events)
  syncEU(euData.events)
  const write = (file, contents) => writeFileSync(base + 'data/' + file, contents)
  write('overnight.csv', csvString(rows))
  write('overnight-20.csv', csvString(rows.slice(-20)))
  write('overnight-60.csv', csvString(rows.slice(-60)))
  write('docket.json', JSON.stringify(data, null, 2) + '\n')
  write('docket.ics', feed)
  write('effr.csv', fedCSV(fedRows))
  write('effr-60.csv', fedCSV(fedRows.slice(-60)))
  write('us-docket.json', JSON.stringify(usData, null, 2) + '\n')
  write('us-docket.ics', usFeed)
  write('estr.csv', euCSV(euRows))
  write('estr-60.csv', euCSV(euRows.slice(-60)))
  write('eu-docket.json', JSON.stringify(euData, null, 2) + '\n')
  write('eu-docket.ics', euCalendar(euData.events))
  write('writing.json', JSON.stringify(writing, null, 2) + '\n')
  console.log('CORRA through ' + rows.at(-1)[0] + '. Canada Gazette through ' + data.asOf + '.')
  console.log(
    'EFFR through ' + fedRows.at(-1)[0] + '. Federal Register through ' + usData.asOf + '.',
  )
  console.log('€STR through ' + euRows.at(-1)[0] + '. EBA and ESMA through ' + euData.asOf + '.')
  console.log('Alpaca articles through ' + writing.articles[0].date + '.')
}
