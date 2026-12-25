import { savedEuRates, fetchEuRates, euCSV } from './eu-rates.mjs'
import {
  savedEuDocket,
  ListingError,
  liveEba,
  liveEsma,
  merge as mergeEU,
  expire as expireEU,
  calendar as euCalendar,
  syncCalendars as syncEU,
} from './eu-docket.mjs'
// Refresh local snapshots. Only the workflow's final step can publish them.
import { appendFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { base, saved } from './data.mjs'
import { fetchRates } from './refresh.mjs'
import { live, savedDocket, expire } from './docket.mjs'
import { csvString } from './editions.mjs'
import { calendar } from './calendar.mjs'
import { syncCalendars } from './singles.mjs'
import { savedFed, fetchFed, fedCSV } from './fed.mjs'
import { savedWriting, fetchWriting } from './writing.mjs'
import { savedQcad, fetchQcad } from './qcad.mjs'
import { savedCadd, fetchCadd } from './cadd.mjs'
import { ContractMismatchError, savedSupply, fetchSupply } from './token-supply.mjs'
import {
  savedUsDocket,
  live as liveUS,
  expire as expireUS,
  calendar as usCalendar,
  syncCalendars as syncUS,
} from './us-docket.mjs'

// Only fixed descriptions enter the Markdown summary and workflow annotations.
// Network and parser errors can contain untrusted response text.
function failureReason(error) {
  if (error instanceof ContractMismatchError) return 'issuer contract list changed'
  if (error?.code === 'ENOENT' && error?.path === 'pdftotext') return 'missing PDF reader'
  if (error instanceof ListingError) return 'failed check: ' + error.failedCheck
  if (['TimeoutError', 'AbortError'].includes(error?.name)) return 'request timed out'
  if (error instanceof SyntaxError) return 'invalid response format'
  if (error?.message === 'fetch failed') return 'network error'
  if (/stale|regressed|backwards/i.test(error?.message ?? '')) return 'stale or regressed data'
  return 'request or validation failed'
}

export async function refreshSources(
  prior,
  {
    rates = fetchRates,
    notices = live,
    fedRates = fetchFed,
    usNotices = liveUS,
    euRates = fetchEuRates,
    eba = liveEba,
    esma = liveEsma,
    articles = fetchWriting,
    qcad: qcadFeed = fetchQcad,
    cadd: caddFeed = fetchCadd,
    supply: supplyFeed = fetchSupply,
    now,
  } = {},
) {
  const warnings = []
  let contractDrift = false
  async function refresh(name, fetchData, previous, prune) {
    try {
      return await fetchData(previous)
    } catch (error) {
      if (error instanceof ContractMismatchError) contractDrift = true
      let kept = 'the previous article list'
      if (prune) kept = 'unexpired entries from ' + (previous.checked?.[name] ?? previous.asOf)
      else if (Array.isArray(previous)) kept = 'rates through ' + previous.at(-1)[0]
      else if (previous.observations) kept = 'issuer data from ' + previous.observations.at(-1).date
      else if (previous.date) kept = 'on-chain supply from ' + previous.date
      const message = name + ' unavailable (' + failureReason(error) + '). Keeping ' + kept + '.'
      warnings.push({ source: name, message })
      return prune ? prune(previous, now) : previous
    }
  }
  const requests = [
    refresh('Bank of Canada', rates, prior.rows),
    refresh('Canada Gazette', notices, prior.data, expire),
    refresh('New York Fed', fedRates, prior.fedRows),
    refresh('Federal Register', usNotices, prior.usData, expireUS),
    refresh('ECB', euRates, prior.euRows),
    refresh('EBA', eba, prior.euData, expireEU),
    refresh('ESMA', esma, prior.euData, expireEU),
    refresh('Alpaca', articles, prior.writing),
    refresh('QCAD issuer', qcadFeed, prior.qcad),
    refresh('CADD issuer', caddFeed, prior.cadd),
    refresh('On-chain supply', supplyFeed, prior.supply),
  ]
  const [rows, data, fedRows, usData, euRows, ebaData, esmaData, writing, qcad, cadd, supply] =
    await Promise.all(requests)
  const euData = mergeEU(prior.euData, ebaData, esmaData)
  // A confirmed listing change invalidates totals from the old contract set.
  // A temporary problem fetching an issuer report does not block chain reads.
  if (contractDrift && !warnings.some((w) => w.source === 'On-chain supply')) {
    warnings.push({
      source: 'On-chain supply',
      message:
        'Issuer contract list changed. Keeping on-chain supply from ' + prior.supply.date + '.',
    })
  }
  // Keep expiry working even through a total outage. Never advance the date
  // on a stale feed just because another source refreshed successfully.
  if (
    warnings.length === requests.length &&
    data === prior.data &&
    usData === prior.usData &&
    euData === prior.euData
  )
    throw Error('No public source could be verified.')
  return {
    rows,
    data,
    fedRows,
    usData,
    euRows,
    euData,
    writing,
    qcad,
    cadd,
    supply: contractDrift ? prior.supply : supply,
    warnings,
  }
}

export function refreshReport(
  { rows, data, fedRows, usData, euRows, euData, writing, qcad, cadd, supply, warnings },
  checkedAt = new Date(),
) {
  const report = [
    '### Profile data checked ' + checkedAt.toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    '',
    '| Source | Latest data | Status |',
    '| --- | --- | --- |',
  ]
  for (const [source, date] of [
    ['Bank of Canada', rows.at(-1)[0]],
    ['Canada Gazette', data.asOf],
    ['New York Fed', fedRows.at(-1)[0]],
    ['Federal Register', usData.asOf],
    ['ECB', euRows.at(-1)[0]],
    ['EBA', euData.checked?.EBA ?? euData.asOf],
    ['ESMA', euData.checked?.ESMA ?? euData.asOf],
    ['Alpaca', writing.articles[0].date],
    ['QCAD issuer', qcad.observations.at(-1).date],
    ['CADD issuer', cadd.observations.at(-1).date],
    ['On-chain supply', supply.date],
  ]) {
    const fallback = warnings.some((warning) => warning.source === source)
    report.push(
      '| ' + source + ' | ' + date + ' | ' + (fallback ? 'Saved data' : 'Verified') + ' |',
    )
  }
  const day = checkedAt.toISOString().slice(0, 10)
  const age = (Date.parse(day) - Date.parse(cadd.observations.at(-1).date)) / 86400000
  report.push(
    '',
    'The saved supply snapshot was taken at ' +
      supply.checkedAt.slice(0, 16).replace('T', ' ') +
      ' UTC. Its timestamp advances on a balance change or a new UTC day.',
    '',
    'The CADD report is ' +
      age +
      (age === 1 ? ' calendar day' : ' calendar days') +
      ' old. Verification confirms the amounts in that publication.',
  )
  if (warnings.length)
    report.push('', '#### Retained data', '', ...warnings.map((w) => '- ' + w.message))
  return report.join('\n') + '\n'
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const snapshot = await refreshSources({
    rows: saved(),
    data: savedDocket(),
    fedRows: savedFed(),
    usData: savedUsDocket(),
    euRows: savedEuRates(),
    euData: savedEuDocket(),
    writing: savedWriting(),
    qcad: savedQcad(),
    cadd: savedCadd(),
    supply: savedSupply(),
  })
  const { rows, data, fedRows, usData, euRows, euData, writing, qcad, cadd, supply, warnings } =
    snapshot
  for (const warning of warnings) console.warn('::warning::' + warning.message)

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
  write('qcad.json', JSON.stringify(qcad, null, 2) + '\n')
  write('cadd.json', JSON.stringify(cadd, null, 2) + '\n')
  write('token-supply.json', JSON.stringify(supply, null, 2) + '\n')
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, refreshReport(snapshot))
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, 'verified=' + (warnings.length === 0) + '\n')
  console.log('CORRA through ' + rows.at(-1)[0] + '. Canada Gazette through ' + data.asOf + '.')
  console.log(
    'EFFR through ' + fedRows.at(-1)[0] + '. Federal Register through ' + usData.asOf + '.',
  )
  console.log('€STR through ' + euRows.at(-1)[0] + '. EBA and ESMA through ' + euData.asOf + '.')
  console.log('Alpaca articles through ' + writing.articles[0].date + '.')
  console.log(
    'QCAD issuer data through ' +
      qcad.observations.at(-1).date +
      '. CADD issuer data through ' +
      cadd.observations.at(-1).date +
      '.',
  )
  console.log('On-chain supply observed at ' + supply.checkedAt + '.')
}
