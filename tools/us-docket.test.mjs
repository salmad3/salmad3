import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  snapshot,
  live,
  savedUsDocket,
  expire,
  calendar,
  calendarName,
  validateDocket,
} from './us-docket.mjs'

const published = new Date('2026-12-19T10:00:00Z')
const proposal = {
  title: 'Large-Bank Deposit Insurance Determination Modernization',
  type: 'Proposed Rule',
  action: 'Notice of proposed rulemaking.',
  document_number: '2026-22495',
  publication_date: '2026-11-04',
  comments_close_on: '2027-01-04',
  citation: '91 FR 69642',
  regulation_id_numbers: ['3064-AG35'],
  agencies: [{ slug: 'federal-deposit-insurance-corporation' }],
  pdf_url: 'https://www.govinfo.gov/content/pkg/FR-2026-11-04/pdf/2026-22495.pdf',
}
const extension = {
  ...proposal,
  title: proposal.title + '; Extension of Comment Period',
  action: 'Extension of comment period.',
  dates: 'The comment period for the proposed rule published at 91 FR 69642 is extended.',
  document_number: '2026-24242',
  publication_date: '2026-11-30',
  comments_close_on: '2027-02-03',
  citation: '91 FR 77014',
  pdf_url: 'https://www.govinfo.gov/content/pkg/FR-2026-11-30/pdf/2026-24242.pdf',
}

test('Federal Register extensions revise the existing date and keep its identity after the original expires', () => {
  const before = snapshot([proposal], new Date('2026-11-20T12:00Z'))
  const revised = snapshot([extension, proposal], published, before)
  assert.equal(revised.events.length, 1)
  const [e] = revised.events
  assert.equal(e.id, proposal.document_number)
  assert.equal(e.title, proposal.title)
  assert.equal(e.closes, extension.comments_close_on)
  assert.equal(e.sequence, 1)
  assert.equal(calendarName(e), calendarName(before.events[0]))
  assert.equal(e.url, 'https://www.govinfo.gov/content/pkg/FR-2026-11-30/html/2026-24242.htm')
  const next = snapshot([extension], new Date('2027-01-05T12:00Z'), revised)
  assert.deepEqual(next.events, revised.events)
  assert.deepEqual(snapshot([proposal, extension], new Date('2026-12-19T12:00Z'), revised), revised)
  const ics = calendar([e]).replaceAll('\r\n ', '')
  assert.ok(ics.includes(e.originalUrl) && ics.includes(e.url))
  const unrelated = { ...extension, title: 'Independent rule', action: 'Proposed rule.', dates: '' }
  assert.equal(snapshot([proposal, unrelated], published).events.length, 2)
})

test('Invalid Federal Register dates, mismatched links, duplicates and unexpected agencies are rejected', () => {
  for (const patch of [
    { publication_date: '2026-12-21' },
    { comments_close_on: '2027-02-29' },
    { title: 'Two\nlines' },
    { pdf_url: 'https://example.org/file.pdf' },
    { type: 'Rule' },
    { agencies: [{ slug: 'other' }] },
    { document_number: '../../x' },
  ])
    assert.throws(() => snapshot([{ ...proposal, ...patch }], published))
  assert.throws(() => snapshot([proposal, proposal], published))
  assert.throws(() => calendarName({ id: '../../unsafe' }))
  const d = snapshot([proposal], published)
  assert.throws(() => snapshot([], published, d))
  d.events[0].url = 'https://example.org'
  assert.throws(() => validateDocket(d))
  assert.throws(() => calendar(d.events))
})

