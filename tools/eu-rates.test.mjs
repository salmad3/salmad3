import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { savedEuRates, fetchEuRates, euSources, euCSV } from './eu-rates.mjs'

test('the 60-session ECB download is the plotted window of the 120-session series', () => {
  const history = savedEuRates()
  const window = history.slice(-60)
  assert.equal(history.length, 120)
  assert.equal(readFileSync(new URL('../data/estr-60.csv', import.meta.url), 'utf8'), euCSV(window))
  const url = new URL(euSources(window))
  assert.equal(url.origin, 'https://data-api.ecb.europa.eu')
  assert.equal(url.pathname, '/service/data/EST/B.EU000A2X2A25.WT')
  assert.equal(url.searchParams.get('startPeriod'), window[0][0])
  assert.equal(url.searchParams.get('endPeriod'), window.at(-1)[0])
  assert.equal(url.searchParams.get('format'), 'csvdata')
})

// Independent SDMX time axes. Calendar dates descend and include weekends.
// Business dates ascend, with the final trade on Thursday, 17 December.
const asOf = new Date('2026-12-18T11:00Z')
const calendar = Array.from({ length: 220 }, (_, i) =>
  new Date(asOf - i * 86400000).toISOString().slice(0, 10),
)
const sessions = calendar
  .slice(1)
  .filter((d) => ![0, 6].includes(new Date(d).getUTCDay()))
  .slice(0, 120)
  .reverse()
const ids = (values) => values.map((id) => ({ id }))

function fixture(policy) {
  const dates = policy ? calendar : sessions
  const series = {}
  const keys = policy
    ? [['LEV', 0, 0, 2.5]]
    : [
        ['NB', 0, 0, 47],
        ['TT', 1, 1, 62127],
        ['R25', 2, 0, 2.41],
        ['NT', 0, 0, 870],
        ['WT', 2, 0, 2.443],
        ['R75', 2, 0, 2.46],
      ]
  const prefix = policy ? 'D.U2.EUR.4F.KR.DFR' : 'B.EU000A2X2A25'
  const dimensions = prefix.split('.').map((id) => ({ values: ids([id]) }))
  keys.forEach(([, unit, mult, value], index) => {
    const key = [...dimensions.map(() => 0), index].join(':')
    series[key] = {
      attributes: [unit, mult],
      observations: Object.fromEntries(
        dates.map((date, i) => [i, [policy && date < '2026-09-16' ? 2.25 : value]]),
      ),
    }
  })
  return {
    dataSets: [{ series }],
    structure: {
      dimensions: {
        series: [...dimensions, { values: ids(keys.map((k) => k[0])) }],
        observation: [{ id: 'TIME_PERIOD', values: ids(dates) }],
      },
      attributes: {
        series: [
          {
            id: policy ? 'UNIT' : 'UNIT_MEASURE',
            values: ids(policy ? ['PCPA'] : ['_Z', 'EUR', 'PC']),
          },
          { id: 'UNIT_MULT', values: ids(['0', '6']) },
        ],
      },
    },
  }
}

test('€STR joins the effective DFR by date and converts percentages and millions precisely', async (t) => {
  const policy = fixture(true)
  let trades = fixture(false)
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).origin, 'https://data-api.ecb.europa.eu')
    assert.equal(options.redirect, 'error')
    return { ok: true, json: async () => (url.includes('/FM/') ? policy : trades) }
  })
  const rows = await fetchEuRates([], asOf)
  assert.deepEqual(rows.at(-1), ['2026-12-17', 250, 244.3, 241, 246, 47, 870, 62127000000])
  assert.equal(rows.find((r) => r[0] === '2026-09-15')[1], 225)
  assert.equal(rows.find((r) => r[0] === '2026-09-16')[1], 250)
  await assert.rejects(fetchEuRates([], new Date('2026-12-17T12:00Z')), /Stale/)
  await assert.rejects(fetchEuRates([], new Date('2026-12-28T12:00Z')), /Stale/)
  await assert.rejects(fetchEuRates([['2026-12-18']], asOf), /Stale/)
  for (const change of [
    (series) => delete series['0:0:3'],
    (series) => delete series['0:0:1'].observations[2],
    (series) => (series['0:0:1'].attributes[1] = 0),
    (series) => (series['0:0:4'].observations[0] = [null]),
    (series) => (series['0:0:5'].observations[1] = [2.35]),
    (series) => (series['0:0:3'].observations[1] = [0]),
  ]) {
    trades = fixture(false)
    change(trades.dataSets[0].series)
    await assert.rejects(fetchEuRates([], asOf))
  }
  trades = fixture(false)
  // The ECB has published negative rates. Preserve signs and tenths of a basis point.
  const latest = trades.dataSets[0].series
  latest['0:0:2'].observations[119] = [-0.54]
  latest['0:0:4'].observations[119] = [-0.523]
  latest['0:0:5'].observations[119] = [-0.51]
  policy.dataSets[0].series['0:0:0:0:0:0:0'].observations[1] = [-0.5]
  assert.deepEqual((await fetchEuRates([], asOf)).at(-1).slice(1, 5), [-50, -52.3, -54, -51])
  policy.structure.dimensions.observation[0].values[1].id = '2025-12-17'
  await assert.rejects(fetchEuRates([], asOf), /Invalid €STR observation/)
})

test('ECB retries only the timed-out response and gives it a fresh deadline', async (t) => {
  const trades = []
  let policy = 0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.includes('/FM/')) {
      policy++
      return Response.json(fixture(true))
    }
    trades.push(options.signal)
    if (trades.length === 1)
      return {
        ok: true,
        json: async () => {
          throw new DOMException('slow body', 'TimeoutError')
        },
      }
    return Response.json(fixture(false))
  })
  assert.equal((await fetchEuRates([], asOf)).at(-1)[0], '2026-12-17')
  assert.equal(policy, 1)
  assert.equal(trades.length, 2)
  assert.notEqual(trades[0], trades[1])
})
