import assert from 'node:assert/strict'
import { test } from 'node:test'
import { read } from './data.mjs'
import { sizes, distributionSummary } from './panels.mjs'
import {
  currentTokens,
  tokenModel,
  scale,
  stablecoins,
  supplyNote,
  coverageHeading,
  reserveLine,
  supplyTable,
  footer,
  percent,
} from './stablecoins.mjs'

const network = (name, balances) => ({ name, block: 1234567, timestamp: 1797721483, ...balances })
const snapshot = {
  date: '2026-12-19',
  checkedAt: '2026-12-19T23:04:43.937Z',
  networks: [
    network('Ethereum', { QCAD: 1362308.85, CADD: 922038.1 }),
    network('Base', { QCAD: 0, CADD: 2941625.03 }),
    network('Arc', { QCAD: 500, CADD: 1 }),
    network('Tempo', { CADD: 28152034.81 }),
    network('Solana', { CADD: 82998.023043 }),
  ],
}
const issuer = (symbol, date, supply, reserves) => ({
  symbol,
  source: 'https://example.org/' + symbol,
  observations: [{ date, supply, reserves, url: 'https://example.org/' + symbol + '/balance' }],
})
const reports = [
  issuer('QCAD', '2026-12-19', 1362808.85, 1362808.85),
  issuer('CADD', '2026-12-17', 31144359.76, 31155137.77),
]
const model = tokenModel(snapshot, reports)

test('the headline sums contracts and the mesh compares network shares within each token', () => {
  assert.equal(model.total, 33461505.813043)
  const [q, c] = model.coins
  assert.deepEqual(q.counts, [1362308.85, 0, undefined, undefined, 500])
  assert.equal(q.total, 1362808.85)
  assert.equal(c.total, 32098696.963043)
  for (const token of model.coins)
    assert.ok(Math.abs(token.shares.reduce((a, b) => a + b) - 1) < 1e-12)
  assert.equal(c.shares[2], 28152034.81 / c.total)
  assert.deepEqual(scale(model.total), ['33.46', 'M'])
  assert.deepEqual(scale(999999.99), ['1.00', 'M'])
  assert.deepEqual(scale(999999999.99), ['1.00', 'B'])
})

test('reserves always use issuer-matched supply, even if the contract supply moves', () => {
  const edited = structuredClone(snapshot)
  edited.networks[3].CADD += 3000000
  const changed = tokenModel(edited, reports)
  assert.notEqual(changed.total, model.total)
  assert.equal(changed.coins[1].coverage, model.coins[1].coverage)
  assert.equal(percent(model.coins[1].coverage), '100.03%')
  assert.equal(percent(model.coins[0].coverage), '100.00%')
  assert.equal(percent(99.9999), '<100%')
  assert.equal(percent(100.0001), '>100%')
  assert.equal(percent(99.984), '99.98%')
})

test('the source document distinguishes an empty contract from an unlisted one and preserves observation dates', () => {
  const note = supplyNote(model)
  assert.equal(
    note.match(
      /\]\(https:\/\/(etherscan|basescan|explorer\.arc|explore\.tempo|explorer\.solana)\./g,
    ).length,
    8,
  )
  assert.match(note, /Base \| \[0\.00\]/)
  assert.match(note, /Tempo \| — \| \[28,152,034\.81\]/)
  assert.match(note, /82,998\.023043/)
  assert.match(note, /17 Dec 2026 \| 31,144,359\.76 \| 31,155,137\.77 \| 100\.03%/)
  assert.equal(read('data/stablecoins.md'), supplyNote(currentTokens()))
})

test('the policy action retires with the corresponding notice and reports link to primary sources', () => {
  const view = {
    chart: (_name, alt) => alt,
    picture: (_name, alt) => alt,
    link: (url, text) => url + ' ' + text,
    toggle: (_action, label, summary, body) => [label, summary, body].join(' '),
  }
  const event = {
    title: 'Stablecoin Regulations',
    url: 'https://gazette.gc.ca/item',
    closes: '2026-12-23',
    time: '23:59 EST',
  }
  const active = stablecoins(view, { events: [event] }, model)
  assert.match(active, /gazette\.gc\.ca\/item/)
  assert.match(active, /23 Dec 2026 at 23:59 EST/)
  assert.match(active, /example\.org\/QCAD /)
  assert.match(active, /example\.org\/CADD\/balance/)
  assert.ok(active.includes('https://github.com/salmad3/salmad3/blob/main/data/stablecoins.md'))
  assert.match(active, /Coverage 100\.03%/)
  const retired = stablecoins(view, { events: [] }, model)
  assert.doesNotMatch(retired, /gazette|Comments close/)
  assert.match(retired, /bankofcanada\.ca\/regulatory-oversight\/stablecoins/)
})

test('fixed label columns clear at the narrowest device width for each source', () => {
  for (const [w, min] of [
    [270, 218],
    [366, 322],
    [460, 411],
    [565, 509],
    [738, 650],
  ]) {
    const svg = coverageHeading(w, model)
    const spans = [...svg.matchAll(/viewBox="0 0 (\d+) \d+"/g)].map((m) => Number(m[1]))
    assert.equal(spans.length, 2)
    assert.ok(min - spans[0] - spans[1] >= 12, 'insufficient separation at ' + min)
  }
})

test('actual glyph bounds, links and plots fit in every layout with large amounts and long dates', () => {
  const large = structuredClone(model)
  for (const coin of large.coins) {
    coin.counts = [88888888, 188888888, 8888888, 0.0001, 1]
    coin.total = 286666665
    coin.report = { date: '2027-08-28', reserves: 88888888.88, supply: 88888000.22 }
    coin.coverage = 99.999
  }
  for (const sample of [model, large]) {
    for (const w of sizes) {
      supplyTable(w, sample)
      coverageHeading(w, sample)
      reserveLine(w)
      sample.coins.forEach((c, i) => reserveLine(w, c, i))
      footer(w, sample, null, false)
      footer(w, sample, null, true)
      footer(w, sample, { closes: '2027-08-28' }, true)
    }
    for (const w of [220, ...sizes]) {
      const svg = distributionSummary(
        w,
        'Stablecoins',
        ...scale(sample.total),
        ...sample.coins.map((c) => c.shares),
      )
      assert.doesNotMatch(svg, /NaN|Infinity|undefined/)
    }
  }
})

test('the legacy WebKit fallback precedes the standard palette on still and animated images', () => {
  for (const width of [220, ...sizes]) {
    for (const variant of ['', '-still']) {
      const svg = read('assets/stablecoins-' + width + variant + '.svg')
      const neutral = svg.indexOf('@supports (-webkit-nbsp-mode:space)')
      assert.ok(neutral >= 0 && neutral < svg.lastIndexOf('@media (prefers-color-scheme: dark)'))
      assert.match(svg, /\[fill="#13171e" i\]\{fill:#767b83\}/)
    }
  }
})
