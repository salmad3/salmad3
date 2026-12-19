import { readFileSync } from 'node:fs'

// ECB statistics use the underlying trade date for each €STR observation.
// https://data.ecb.europa.eu/data/datasets/est/data-information
export const estr =
  'https://www.ecb.europa.eu/stats/financial_markets_and_interest_rates/euro_short-term_rate/html/index.en.html'
export const dfr =
  'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html'
const api = 'https://data-api.ecb.europa.eu/service/data/'
const benchmark = 'EST/B.EU000A2X2A25.WT'
const rates = benchmark + '+TT+R25+R75+NB+NT'
const facility = 'FM/D.U2.EUR.4F.KR.DFR.LEV'
const sessions = 120
const day = 86400000
const header =
  'trade_date,deposit_facility_bp,estr_bp,p25_bp,p75_bp,active_banks,transactions,volume_eur'

export const euCSV = (rows) => [header, ...rows.map((row) => row.join(','))].join('\n') + '\n'
export const euSources = (rows) =>
  api +
  benchmark +
  '?startPeriod=' +
  rows[0][0] +
  '&endPeriod=' +
  rows.at(-1)[0] +
  '&format=csvdata'

function validate(rows) {
  if (rows.length !== sessions) throw Error('Incomplete €STR history')
  let prior
  for (const row of rows) {
    const [date, , , p25, p75, banks, trades, volume] = row
    const stamp = Date.parse(date)
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(stamp) ||
      new Date(stamp).toISOString().slice(0, 10) !== date ||
      [0, 6].includes(new Date(stamp).getUTCDay()) ||
      (prior !== undefined && (stamp <= prior || stamp - prior > day * 5))
    )
      throw Error('Invalid €STR trade dates')
    prior = stamp
    // The published percentile rates are less precise than the trimmed mean.
    if (
      row.length !== 8 ||
      !row.slice(1).every(Number.isFinite) ||
      p25 > p75 ||
      trades < banks ||
      ![banks, trades, volume].every((v) => Number.isSafeInteger(v) && v > 0)
    )
      throw Error('Invalid €STR observation')
  }
  return rows
}

export function savedEuRates() {
  const raw = readFileSync(new URL('../data/estr.csv', import.meta.url), 'utf8')
  const rows = raw
    .trimEnd()
    .split('\n')
    .slice(1)
    .map((line) => line.split(',').map((field, i) => (i ? Number(field) : field)))
  if (euCSV(rows) !== raw) throw Error('Invalid €STR CSV')
  return validate(rows)
}

// SDMX-JSON keys are indexes into the series and time dimensions. Resolve them
// independently for each response. ECB series order can differ from request order.
async function load(path, count, units) {
  const res = await fetch(api + path + '?lastNObservations=' + count + '&format=jsondata', {
    signal: AbortSignal.timeout(30000),
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
  })
  if (!res.ok) throw Error('ECB returned HTTP ' + res.status)
  const { dataSets, structure } = await res.json()
  const { dimensions, attributes } = structure
  const time = dimensions.observation[0]
  if (time.id !== 'TIME_PERIOD' || time.values.length !== count || dataSets.length !== 1)
    throw Error('Incomplete ECB dates')
  const result = new Map()
  for (const [key, series] of Object.entries(dataSets[0].series)) {
    const indices = key.split(':')
    const id = dimensions.series.map((dim, i) => dim.values[indices[i]].id).join('.')
    const unit = (name) => {
      const pos = attributes.series.findIndex((attr) => attr.id === name)
      return attributes.series[pos]?.values[series.attributes[pos]]?.id
    }
    const actual = (unit('UNIT_MEASURE') ?? unit('UNIT')) + '/' + unit('UNIT_MULT')
    if (result.has(id) || units[id] !== actual) throw Error('Unexpected ECB series or units')
    const values = new Map()
    for (const [i, obs] of Object.entries(series.observations)) {
      const date = time.values[i].id
      if (!Number.isFinite(obs[0]) || values.has(date)) throw Error('Invalid ECB value')
      values.set(date, obs[0])
    }
    if (values.size !== count) throw Error('Incomplete ECB series')
    result.set(id, values)
  }
  if (result.size !== Object.keys(units).length) throw Error('Missing ECB series')
  return result
}

const bp = (value) => Number((value * 100).toFixed(6))

export async function fetchEuRates(priorRows = [], now = new Date()) {
  // DFR is a daily calendar series. Get enough history to include weekends
  // and TARGET closing days, then match the exact deposit rate on each trade date.
  const [trades, policy] = await Promise.all([
    load(rates, sessions, {
      'B.EU000A2X2A25.WT': 'PC/0',
      'B.EU000A2X2A25.R25': 'PC/0',
      'B.EU000A2X2A25.R75': 'PC/0',
      'B.EU000A2X2A25.NB': '_Z/0',
      'B.EU000A2X2A25.NT': '_Z/0',
      'B.EU000A2X2A25.TT': 'EUR/6',
    }),
    load(facility, 220, { 'D.U2.EUR.4F.KR.DFR.LEV': 'PCPA/0' }),
  ])
  const dfrByDate = policy.get('D.U2.EUR.4F.KR.DFR.LEV')
  const series = (code) => trades.get('B.EU000A2X2A25.' + code)
  const dates = series('WT')
  const rows = [...dates.keys()]
    .sort()
    .map((date) => [
      date,
      bp(dfrByDate.get(date)),
      bp(dates.get(date)),
      bp(series('R25').get(date)),
      bp(series('R75').get(date)),
      series('NB').get(date),
      series('NT').get(date),
      series('TT').get(date) * 1e6,
    ])
  validate(rows)
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now)
  const latest = rows.at(-1)[0]
  if (
    latest >= today ||
    Date.parse(today) - Date.parse(latest) > 7 * day ||
    priorRows.some(([date]) => date >= rows[0][0] && !dates.has(date))
  )
    throw Error('Stale or incomplete €STR dates')
  return rows
}
