import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fedAnnouncement, fedComparison, fedCSV, fedSources, fetchFed, savedFed } from './fed.mjs'

const rows = savedFed()

test('EFFR histories agree and official downloads identify the same dates', () => {
  assert.equal(
    readFileSync(new URL('../data/effr-60.csv', import.meta.url), 'utf8'),
    fedCSV(rows.slice(-60)),
  )
  assert.equal(rows.length, 120)
  const csv = new URL(fedSources(rows))
  assert.equal(csv.origin, 'https://markets.newyorkfed.org')
  assert.equal(csv.searchParams.get('startDate'), rows[0][0])
  assert.equal(csv.searchParams.get('endDate'), rows.at(-1)[0])
  for (const event of fedComparison(rows).events) {
    const first = rows.findIndex((r) => r[0] === event.d)
    const sample = rows.slice(first, first + event.spreads.length)
    assert.ok(sample.every((r) => r[8] === event.lower && r[9] === event.upper))
    assert.equal(
      event.matching,
      sample.filter((r) => event.lower <= r[2] && r[2] <= event.upper).length,
    )
  }
})

test('NY Fed refresh preserves rate precision, dollars and target boundaries and rejects broken series', async (t) => {
  const today = Date.parse(
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(new Date()),
  )
  const date = (days) => new Date(today - days * 86400000).toISOString().slice(0, 10)
  const input = Array.from({ length: 120 }, (_, i) => ({
    effectiveDate: date(i + 1),
    type: 'EFFR',
    percentRate: 4.11,
    targetRateFrom: 4,
    targetRateTo: 4.25,
    volumeInBillions: 85,
    percentPercentile1: 4,
    percentPercentile25: 4.1,
    percentPercentile75: 4.13,
    percentPercentile99: 4.2,
  }))
  let refRates = input
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ refRates }) }))
  const prior = await fetchFed()
  assert.deepEqual(prior.at(-1), [date(1), 412.5, 411, 400, 410, 413, 420, 85e9, 400, 425])
  for (const change of [
    (r) => r.pop(),
    (r) => (r[0].effectiveDate = date(-1)),
    (r) => (r[0].effectiveDate = date(2)),
    (r) => (r[0].type = 'SOFR'),
    (r) => (r[0].volumeInBillions = null),
    (r) => (r[0].targetRateFrom = 4.26),
    (r) => (r[0].targetRateTo = null),
    (r) => (r[0].percentPercentile25 = 4.12),
    (r) => r.forEach((item, i) => (item.effectiveDate = date(i + 10))),
  ]) {
    refRates = structuredClone(input)
    change(refRates)
    await assert.rejects(() => fetchFed())
  }
  refRates = structuredClone(input)
  refRates[0].percentRate = 4.12
  assert.equal((await fetchFed(prior)).at(-1)[2], 412)
  refRates.forEach((item, i) => (item.effectiveDate = date(i + 2)))
  await assert.rejects(() => fetchFed(prior), /Stale or incomplete/)
})

function period(n, lower, upper, values) {
  return values.map((effr, i) => [
    'day' + (n + i),
    (lower + upper) / 2,
    effr,
    0,
    0,
    0,
    0,
    90e9,
    lower,
    upper,
  ])
}
test('EFFR spreads use the midpoint while range counts include both endpoints', () => {
  const history = [
    ...period(1, 350, 375, [363]),
    ...period(2, 375, 400, [375, 400, 401, 390]),
    ...period(6, 400, 425, [414, 415, 399]),
  ]
  const { count, events, label } = fedComparison(history)
  assert.equal(count, 3)
  assert.equal(label, 'Effective')
  assert.deepEqual(
    events.map((e) => e.d),
    ['day2', 'day6'],
  )
  assert.deepEqual(
    events.map((e) => e.matching),
    [2, 2],
  )
  assert.deepEqual(events[0].spreads, [-12.5, 12.5, 13.5])
  assert.deepEqual(events[1].spreads, [1.5, 2.5, -13.5])
  const narrower = fedComparison([...history, ...period(9, 405, 420, [414])])
  assert.equal(narrower.count, 1)
  assert.deepEqual(
    narrower.events.map((e) => e.d),
    ['day6', 'day9'],
  )
})

test('A long hold compares adjacent six-session windows without claiming a target change', () => {
  const flat = period(1, 400, 425, Array(120).fill(411))
  const { events, label, count } = fedComparison(flat)
  assert.equal(label, 'Starting')
  assert.equal(count, 6)
  assert.deepEqual(
    events.map((e) => e.d),
    ['day109', 'day115'],
  )
  assert.ok(events.every((e) => e.move === 0))
  const firstMove = fedComparison([...flat, ...period(121, 375, 400, [389])])
  assert.equal(firstMove.count, 1)
  assert.equal(firstMove.events.length, 1)
  assert.equal(firstMove.events[0].move, -25)
})

test('Only verified effective dates link to FOMC statements', () => {
  for (const [effective, announcement] of [
    ['2026-09-17', '20260916'],
    ['2026-12-10', '20261209'],
  ])
    assert.equal(
      fedAnnouncement(effective),
      'https://www.federalreserve.gov/newsevents/pressreleases/monetary' + announcement + 'a.htm',
    )
  assert.equal(fedAnnouncement('2026-12-09'), null)
  assert.equal(fedAnnouncement('2027-01-01'), null)
})
