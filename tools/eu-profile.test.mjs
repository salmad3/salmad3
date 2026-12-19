import { test } from 'node:test'
import assert from 'node:assert/strict'
import { read } from './data.mjs'
import { euroComparison } from './eu-profile.mjs'
import { savedEuRates, euSources, estr, dfr } from './eu-rates.mjs'
import { savedEuDocket, calendarName } from './eu-docket.mjs'
import { sizes, study, sourceNote } from './panels.mjs'

const history = savedEuRates()
test('€STR windows end on the latest trade, remain adjacent and never mix policy rates', () => {
  for (let length = 1; length <= 15; length++) {
    const rows = history.map(([date, , value, ...rest], i) => [
      date,
      i >= history.length - length ? 250 : 225,
      value,
      ...rest,
    ])
    const model = euroComparison(rows)
    const { events, count } = model
    assert.equal(events.length, 2)
    assert.ok(count >= 1 && count <= 6)
    assert.deepEqual(
      events.flatMap((e) => e.rows),
      rows.slice(-2 * count),
    )
    for (const e of events) {
      assert.equal(e.rows.length, count)
      assert.ok(e.rows.every((r) => r[1] === e.t))
      assert.ok(e.rows.every((r, j) => Math.abs(e.spreads[j] - (r[2] - r[1])) < 1e-7))
      assert.ok(Math.abs(e.meanRate - e.rows.reduce((sum, r) => sum + r[2], 0) / count) <= 0.050001)
    }
    for (const w of sizes)
      for (const index of [-1, 0, 1])
        assert.doesNotMatch(study(rows, w, false, index, model), /NaN|Infinity/)
  }
})
test('EU rate source, agency links, listings and calendar downloads are present', () => {
  const html = read('README.md').split('#### European Union')[1].split('<!-- profile:end -->')[0]
  assert.equal(html.match(/<details name="brief">/g).length, 2)
  const { events, sources } = savedEuDocket()
  const urls = [
    estr,
    dfr,
    ...Object.values(sources),
    ...events.map((e) => e.url),
    ...euroComparison(history).events.map((e) => euSources(e.rows)),
  ]
  for (const url of urls)
    assert.ok(html.includes('href="' + url.replaceAll('&', '&amp;') + '"'), url)
  for (const name of [
    'estr-60.csv',
    'eu-docket.ics',
    ...events.map((e) => 'eu-deadlines/' + calendarName(e)),
  ]) {
    assert.ok(
      html.includes(
        'href="https://raw.githubusercontent.com/salmad3/salmad3/main/data/' + name + '"',
      ),
    )
    assert.ok(read('data/' + name).length > 20)
  }
  assert.equal(html.includes('assets/eu-later-'), events.length > 8)
  for (const e of events) {
    assert.ok(html.includes('assets/eu-notice-' + e.id + '-'))
    assert.ok(html.includes('assets/eu-closing-' + e.id + '-'))
    if (e.note) assert.ok(html.includes(e.note))
  }
  for (const w of sizes)
    for (const m of ['May', 'Sep', 'Dec']) {
      assert.doesNotThrow(() =>
        sourceNote(w, '28 ' + m + ' 2027', 'ECB statistics', 'Data and method'),
      )
    }
})
