// Refresh local snapshots. Only the workflow's final step can publish them.
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { base, saved } from './data.mjs'
import { fetchRates } from './refresh.mjs'
import { live, savedDocket, expire } from './docket.mjs'
import { csvString } from './editions.mjs'
import { calendar } from './calendar.mjs'
import { syncCalendars } from './singles.mjs'

export async function refreshSources(history, prior, { rates = fetchRates, notices = live, now } = {}) {
  const [bank, gazette] = await Promise.allSettled([rates(history), notices(prior)])
  const data = gazette.status === 'fulfilled' ? gazette.value : expire(prior, now)
  const warnings = []
  if (bank.status === 'rejected')
    warnings.push('Bank of Canada unavailable. Keeping rates through ' + history.at(-1)[0] + '.')
  if (gazette.status === 'rejected')
    warnings.push('Gazette unavailable. Keeping unexpired entries from ' + prior.asOf + '.')
  // Surface an outage to the maintainer, but allow expiry even if both feeds are down.
  if (warnings.length === 2 && data === prior) throw Error('Neither public source could be verified.')
  return { rows: bank.status === 'fulfilled' ? bank.value : history, data, warnings }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { rows, data, warnings } = await refreshSources(saved(), savedDocket())
  for (const warning of warnings) console.warn('::warning::' + warning)
  const feed = calendar(data.events)
  syncCalendars(data.events)
  for (const n of [20, 60, 120]) {
    const path = base + 'data/overnight' + (n < 120 ? '-' + n : '') + '.csv'
    writeFileSync(path, csvString(rows.slice(-n)))
  }
  writeFileSync(base + 'data/docket.json', JSON.stringify(data, null, 2) + '\n')
  writeFileSync(base + 'data/docket.ics', feed)
  console.log('Rates through ' + rows.at(-1)[0] + '. Gazette through ' + data.asOf + '.')
}
