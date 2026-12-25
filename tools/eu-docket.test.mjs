import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  snapshot,
  sources,
  live,
  merge,
  ListingError,
  savedEuDocket,
  expire,
  calendar,
  calendarName,
  syncCalendars,
  euroLabel,
  validateDocket,
} from './eu-docket.mjs'

const now = new Date('2026-12-19T17:00Z')
const bank = {
  title: 'Consultation on Guidelines on capital & reserves',
  agency: 'EBA',
  opens: '2026-11-05',
  closes: '2027-03-15',
  url: 'https://www.eba.europa.eu/publications-and-media/events/buffers',
}
const market = {
  title: 'Call for evidence on clearing',
  agency: 'ESMA',
  opens: '2026-12-18',
  closes: '2027-01-05',
  url: 'https://www.esma.europa.eu/press-news/consultations/clearing',
}
const document = (agency, body) =>
  '<html><head><link rel="canonical" href="' +
  sources[agency] +
  '"></head><body><h1>Consultations</h1>' +
  body +
  '</body></html>'
const ebaCard = (slug, date) => {
  const href = '/publications-and-media/events/' + slug
  return (
    '<article data-element="event-teaser" class="teaser-event-calendar--consultation">' +
    '<a href="' +
    href +
    '" data-field="date">' +
    date +
    '</a><h3><a rel="bookmark" href="' +
    href +
    '"><span>Consultation on Guidelines on capital &amp; reserves</span></a><small>(EBA/CP)</small></h3></article>'
  )
}
const esmaRow = (slug, dates) =>
  '<table><tr><td headers="view-field-consultation-date-1-table-column">' +
  dates +
  '</td><td headers="view-title-table-column"><a href="/press-news/consultations/' +
  slug +
  '">Call for evidence on clearing</a></td></tr></table>'
const total = (n) => '<span class="total-consultations">' + n + '</span>'
const next = '<a href="?page=1" rel="next">Next</a>'
const pages = {
  [sources.EBA]: document(
    'EBA',
    ebaCard('buffers', '<div>5 Nov</div><div>15 Mar</div><div>2026 - 2027</div>') + next,
  ),
  [sources.EBA + '?page=1']: document(
    'EBA',
    '<article data-element="event-teaser" class="teaser-event-calendar--discussion"></article>' +
      ebaCard('risk', '15 Nov 19 Dec 2026') +
      ebaCard('expired', '1 Sep 18 Dec 2026') +
      next,
  ),
  [sources.ESMA]: document(
    'ESMA',
    total(60) +
      esmaRow('upcoming', 'From 21/12/2026 to 19/02/2027') +
      esmaRow('closed', 'From 18/12/2026 to 18/12/2026') +
      next,
  ),
  // The last row opened over a year ago, so the rest of the archive is not needed.
  [sources.ESMA + '?page=1']: document(
    'ESMA',
    total(60) +
      esmaRow('clearing', 'From 18/12/2026 to 05/01/2027') +
      esmaRow('archive', 'From 18/12/2025 to 30/01/2026') +
      next,
  ),
}

test('the two EU registers paginate by their own ordering, with inclusive closing days', async (t) => {
  const requested = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.redirect, 'error')
    requested.push(url)
    assert.ok(Object.hasOwn(pages, url))
    return new Response(pages[url], { headers: { 'content-type': 'text/html; charset=utf-8' } })
  })
  const d = await live(null, now)
  assert.deepEqual(requested.sort(), Object.keys(pages).sort())
  assert.deepEqual(
    d.events.map((e) => e.closes),
    ['2026-12-19', '2027-01-05', '2027-03-15'],
  )
  assert.deepEqual(d.events.slice(1), snapshot([bank, market], now).events)
  assert.equal(euroLabel(d.events[1]), 'Clearing')
  assert.equal(euroLabel(d.events[2]), 'Capital & reserves')
})

test('incomplete, misdirected and inconsistent listing pages are rejected', async (t) => {
  let patch
  t.mock.method(
    globalThis,
    'fetch',
    async (url) =>
      new Response(patch[url] ?? pages[url], { headers: { 'content-type': 'text/html' } }),
  )
  for (const [url, from, to] of [
    [sources.EBA, '</html>', ''],
    [sources.ESMA, '<h1>Consultations', '<h1>Home'],
    [sources.ESMA, next, ''],
    [sources.ESMA, '21/12/2026', '17/12/2026'],
    [sources.ESMA + '?page=1', '>60<', '>61<'],
    [sources.ESMA + '?page=1', pages[sources.ESMA + '?page=1'], pages[sources.ESMA]],
    [sources.EBA, '15 Mar', '30 Feb'],
    [sources.EBA, '/events/buffers', '/events/other'],
    [sources.ESMA + '?page=1', '/press-news/consultations/clearing', '//example.com/phishing'],
    [sources.ESMA + '?page=1', '05/01/2027', '31/04/2027'],
    [sources.EBA + '?page=1', '18 Dec', '21 Dec'],
  ]) {
    patch = { [url]: pages[url].replace(from, to) }
    await assert.rejects(live(null, now), ListingError)
  }
})

test('one authority refreshes while the other keeps its last verified entries and date', async (t) => {
  const old = snapshot([bank, market], now)
  const later = new Date('2026-12-20T09:00Z')
  let down
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.ok(!url.startsWith(sources[down]), 'the other authority was queried')
    return new Response(pages[url], { headers: { 'content-type': 'text/html' } })
  })
  for (const [agency, other] of [
    ['EBA', 'ESMA'],
    ['ESMA', 'EBA'],
  ]) {
    down = other
    const d = await live(old, later, [agency])
    assert.deepEqual(d.checked, { ...old.checked, [agency]: '2026-12-20' })
    assert.equal(d.asOf, '2026-12-19')
    const kept = (docket) => docket.events.filter((e) => e.agency === other)
    assert.deepEqual(kept(d), kept(old))
  }
  assert.throws(() => snapshot([market], later, old, ['EBA']), /authority/)
  assert.throws(() => snapshot([bank], now, null, ['EBA']), /authority/)
})

