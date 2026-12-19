import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  authorURL,
  fetchWriting,
  parsePosts,
  parseWriting,
  savedWriting,
  writingLimit,
} from './writing.mjs'

const page = (cards) => '<main><article><h1>Danny Salman</h1>' + cards + '</article></main>'
const card = (href, date) =>
  '<a href="' +
  href +
  '"><article><h3> A  &amp; <em>B</em> </h3><time datetime="' +
  date +
  'T23:55:00-05:00"></time></article></a>'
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

const feedURL = 'https://alpaca.markets/api/learn/posts?author=danny&page=1&limit=10'
const feed = (total) => ({
  pagination: { page: 1, limit: 10, total },
  posts: Array.from({ length: Math.min(total, 10) }, (_, i) => ({
    slug: 'post-' + i,
    title: 'Post ' + i,
    url: 'https://alpaca.markets/learn-api/post-' + i + '/',
    authors: [{ slug: 'danny', name: 'Danny Salman' }],
    visibility: 'public',
    published_at: '2026-12-18T23:0' + i + ':00.000-05:00',
    html: '<p>Article content</p>',
  })),
})

test('requests the ten newest posts and keeps same-day order and only public metadata', async (t) => {
  assert.equal(writingLimit, 10)
  const observed = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    observed.push(url)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    return Response.json(feed(48))
  })
  const result = await fetchWriting()
  assert.deepEqual(observed, [feedURL])
  assert.deepEqual(
    result.articles.map((a) => a.title),
    Array.from({ length: 10 }, (_, i) => 'Post ' + (9 - i)),
  )
  assert.deepEqual(result.articles[0], {
    date: '2026-12-18',
    title: 'Post 9',
    url: 'https://alpaca.markets/learn/post-9',
  })
  for (const n of [1, 6, 7, 10, 11])
    assert.equal(parsePosts(feed(n)).articles.length, Math.min(n, 10))
  const coauthored = feed(1)
  coauthored.posts[0].authors.unshift({ slug: 'other', name: 'Another Author' })
  assert.equal(parsePosts(coauthored).articles.length, 1)
})

test('rejects incomplete pages, mismatched authors, unsafe links and malformed records', () => {
  for (const change of [
    (data) => (data.pagination.page = 2),
    (data) => (data.pagination.limit = 6),
    (data) => data.posts.pop(),
    (data) => (data.posts[0].visibility = 'private'),
    (data) => (data.posts[0].authors[0].slug = 'someone'),
    (data) => (data.posts[0].authors[0].name = 'Other Author'),
    (data) => (data.posts[0].url = 'https://other.example/learn-api/post-0/'),
    (data) => (data.posts[0].slug = 'other'),
    (data) => (data.posts[0].title = 'Unexpected <tag>'),
    (data) => (data.posts[0].published_at = '2026-11-31T11:11:11Z'),
    (data) => (data.posts[0] = data.posts[1]),
  ]) {
    const data = feed(10)
    change(data)
    assert.throws(() => parsePosts(data))
  }
  assert.throws(() => parsePosts(feed(6), parsePosts(feed(10))), /incomplete/)
})

test('falls back on a complete author page and never shrinks a prior ten to six', async (t) => {
  const observed = []
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    observed.push(url)
    if (url === feedURL) return new Response('Slow down', { status: 429 })
    assert.equal(url, authorURL)
    assert.equal(options.redirect, 'error')
    return new Response(page(newer), { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
  })
  const prior = await fetchWriting()
  assert.deepEqual(observed, [feedURL, authorURL])
  assert.deepEqual(prior, parseWriting(page(newer)))
  const cards = Array.from({ length: 6 }, (_, i) => card('/learn/new-' + i, '2026-12-19')).join('')
  assert.throws(() => parseWriting(page(cards + '<button>Load more</button>')), /Incomplete/)
  assert.throws(() => parseWriting(page(cards), parsePosts(feed(10))), /incomplete/)
  mock.mock.mockImplementation(async () => new Response('Unavailable', { status: 503 }))
  await assert.rejects(fetchWriting(prior), /unavailable/)
})
