import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sizes } from './panels.mjs'
import { read } from './data.mjs'
import { savedWriting, authorURL } from './writing.mjs'
import { writingIndex } from './writing-art.mjs'

test('each visible article has one direct link and a full accessible title before the data panels', () => {
  const top = read('README.md').split('#### Canada')[0]
  const { articles } = savedWriting()
  const out = Array.from(
    top.matchAll(/<a href="(https:\/\/alpaca\.markets\/learn\/[^"]+)"[^>]*>(.*?)<\/a>/gs),
  )
  const recent = articles.slice(0, 6)
  assert.deepEqual(
    out.map((m) => m[1]),
    [...recent.map((a) => a.url), authorURL],
  )
  for (const [i, a] of recent.entries()) {
    const title = a.title.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
    assert.ok(out[i][0].includes('title="' + title + '"'))
    assert.ok(out[i][2].includes('alt="' + title + '"'))
  }
  assert.doesNotMatch(top, /<details name="brief"/)
  assert.equal(top.match(/<details>/g)?.length, 1)
  assert.match(top, /<summary align="center" aria-label="Notes on trading systems">/)
  assert.ok(
    out.every((m) => m.index > top.indexOf('</summary>') && m.index < top.indexOf('</details>')),
  )
})

test('publication dates and counts never change the artwork or disclosure labels', () => {
  // SVG lettering is converted to paths. Compare drawings as well as accessible names.
  const posts = Array.from({ length: 6 }, (_, i) => ({
    title: 'Trading APIs in 2026, part ' + (i + 1),
    date: '2026-11-' + (20 - i),
    url: 'https://alpaca.markets/learn/part-' + i,
  }))
  function render(articles) {
    const art = new Map()
    const markup = writingIndex(
      { source: authorURL, articles },
      (id, label, draw) => {
        art.set(
          id,
          sizes.map((w) => draw(w)),
        )
        return label
      },
      (url, alt, title) => {
        if (url !== authorURL) {
          const post = articles.find((a) => a.url === url)
          assert.equal(alt, post.title)
          assert.equal(title, post.title)
        }
        return alt
      },
    )
    const summary = markup.match(/<summary\b[^>]*>.*?<\/summary>/s)?.[0]
    assert.ok(summary)
    assert.doesNotMatch(summary, /\d/)
    return { art, summary }
  }
  const full = render(posts)
  const shifted = posts.map((a, i) => ({ ...a, date: i ? '2026-12-31' : '2027-01-01' }))
  assert.deepEqual(render(shifted), full)
  const shorter = render(posts.slice(0, 3))
  assert.equal(shorter.summary, full.summary)
  for (const [key, svg] of shorter.art) assert.deepEqual(svg, full.art.get(key))
})

test('new articles and year boundaries fit all five layouts without losing the archive', () => {
  const articles = Array.from({ length: 7 }, (_, i) => ({
    title: 'A long title '.repeat(17).trim() + i,
    date: i === 0 ? '2027-01-01' : '2026-12-' + (30 - i),
    url: 'https://alpaca.markets/learn/next-' + i,
  }))
  for (const n of [1, 2, 3, 7]) {
    const links = []
    const view = writingIndex(
      { source: authorURL, articles: articles.slice(0, n) },
      (id, label, draw) => {
        for (const w of sizes) assert.match(draw(w), /<svg/)
        return label
      },
      (url, content) => {
        links.push(url)
        return content
      },
    )
    assert.deepEqual(links, [...articles.slice(0, Math.min(n, 6)).map((a) => a.url), authorURL])
    assert.ok(view.startsWith('<details><summary'))
    assert.ok(view.includes(articles[0].title))
  }
})
