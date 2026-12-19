import assert from 'node:assert/strict'
import { test } from 'node:test'
import { read, saved } from './data.mjs'
import { menuHeading, rateSummary, sizes, sourceNote } from './panels.mjs'

test('every disclosure has a fixed-height label and a minimum 44px target', () => {
  const menus = [...read('README.md').matchAll(/<summary [^>]*>(.*?)<\/summary>/g)]
  assert.ok(menus.length >= 7)
  for (const [, menu] of menus) {
    const paths = new Set([...menu.matchAll(/(?:src|srcset)="(assets\/[^"]+)"/g)].map((m) => m[1]))
    assert.ok(paths.size)
    for (const path of paths) {
      const svg = read(path)
      const root = svg.match(/^<svg[^>]+>/)[0]
      assert.doesNotMatch(root, /viewBox/, path)
      assert.match(root, /width="100%"/, path)
      assert.ok(+root.match(/height="(\d+)"/)[1] >= 44, path)
      assert.match(svg, /preserveAspectRatio="xMinYMid meet"/, path)
    }
  }
})

test('14px Instrument Sans labels keep the same cap height at every width', () => {
  // An H has flat ends, so its outline gives an exact cap height with no overshoot.
  function check(svg) {
    const path = svg.match(/<path [^>]* d="([^"]+)"/)[1]
    const y = [...path.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((m) => +m[1])
    assert.ok(Math.abs(Math.max(...y) - Math.min(...y) - 10.08) < 0.05)
  }
  const history = saved()
  check(menuHeading('H'))
  for (const w of [220, ...sizes]) check(rateSummary(history, w, false, 'H'))
  for (const w of sizes) check(sourceNote(w, '28 May 2027', 'H'))
})

test('the plots clear the label and value at each layout’s narrowest profile width', () => {
  const minWidths = new Map([
    [220, 218],
    [270, 269],
    [366, 322],
    [460, 411],
    [565, 509],
    [738, 650],
  ])
  const charts = [...read('README.md').matchAll(/<details name="brief"><summary .*?<\/summary>/g)]
  assert.equal(charts.length, 6)
  for (const [menu] of charts) {
    assert.match(menu, /max-width: 374px[^>]*-220-still.svg/)
    assert.match(menu, /max-width: 374px[^>]*-220.svg/)
    for (const [, path, size] of menu.matchAll(/srcset="(assets\/[^"]+?-(\d+)-still\.svg)"/g)) {
      const width = minWidths.get(+size)
      const [, x, span] = read(path).match(/<svg x="([\d.]+)%" height="100%" width="([\d.]+)%"/)
      assert.ok((width * x) / 100 >= 104, path)
      assert.ok((width * (100 - x - span)) / 100 >= 63, path)
    }
  }
})

test('the same rate changes produce identical paths at different rate levels', () => {
  const series = (base) => Array.from({ length: 60 }, (_, i) => [i, base, i < 50 ? base : base + 14])
  for (const w of [220, ...sizes]) {
    const plot = (base) => rateSummary(series(base), w, false).split('<svg x=')[1]
    const reference = plot(0)
    assert.ok(reference)
    assert.ok(reference === plot(400), 'Rate plot changed at width ' + w)
  }
})