test('merged authorities show the older verification date', () => {
  const old = snapshot([bank, market], now)
  const later = new Date('2026-12-20T09:00Z')
  const added = { ...bank, url: bank.url + '-new', opens: '2026-12-20' }
  const eba = snapshot([bank, added], later, old, ['EBA'])
  const esma = snapshot([{ ...market, closes: '2027-01-09' }], later, old, ['ESMA'])
  assert.equal(merge(old, old, old), old)
  const partial = merge(old, eba, old)
  assert.equal(partial.asOf, '2026-12-19')
  assert.equal(partial.events.length, 3)
  const both = merge(old, eba, esma)
  assert.equal(both.asOf, '2026-12-20')
  assert.deepEqual(
    both.events.map((e) => [e.agency, e.closes]),
    [
      ['ESMA', '2027-01-09'],
      ['EBA', '2027-03-15'],
      ['EBA', '2027-03-15'],
    ],
  )
  assert.equal(merge(old, eba, expire(old, new Date('2027-01-05T23:00Z'))).expiredOffline, true)
})

test('snapshots from before separate checks remain readable', () => {
  const { checked, ...old } = snapshot([bank, market], now)
  assert.equal(validateDocket(old), old)
  const d = snapshot([bank], new Date('2026-12-20T09:00Z'), old, ['EBA'])
  assert.deepEqual(d.checked, { ESMA: '2026-12-19', EBA: '2026-12-20' })
})

test('EU records retain identity and revise calendars only when a listing changes', () => {
  const old = snapshot([bank, market], now)
  const later = new Date('2026-12-20T09:00Z')
  const reordered = snapshot([market, bank], later, old)
  assert.deepEqual(old.events, reordered.events)
  const revised = snapshot([{ ...market, closes: '2027-01-09' }, bank], later, old)
  assert.equal(calendarName(revised.events[0]), calendarName(old.events[0]))
  assert.equal(revised.events[0].sequence, 1)
  assert.equal(revised.events[0].updated, later.toISOString())
  assert.equal(revised.events[1].sequence, 0)
  assert.throws(() => snapshot([bank], later, old), /disappearance/)
  assert.throws(() => snapshot([bank, market], now, reordered), /rollback/)
  assert.throws(() => snapshot([bank, bank], now), /duplicate/)
  for (const changes of [
    { agency: 'ESMA' },
    { url: bank.url + '#form' },
    { url: bank.url + '?evil' },
    { closes: '2027-02-29' },
    { title: 'Another\r\nSUMMARY:fake' },
    { title: 'Bidi\u202e' },
    { opens: '2027-04-01' },
  ])
    assert.throws(() => snapshot([{ ...bank, ...changes }], now))
  assert.throws(() => validateDocket({ ...old, events: old.events.toReversed() }), /order/)
  assert.throws(() => calendarName({ id: '../unsafe' }))
})

test('EU expiry observes midnight in Brussels in both winter and summer, preserving source freshness', () => {
  for (const [closes, cutoff] of [
    ['2027-01-05', '2027-01-05T23:00Z'],
    ['2027-06-05', '2027-06-05T22:00Z'],
  ]) {
    const d = snapshot([{ ...market, closes }], now)
    assert.equal(expire(d, new Date(Date.parse(cutoff) - 1)), d)
    const stale = expire(d, new Date(cutoff))
    assert.deepEqual(stale.events, [])
    assert.equal(stale.asOf, d.asOf)
    assert.equal(stale.expiredOffline, true)
  }
})

test('EU calendar stores all-day dates and filing caveats, escapes punctuation and safely expires files', (t) => {
  const special = {
    ...bank,
    url: 'https://www.eba.europa.eu/publications-and-media/events/consultation-draft-reporting-technical-package',
    closes: '2027-02-01',
    title: 'A; B, C ' + '€'.repeat(65),
  }
  const [e] = snapshot([special], now).events
  const data = calendar([e])
  assert.ok(data.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
  const text = data.replaceAll('\r\n ', '')
  assert.ok(text.includes('DTSTART;VALUE=DATE:20270201\r\n'))
  assert.ok(text.includes('30 January 2027'))
  assert.ok(text.includes('URL:' + e.url))
  assert.ok(text.includes('A\\; B\\, C ' + '€'.repeat(65)))
  assert.throws(() => calendar([e, e]))
  assert.throws(() => calendar([{ ...e, note: 'bad\nUID:fake' }]))
  const dir = mkdtempSync(join(tmpdir(), 'eu-consultations-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const filename = join(dir, calendarName(e))
  syncCalendars([e], dir)
  assert.equal(readFileSync(filename, 'utf8'), data)
  syncCalendars([], dir)
  assert.equal(existsSync(filename), false)
  writeFileSync(filename, 'unrelated')
  assert.throws(() => syncCalendars([e], dir))
  syncCalendars([], dir)
  assert.equal(readFileSync(filename, 'utf8'), 'unrelated')
})

test('published EU calendars match the validated register snapshot', () => {
  const d = savedEuDocket()
  const read = (file) => readFileSync(new URL('../data/' + file, import.meta.url), 'utf8')
  assert.equal(read('eu-docket.ics'), calendar(d.events))
  for (const e of d.events) {
    assert.equal(read('eu-deadlines/' + calendarName(e)), calendar([e]))
    assert.ok(euroLabel(e, true).trim())
  }
})
