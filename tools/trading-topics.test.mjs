import { test } from 'node:test'
import assert from 'node:assert/strict'
import { topicPlan } from './trading-topics.mjs'
import { diagram } from './trading-diagrams.mjs'
import { palette } from './draw.mjs'
import { sizes } from './panels.mjs'

const post = (title, id) => ({ title, url: 'https://alpaca.markets/learn/' + id })
const draw = (a, width = 738, index = 0) =>
  diagram('<svg></svg>', palette(false), a, width, 45, index)
const cases = [
  ['Reading market depth for limit orders', 'depth', 'settle'],
  ['Hedging options exposure', 'payoff', 'guard'],
  ['Replaying WebSocket quotes', 'stream', 'replay'],
  ['Streaming quotes for price alerts', 'stream', 'signal'],
  ['Backtesting with daily bars', 'history', 'replay'],
  ['Batching inference for trading agents', 'model', 'compress'],
  ['Portfolio rebalancing', 'weights', 'route'],
  ['An audit log for order fills', 'orders', 'check'],
  ['OAuth for API clients', 'client', 'check'],
  ['A closer look', 'text', 'read'],
]
test('unseen titles compose independent input and outcome motifs across all sizes', () => {
  const art = new Set()
  for (const [index, [title, input, outcome]] of cases.entries()) {
    const article = post(title, 'article-' + index)
    const plan = topicPlan(article)
    assert.deepEqual([plan.input, plan.outcome], [input, outcome])
    for (const w of sizes) {
      const svg = draw(article, w, index)
      assert.equal(svg, draw(article, w, index))
      assert.match(svg, /8\.4s linear/)
      assert.match(svg, /prefers-reduced-motion: no-preference/)
      assert.doesNotMatch(svg, /NaN|Infinity|undefined|href=|<script|<text/)
      assert.ok(!svg.includes(title))
    }
    art.add(draw(article).split('</style>')[1])
  }
  assert.equal(art.size, 10)
  assert.equal(topicPlan(post('Lessons learned', 'portfolio-rebalancing')).input, 'weights')
})
test('the same topic has distinct stills and motion with repeatable article geometry', () => {
  for (const title of ['Unfamiliar subject', 'OAuth and API clients', 'WebSocket market data']) {
    const clips = Array.from({ length: 10 }, (_, i) => draw(post(title, 'new-' + i)))
    assert.equal(new Set(clips.map((s) => s.split('</style>')[1])).size, 10)
    assert.equal(new Set(clips).size, 10)
    const p = post(title, 'new-1')
    assert.equal(draw(p, 738, 0).split('</style>')[1], draw(p, 738, 8).split('</style>')[1])
  }
})
