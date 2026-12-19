import { test } from 'node:test'
import assert from 'node:assert/strict'
import { saved, read } from './data.mjs'
import { savedDocket } from './docket.mjs'
import { comparison } from './editions.mjs'
import { calendarName } from './singles.mjs'
import { cluster, policySummary, rateSummary, sizes, study } from './panels.mjs'
const rows = saved(),
  docket = savedDocket()
test('equal event windows that never cross another shift', () => {
  const input = rows.slice(-60)
  const { events, count } = comparison(input)
  for (const e of events) {
    const start = input.findIndex((r) => r[0] === e.d)
    const points = input.slice(start, start + count)
    assert.equal(points.length, count)
    assert.ok(points.every((r) => r[1] === e.t))
    assert.equal(e.matching, points.filter((r) => r[1] === r[2]).length)
  }
})
test('calendar window is inclusive and favors the earliest tied interval', () => {
  const dates = [1, 4, 8, 9, 15].map((d) => ({ closes: '2027-01-' + String(d).padStart(2, '0') }))
  assert.equal(cluster({ events: dates }).label, '3 close 1–8 Jan')
  assert.equal(cluster({ events: dates.slice(0, 2) }), null)
})
test('summary designs tolerate sparse data, a new rate, and no changes', () => {
  const flat = rows.map(([d]) => [d, 275, 275, 275, 275, 275, 275, 1e9])
  const latest = structuredClone(flat)
  latest.at(-1)[1] = 300
  for (const w of sizes) {
    for (const set of [rows, flat, latest]) {
      assert.ok(rateSummary(set, w, false).includes('<svg'))
      assert.ok(study(set, w, false).includes('<svg'))
    }
    for (const n of [0, 1, 2, docket.events.length])
      assert.ok(
        policySummary({ ...docket, events: docket.events.slice(0, n) }, w, false).includes('<svg'),
      )
  }
})
test('two chart controls and exact proposal and calendar destinations', () => {
  const m = read('README.md').split('<!-- profile:start -->')[1].split('<!-- profile:end -->')[0]
  assert.equal((m.match(/<details name="brief">/g) || []).length, 2)
  assert.equal((m.match(/<summary .*?<picture>/g) || []).length, 2)
  for (const e of docket.events) {
    const name = calendarName(e)
    assert.ok(m.includes('assets/notice-' + name.slice(0, -4) + '-'))
    assert.ok(m.includes('assets/closing-' + name.slice(0, -4) + '-'))
    assert.ok(m.includes('href="' + e.url + '"'))
    assert.ok(m.includes('deadlines/' + name + '"'))
    assert.ok(
      read('data/deadlines/' + name)
        .replaceAll('\r\n ', '')
        .includes('URL:' + e.url),
    )
  }
})
test('each referenced image is self-contained, adaptive and has a real still where needed', () => {
  const m = read('README.md').split('<!-- profile:start -->')[1].split('<!-- profile:end -->')[0]
  const paths = new Set(Array.from(m.matchAll(/(?:src|srcset)="(assets\/[^"]+)"/g), (i) => i[1]))
  assert.ok(paths.size >= 30)
  for (const path of paths) {
    const svg = read(path)
    assert.ok(svg.includes('prefers-color-scheme: dark'))
    assert.doesNotMatch(svg, /<(script|image|foreignObject|a|text)\b|\bhref=|NaN|Infinity/i)
    if (path.includes('-still')) assert.doesNotMatch(svg, /animation|@keyframes/)
    if (/^assets\/(overnight|deadlines)-\d+.svg$/.test(path)) {
      assert.ok(paths.has(path.replace('.svg', '-still.svg')))
      assert.ok(svg.includes('prefers-reduced-motion'))
    }
  }
})
test('study axis labels stay legible for tightly clustered spreads on one side of target', () => {
  for (const offset of [6, -7, 5.1, -5.2]) {
    const history = rows.map(([date], i) => {
      const target = i < 80 ? 225 : i < 110 ? 250 : 275
      const r = target + offset + (i % 2) * (Number.isInteger(offset) ? 1 : 0.1)
      return [date, target, r, r - 2, r - 1, r + 1, r + 2, 54e9]
    })
    for (const w of sizes) assert.doesNotThrow(() => study(history, w, false))
  }
})

import { interpolate, proposalLabels, calendarIcon, proposal } from './panels.mjs'
import { surface } from './draw.mjs'
import { announcement, sources } from './editions.mjs'
test('the copper line hits every observation without inventing local highs or lows', () => {
  for (const series of [rows.slice(-60).map((r) => r[2]), [1, 5, 5, 6, 0, 0, -3, 0.6], [10, 10]]) {
    for (let i = 0; i < series.length; i++) assert.equal(interpolate(series, i), series[i])
    for (let i = 1; i < series.length; i++) {
      const lo = Math.min(series[i - 1], series[i]),
        hi = Math.max(series[i - 1], series[i])
      for (let k = 0; k < 16; k++) {
        const y = interpolate(series, i - 1 + k / 16)
        assert.ok(y >= lo - 1e-8 && y <= hi + 1e-8)
      }
    }
  }
})
test('each decision links to the official announcement or the exact observation window', () => {
  const { events, count } = comparison(rows.slice(-60))
  for (const e of events) {
    const j = rows.findIndex((r) => r[0] === e.d)
    const url = (announcement(e.d) || sources(rows.slice(j, j + count))).replaceAll('&', '&amp;')
    assert.ok(read('README.md').includes('href="' + url + '"'))
  }
  assert.equal(announcement('2099-01-15'), null)
})
test('ambiguous titles stay distinguishable on phones', () => {
  const ctx = surface(270, 44, false, 2, true)
  const candidates = {
    events: ['Pacific Coast', 'Atlantic Coast', 'Northern Region'].map((region) => ({
      title: 'Regulations Amending the Canadian Transport Safety Regulations for the ' + region,
    })),
  }
  const labels = proposalLabels(ctx, candidates, true, 158, 14.5)
  assert.equal(new Set(labels).size, 3)
  assert.match(labels[0], /Pacific/)
})
test('all visible deadlines have calendar targets with matching row heights', () => {
  for (const w of sizes)
    for (const [i, e] of docket.events.entries()) {
      const a = proposal(docket, i, w, false),
        b = calendarIcon(docket, i, w, false)
      const size = (svg) =>
        svg
          .match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)
          .slice(1)
          .map(Number)
      const [aw, ah] = size(a),
        [bw, bh] = size(b)
      assert.ok(Math.abs((ah * 0.75) / aw - (bh * 0.17) / bw) * w < 1, e.title)
    }
})
