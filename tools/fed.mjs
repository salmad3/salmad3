import { readFileSync } from 'node:fs'

export const effr = 'https://www.newyorkfed.org/markets/reference-rates/effr'
export const fedTerms = 'https://www.newyorkfed.org/privacy/termsofuse'
// Prescribed attribution from the reference rate section of fedTerms.
export const fedNotice =
  'The Effective Federal Funds Rate (EFFR) is subject to the Terms of Use posted at newyorkfed.org. The New York Fed is not responsible for publication of the EFFR by salmad3, does not sanction or endorse any particular republication, and has no liability for your use.'
const api = 'https://markets.newyorkfed.org/api/rates/unsecured/effr/'
const length = 120
const day = 86400000
const header =
  'effective_date,target_midpoint_bp,effr_bp,p01_bp,p25_bp,p75_bp,p99_bp,volume_usd,target_lower_bp,target_upper_bp'
export const fedCSV = (rows) => [header, ...rows.map((row) => row.join(','))].join('\n') + '\n'

// Request a fixed date span so a historical profile still opens its original window.
export const fedSources = (rows) =>
  api + 'search.csv?startDate=' + rows[0][0] + '&endDate=' + rows.at(-1)[0]

// A target range becomes effective after its announcement. Use only dates verified
// in the paired FOMC implementation notes. Other dates link to the NY Fed data.
export function fedAnnouncement(date) {
  const issue = { '2026-09-17': '20260916', '2026-12-10': '20261209' }[date]
  return issue
    ? 'https://www.federalreserve.gov/newsevents/pressreleases/monetary' + issue + 'a.htm'
    : null
}

function validate(rows) {
  if (rows.length !== length) throw Error('Incomplete federal funds history')
  let prior
  for (const row of rows) {
    const [date, mid, rate, a, b, c, d, volume, lower, upper] = row
    const stamp = Date.parse(date)
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(stamp) ||
      new Date(stamp).toISOString().slice(0, 10) !== date ||
      (prior !== undefined && (stamp <= prior || stamp - prior > 5 * day))
    )
      throw Error('Invalid or missing EFFR dates')
    prior = stamp
    if (
      row.length !== 10 ||
      !row.slice(1).every(Number.isFinite) ||
      !Number.isSafeInteger(volume) ||
      volume <= 0 ||
      lower > upper ||
      mid !== (lower + upper) / 2 ||
      !(a <= b && b <= rate && rate <= c && c <= d)
    )
      throw Error('Invalid federal funds observation')
  }
  return rows
}
export function savedFed() {
  const raw = readFileSync(new URL('../data/effr.csv', import.meta.url), 'utf8')
  const rows = raw
    .trimEnd()
    .split('\n')
    .slice(1)
    .map((line) => line.split(',').map((field, i) => (i ? Number(field) : field)))
  if (fedCSV(rows) !== raw) throw Error('Invalid federal funds CSV')
  return validate(rows)
}

function bp(n) {
  if (!Number.isFinite(n)) throw Error('Missing EFFR rate or target')
  return Number((100 * n).toFixed(6))
}
export async function fetchFed(priorRows = []) {
  const response = await fetch(api + 'last/' + length + '.json', {
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
    credentials: 'omit',
  })
  if (!response.ok) throw Error('New York Fed returned HTTP ' + response.status)
  const data = await response.json()
  if (!Array.isArray(data?.refRates)) throw Error('Unexpected New York Fed response')
  const rows = data.refRates
    .map((r) => {
      if (r.type !== 'EFFR' || !Number.isFinite(r.volumeInBillions))
        throw Error('Unexpected rate or volume')
      const low = bp(r.targetRateFrom),
        high = bp(r.targetRateTo)
      return [
        r.effectiveDate,
        (low + high) / 2,
        bp(r.percentRate),
        ...[1, 25, 75, 99].map((n) => bp(r['percentPercentile' + n])),
        Math.round(r.volumeInBillions * 1e9),
        low,
        high,
      ]
    })
    .sort((a, b) => a[0].localeCompare(b[0]))
  validate(rows)
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(new Date())
  const latest = rows.at(-1)[0]
  const dates = new Set(rows.map((r) => r[0]))
  if (
    latest > today ||
    Date.parse(today) - Date.parse(latest) > 7 * day ||
    priorRows.some(([date]) => date >= rows[0][0] && !dates.has(date))
  )
    throw Error('Stale or incomplete EFFR observations')
  return rows
}

// The policy target is a range. Distances use its arithmetic midpoint while
// the count includes observations exactly on either boundary.
export function fedComparison(rows) {
  const changes = []
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][8] !== rows[i - 1][8] || rows[i][9] !== rows[i - 1][9]) changes.push(i)
  }
  const shifted = changes.length > 0
  const starts = shifted ? changes.slice(-2) : [rows.length - 12, rows.length - 6]
  const count = Math.min(6, ...starts.map((i, j) => (starts[j + 1] ?? rows.length) - i))
  const events = starts.map((i) => {
    const window = rows.slice(i, i + count)
    const [d, t, , , , , , , lower, upper] = rows[i]
    return {
      d,
      t,
      lower,
      upper,
      move: shifted ? +(t - rows[i - 1][1]).toFixed(6) : 0,
      spreads: window.map((r) => +(r[2] - r[1]).toFixed(6)),
      matching: window.filter((r) => r[2] >= r[8] && r[2] <= r[9]).length,
      meanVol: window.reduce((sum, r) => sum + r[7], 0) / count,
    }
  })
  const summary = !shifted
    ? 'Compare the last two six-session windows'
    : events.length === 1
      ? 'After the latest target range change'
      : 'Compare the last two target range changes'
  return { events, count, label: shifted ? 'Effective' : 'Starting', summary }
}
