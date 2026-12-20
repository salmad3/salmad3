import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sizes } from './panels.mjs'
import { read } from './data.mjs'
import { savedWriting, authorURL } from './writing.mjs'
import { writingIndex } from './writing-art.mjs'

test('all articles appear in one list with direct links and full accessible titles', () => {
  const top = read('README.md').split('<!-- profile:start -->')[1].split('#### Canada')[0]
  const { articles } = savedWriting()
  const out = Array.from(
    top.matchAll(/<a href="(https:\/\/alpaca\.markets\/learn\/[^"]+)"[^>]*>(.*?)<\/a>/gs),
  )
  const recent = articles.slice(0, 10)
  assert.deepEqual(
    out.map((m) => m[1]),
    recent.map((a) => a.url),
  )
  for (const [i, a] of recent.entries()) {
    const title = a.title.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
    assert.ok(out[i][0].includes('title="' + title + '"'))
    assert.ok(out[i][2].includes('alt="' + title + '"'))
  }
  assert.equal(top.includes(authorURL), false)
  assert.doesNotMatch(top, /writing-archive|Published on Alpaca Learn/)
  assert.equal(top.match(/<a href=/g)?.length, recent.length)
  assert.match(top, /^\s*#### Notes on trading systems\n\n<div align="center">/)
  assert.doesNotMatch(top, /<details|<summary|Earlier notes|writing-index-/)
  assert.equal(top.match(/<div /g)?.length, 1)
  assert.equal(top.split('<br>').length, recent.length)
})

test('article labels stay at 14px with a 44px target and an adjacent arrow across layouts', () => {
  const article = { title: 'H', url: 'https://alpaca.markets/learn/test-heading' }
  const minWidths = [218, 322, 411, 509, 650]
  writingIndex(
    { articles: [article] },
    (id, label, draw) => {
      for (const [i, w] of sizes.entries()) {
        const svg = draw(w)
        assert.match(svg, /^<svg [^>]*width="100%" height="44"/)
        const width = Number(
          svg.match(/viewBox="0 0 (\d+) 44" preserveAspectRatio="xMinYMid meet"/)[1],
        )
        assert.ok(width <= minWidths[i])
        // Flat ends on the first glyph give an exact cap height in CSS pixels.
        const [, glyph, arrow] = svg.match(/<path [^>]* d="([^"]+)"\/>\s*<path [^>]* d="M([\d.]+)/)
        const points = [...glyph.matchAll(/[ML]([\d.]+) ([\d.]+)/g)]
        const ys = points.map((point) => Number(point[2]))
        assert.ok(Math.abs(Math.max(...ys) - Math.min(...ys) - 10.08) < 0.05)
        const gap = Number(arrow) - Math.max(...points.map((point) => Number(point[1])))
        assert.ok(gap > 6 && gap < 11)
      }
      return label
    },
    (url, label) => label,
  )
})

test('publication dates stay hidden and list length does not change article artwork', () => {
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
        assert.notEqual(url, authorURL)
        const post = articles.find((a) => a.url === url)
        assert.equal(alt, post.title)
        assert.equal(title, post.title)
        return alt
      },
    )
    return { art, markup }
  }
  const full = render(posts)
  const shifted = posts.map((a, i) => ({ ...a, date: i ? '2026-12-31' : '2027-01-01' }))
  assert.deepEqual(render(shifted), full)
  const shorter = render(posts.slice(0, 3))
  for (const [key, svg] of shorter.art) assert.deepEqual(svg, full.art.get(key))
})

test('all five layouts show only the latest ten articles across year boundaries', () => {
  const articles = Array.from({ length: 12 }, (_, i) => ({
    title: 'A long title '.repeat(17).trim() + i,
    date: i === 0 ? '2027-01-01' : '2026-12-' + (30 - i),
    url: 'https://alpaca.markets/learn/next-' + i,
  }))
  for (const n of [1, 2, 3, 7, 10, 11, 12]) {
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
    const expected = articles.slice(0, Math.min(n, 10))
    assert.deepEqual(
      links,
      expected.map((post) => post.url),
    )
    assert.ok(view.startsWith('#### Notes on trading systems'))
    assert.doesNotMatch(view, /<details|<summary|Earlier notes/)
    assert.equal(view.split('<br>').length, expected.length)
    for (const post of expected) assert.ok(view.includes(post.title))
  }
})

test('trading diagrams animate separately and each breakpoint includes a real still', () => {
  const { articles } = savedWriting()
  const doc = read('README.md')
  for (const post of articles.slice(0, 10)) {
    const id = post.url.split('/').at(-1)
    for (const w of sizes) {
      const stem = 'assets/writing-post-' + id + '-' + w
      const source = read(stem + '.svg')
      const still = read(stem + '-still.svg')
      assert.ok(doc.includes(stem + '-still.svg') && doc.includes(stem + '.svg'))
      assert.match(source, /@media \(prefers-reduced-motion: no-preference\)/)
      assert.match(source, /animation:.*infinite/)
      assert.doesNotMatch(still, /@keyframes|animation:|<animate/)
      assert.equal(
        source.replace(/<style>@media \(prefers-reduced-motion:[^]*?<\/style>/, ''),
        still,
      )
    }
  }
})