test('The US feed requests all seven regulators and rejects incomplete pages', async (t) => {
  let data = { count: 1, total_pages: 1, results: [proposal] }
  t.mock.method(globalThis, 'fetch', async (url) => {
    const q = new URL(url)
    assert.equal(q.origin, 'https://www.federalregister.gov')
    assert.equal(q.searchParams.getAll('conditions[agencies][]').length, 7)
    assert.equal(q.searchParams.get('conditions[type][]'), 'PRORULE')
    assert.equal(q.searchParams.get('conditions[publication_date][lte]'), '2026-12-19')
    assert.equal(q.searchParams.get('conditions[comment_date][gte]'), '2026-12-19')
    return Response.json(data)
  })
  const d = await live(null, published)
  assert.deepEqual(d, snapshot([proposal], published))
  data = { count: 2, total_pages: 2, results: [proposal] }
  await assert.rejects(live(d, published))
  data = { count: 0 }
  assert.equal((await live(null, published)).events.length, 0)
})

test('US comment dates stay visible through the date in New York without asserting cutoff times', () => {
  const d = snapshot([proposal], published)
  assert.equal(expire(d, new Date('2027-01-05T04:59:59Z')), d)
  const stale = expire(d, new Date('2027-01-05T05:00:00Z'))
  assert.deepEqual(stale.events, [])
  assert.equal(stale.asOf, d.asOf)
  assert.equal(stale.expiredOffline, true)
  const summer = snapshot([{ ...proposal, comments_close_on: '2027-06-01' }], published)
  assert.equal(expire(summer, new Date('2027-06-02T03:59:59Z')), summer)
  assert.deepEqual(expire(summer, new Date('2027-06-02T04:00:00Z')).events, [])
})

test('US all-day calendars preserve the source URL, line limits, Unicode, escaping and stable IDs', () => {
  const e = snapshot([{ ...proposal, title: 'A; B, C ' + '🟠'.repeat(70) }], published).events[0]
  const ics = calendar([e])
  const lines = ics.split('\r\n')
  assert.ok(lines.every((l) => Buffer.byteLength(l) <= 75))
  const unfolded = ics.replaceAll('\r\n ', '')
  assert.ok(unfolded.includes('DTSTART;VALUE=DATE:20270104\r\n'))
  assert.ok(unfolded.includes('A\\; B\\, C ' + '🟠'.repeat(70)))
  assert.ok(unfolded.includes('URL:' + e.url))
  assert.throws(() => calendar([e, e]))
})

test('Published US calendars match the validated snapshot', () => {
  const data = savedUsDocket()
  const read = (file) => readFileSync(new URL('../data/' + file, import.meta.url), 'utf8')
  assert.equal(read('us-docket.ics'), calendar(data.events))
  for (const e of data.events) assert.equal(read('us-deadlines/' + calendarName(e)), calendar([e]))
})

test('Federal Register retries a temporary outage once and still validates the reply', async (t) => {
  const replies = [
    new Response(null, { status: 502 }),
    Response.json({ count: 2, results: [proposal] }),
  ]
  const request = t.mock.method(globalThis, 'fetch', async () => replies.shift())
  await assert.rejects(live(null, published), /incomplete page/)
  assert.equal(request.mock.callCount(), 2)
})

test('Federal Register stops after a second timeout', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async () => {
    throw new DOMException('timeout', 'TimeoutError')
  })
  await assert.rejects(live(null, published), { name: 'TimeoutError' })
  assert.equal(request.mock.callCount(), 2)
})

test('Federal Register respects rate limits, retry instructions and invalid responses', async (t) => {
  const replies = [
    new Response(null, { status: 429 }),
    new Response(null, { status: 503, headers: { 'Retry-After': '3600' } }),
    new Response('unexpected HTML', { status: 200 }),
    Response.json({ count: 2, results: [proposal] }),
  ]
  const request = t.mock.method(globalThis, 'fetch', async () => replies.shift())
  for (let i = 1; i <= 4; i++) {
    await assert.rejects(live(null, published))
    assert.equal(request.mock.callCount(), i)
  }
})

test('a reset connection can recover without changing the Federal Register query', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url)
    assert.equal(options.redirect, 'error')
    assert.equal(options.credentials, 'omit')
    if (calls.length === 1) throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } })
    return Response.json({ count: 1, total_pages: 1, results: [proposal] })
  })
  assert.deepEqual(await live(null, published), snapshot([proposal], published))
  assert.equal(calls.length, 2)
  assert.equal(calls[0], calls[1])
})
