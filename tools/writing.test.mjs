import assert from 'node:assert/strict'
import { test } from 'node:test'
import { authorURL, fetchWriting, parseWriting, savedWriting } from './writing.mjs'

const page = (cards) => '<main><article><h1>Danny Salman</h1>' + cards + '</article></main>'
const card = (href, date) =>
  '<a href="' + href + '"><article><h3> A  &amp; <em>B</em> </h3><time datetime="' +
  date + 'T23:55:00-05:00"></time></article></a>'
const older = card('/learn/first', '2026-11-02')
const newer = card('https://alpaca.markets/learn/next', '2026-12-17')

test('author cards use canonical links, local publication days and stable order', () => {
  const expected = {
    source: authorURL,
    articles: [
      { date: '2026-12-17', title: 'A & B', url: 'https://alpaca.markets/learn/next' },
      { date: '2026-11-02', title: 'A & B', url: 'https://alpaca.markets/learn/first' },
    ],
  }
  assert.deepEqual(parseWriting(page(older + newer)), expected)
  assert.deepEqual(parseWriting(page(newer + older), expected), expected)
  assert.equal(savedWriting().source, authorURL)
})

test('rejects untrusted links and duplicate posts', () => {
  for (const href of [
    '//other.example/learn/hello',
    'https://alpaca.markets@other.example/learn/hello',
    'javascript:alert(1)',
    '/learn/../other',
    '/learn/a%2Fb',
    '/learn/next?redirect=evil',
    '/learn/next',
  ])
    assert.throws(() => parseWriting(page(newer + card(href, '2026-12-17'))), /link/)
})

test('rejects stale, malformed or misattributed pages without changing the snapshot', () => {
  const prior = parseWriting(page(newer + older))
  const original = structuredClone(prior)
  for (const html of [
    page(''),
    page(newer),
    page(older + card('/learn/another', '2026-11-03')),
    page(newer + older).replace('Danny Salman', 'Other Author'),
    page(newer + older).replace('</main>', ''),
    page(newer + older).replace('2026-11-02', '2026-11-31'),
    page(newer + older).replace('h3', 'h4'),
    page(newer + older).replace('A', '&lt;script&gt;'),
  ])
    assert.throws(() => parseWriting(html, prior))
  assert.deepEqual(prior, original)
})

test('fetches only the public author URL and fails closed on an outage', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, authorURL)
    assert.equal(options.redirect, 'error')
    return new Response(page(newer), { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
  })
  const prior = await fetchWriting()
  assert.deepEqual(prior, parseWriting(page(newer)))
  mock.mock.mockImplementation(async () => new Response('Unavailable', { status: 503 }))
  await assert.rejects(fetchWriting(prior), /unavailable/)
})
