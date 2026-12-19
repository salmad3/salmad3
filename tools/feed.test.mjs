import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseList, snapshot, savedDocket, expire, easternDay } from './docket.mjs'
import { calendarName } from './singles.mjs'
import { calendar } from './calendar.mjs'
import { read, saved } from './data.mjs'
import { csvString } from './editions.mjs'
import { fetchRates } from './refresh.mjs'

test('Published CSV windows contain the same observations as the full history', () => {
  const rows = saved()
  for (const n of [20, 60]) assert.equal(read('data/overnight-' + n + '.csv'), csvString(rows.slice(-n)))
  for (const [, target, corra, p05, p25, p75, p95, volume] of rows) {
    assert.ok(target > 0 && p05 <= p25 && p25 <= corra && corra <= p75 && p75 <= p95)
    assert.ok(Number.isSafeInteger(volume) && volume > 0)
  }
})

test('Valet preserves fractional basis points and rejects stale or incomplete histories', async (t) => {
  const keys = [
    'V39079',
    'AVG.INTWO',
    ...[5, 25, 75, 95].map((p) => 'CORRA_RATE_AT_PERCENTILE_' + p),
    'CORRA_TOTAL_VOLUME',
  ]
  const today = Date.parse(easternDay(new Date()))
  const date = (daysAgo) => new Date(today - daysAgo * 86400000).toISOString().slice(0, 10)
  const fields = ['2.50', '2.497', '2.42', '2.484', '2.524', '2.55', '71234567890']
  const observations = Array.from({ length: 120 }, (_, i) => ({
    d: date(120 - i),
    ...Object.fromEntries(keys.map((k, j) => [k, { v: fields[j] }])),
  }))
  const good = { observations, seriesDetail: Object.fromEntries(keys.map((k) => [k, {}])) }
  let response = good
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => response }))
  const next = await fetchRates()
  assert.equal(next.length, 120)
  assert.deepEqual(next.at(-1), [date(1), 250, 249.7, 242, 248.4, 252.4, 255, 71234567890])
  const prior = structuredClone(next)
  prior.at(-1)[0] = date(0)
  await assert.rejects(() => fetchRates(prior), /Stale or incomplete/)
  for (const mutate of [
    (r) => delete r[0]['AVG.INTWO'],
    (r) => (r[0].d = r[1].d),
    (r) => (r[0].CORRA_TOTAL_VOLUME.v = '-2'),
    (r) => (r[0].CORRA_RATE_AT_PERCENTILE_25.v = '2.51'),
    (r) => r.shift(),
    (r) => r.forEach((row, i) => (row.d = date(130 - i))),
  ]) {
    response = structuredClone(good)
    mutate(response.observations)
    await assert.rejects(() => fetchRates())
  }
})

const page = (row) =>
  '<table><caption>Open consultations</caption><thead><tr><th>Date</th><th>Title</th><th>Deadline</th></tr></thead><tbody>' +
  row +
  '</tbody></table>'
const winter =
  '<tr><td data-order="2026-06-05">December&nbsp;19, 2026</td><td><a href="/rp-pr/p1/2026/2026-12-19/html/reg1-eng.html">One &amp; two</a></td><td>January&nbsp;18,&nbsp;2027 11:59&nbsp;pm EST</td></tr>'
const summer =
  '<tr><td>July 1, 2026</td><td><a href="/rp-pr/p1/2026/2026-07-01/html/reg2-eng.html">Summer</a></td><td>August 11, 2026 12:30 pm EDT</td></tr>'
test('Uses the public date, filters future listings, and stops exactly at the published time', () => {
  const list = parseList(page(winter + summer))
  assert.equal(list[0].title, 'One & two')
  assert.equal(list[0].deadline, '2027-01-19T04:59:00.000Z')
  assert.equal(list[1].deadline, '2026-08-11T16:30:00.000Z')
  for (const [date, count] of [
    ['2026-12-19T04:59:59Z', 0],
    ['2026-12-19T05:00:00Z', 1],
    ['2027-01-19T04:58:59Z', 1],
    ['2027-01-19T04:59:00Z', 0],
  ]) {
    assert.equal(snapshot(list, new Date(date)).events.length, count)
  }
})
test('A change increments a revision without shifting other timestamps', () => {
  const list = parseList(page(winter))
  const first = snapshot(list, new Date('2026-12-24T12:30Z'))
  const later = new Date('2026-12-24T14:45Z')
  assert.deepEqual(snapshot(list, later, first), first)
  const revision = snapshot(
    parseList(page(winter.replace('January&nbsp;18', 'January&nbsp;21'))),
    later,
    first,
  )
  assert.equal(revision.events[0].sequence, 1)
  assert.equal(revision.events[0].updated, later.toISOString())
  assert.throws(() => snapshot([], later, first))
})
test('Rejects malformed results, duplicates and off-site links', () => {
  for (const row of [
    '',
    '<tr></tr>',
    winter + winter,
    winter.replace('EST', 'EDT'),
    winter.replace('EST', 'UTC'),
    winter.replace('19,', '41,'),
    winter.replace('href="/', 'href="https://example.org/'),
    winter.replace('reg1', '../reg1'),
  ])
    assert.throws(() => parseList(page(row)))
})

test('The calendar feed and individual files exactly match their Gazette records', () => {
  const data = savedDocket()
  assert.equal(read('data/docket.ics'), calendar(data.events))
  for (const [i, e] of data.events.entries()) {
    assert.ok(e.opens <= data.asOf && data.asOf <= e.closes)
    assert.equal(read('data/deadlines/' + calendarName(e)), calendar([e]))
    assert.ok(!i || data.events[i - 1].deadline <= e.deadline)
  }
})

test('Offline expiry never advances the last verification or extends a deadline', () => {
  const initial = snapshot(parseList(page(winter)), new Date('2027-01-18T18:00Z'))
  assert.equal(expire(initial, new Date('2027-01-19T04:58Z')), initial)
  const pruned = expire(initial, new Date('2027-01-19T04:59Z'))
  assert.ok(pruned.expiredOffline)
  assert.equal(pruned.asOf, initial.asOf)
  assert.deepEqual(pruned.events, [])
  assert.ok(!calendar(pruned.events).includes('BEGIN:VEVENT'))
})
