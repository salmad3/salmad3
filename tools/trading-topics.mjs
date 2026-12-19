import { createHash } from 'node:crypto'

// Choose the input and the outcome separately. For example, streamed quotes
// entering a risk check should not look like streamed quotes entering a replay.
const inputs = [
  ['depth', /\b(order ?books?|level (?:2|ii)|bid ask|liquidity|market depth|spreads?)\b/],
  [
    'payoff',
    /\b(options?|put options?|call options?|greeks|straddles?|strangles?|spx|0dte|expir(?:y|ation))\b/,
  ],
  [
    'stream',
    /\b(stream(?:ing|s)?|real time|live data|websockets?|feeds?|ticks?|quotes?|events?)\b/,
  ],
  [
    'history',
    /\b(bars?|candles?|ohlc\w*|market data|historical|history|time series|backtest\w*|prices?)\b/,
  ],
  [
    'model',
    /\b(agents?|agentic|models?|llms?|inference|tokens?|prompt\w*|ai|machine learning|mcp)\b/,
  ],
  ['weights', /\b(portfolios?|diversif\w*|rebalanc\w*|allocat\w*|positions?|exposure|assets?)\b/],
  ['orders', /\b(orders?|fills?|execut\w*|routing|limit|fractional|slippage|settle\w*|trades?)\b/],
  [
    'client',
    /\b(api|cli|sdk|clients?|oauth|auth(?:entication|orization|enticating)?|python|http\w*|requests?|connections?|latency|webhooks?)\b/,
  ],
]
const outcomes = [
  [
    'check',
    /\b(audit\w*|logs?|logging|evidence|tracing|trace|reconcil\w*|verif\w*|compliance|auth(?:entication|orization|enticating)?|oauth|kyc|security|secure|onboarding)\b/,
  ],
  [
    'guard',
    /\b(risk\w*|exposure|drawdowns?|margin|hedg\w*|limits|stop loss|protect\w*|controls?|safety|guardrails?)\b/,
  ],
  [
    'replay',
    /\b(backtest\w*|historical|replay\w*|simulat\w*|retries|retry|recover\w*|reconnect\w*|reuse|latency)\b/,
  ],
  [
    'compress',
    /\b(tokens?|inference|cach\w*|batch\w*|compress\w*|optimi[sz]\w*|aggregat\w*|throughput)\b/,
  ],
  [
    'route',
    /\b(rout\w*|split\w*|compar\w*|vs|versus|venues?|diversif\w*|allocat\w*|rebalanc\w*)\b/,
  ],
  [
    'settle',
    /\b(orders?|execut\w*|fills?|payments?|settle\w*|transfers?|funding|deposits?|withdraw\w*|trades?)\b/,
  ],
  [
    'signal',
    /\b(quotes?|alerts?|indicators?|signals?|feeds?|prices?|stream\w*|market data|websockets?|volatility)\b/,
  ],
]
const typical = {
  depth: 'settle',
  payoff: 'route',
  stream: 'signal',
  history: 'replay',
  model: 'compress',
  weights: 'route',
  orders: 'settle',
  client: 'check',
  text: 'read',
}
function match(rules, text) {
  return rules.find(([, pattern]) => pattern.test(text))?.[0]
}
export function topicPlan({ title, url }) {
  const clean = (str) =>
    str
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  const heading = clean(title)
  const slug = clean(url.split('/').at(-1))
  const choose = (rules) => match(rules, heading) || match(rules, slug)
  const input = choose(inputs) || 'text'
  const outcome = choose(outcomes) || typical[input]
  // Geometry follows the canonical article identity, never the build time.
  const seed = createHash('sha256').update(url).digest()
  return { input, outcome, seed }
}

// The two halves meet at (32,15). Keep all transient strokes separate from
// the fixed illustration so the reduced-motion view conveys the same idea.
export function compose(
  { input, outcome, seed },
  { path, dot, point, travel, flash, axis, muted, faint, accent },
) {
  const x = 9 + (seed.readUInt16BE(16) % 601) / 100
  const y = 6 + (seed[1] % 41) / 10
  const k = 44 + (seed[2] % 61) / 10
  const z = 6 + (seed[3] % 41) / 10
  const delay = 0.68 + (seed[4] % 133) / 1000
  const inset = +(seed[5] / 100).toFixed(2)
  const hop = (d, at = 0) => path(d, muted) + travel(d, at, 'quick', accent, 3.55)
  let a = ''
  switch (input) {
    case 'depth':
      for (let i = 0; i < 6; i++) {
        const py = 5 + 4 * i
        const len = 5 + (seed[6 + i] % 14)
        a += path('M2 ' + py + 'h' + len, i === 2 || i === 3 ? axis : faint, 1.3)
        if (i === 2 || i === 3) a += flash('M2 ' + py + 'h' + len, i === 2 ? 0 : 0.14)
      }
      a += hop('M21 15H32', 0.24)
      break
    case 'payoff': {
      const leg = 'M2 ' + (15 + y) + 'H' + x + 'L26 ' + (15 - y) + 'H30'
      a =
        path('M2 15H32', faint, 1, 'stroke-dasharray="2 3"') +
        path(leg, axis, 1.4) +
        point(x, 15 + y, 1.65) +
        travel(leg, 0, 'quick')
      break
    }
    case 'stream':
      for (const i of [-1, 0, 1]) {
        const py = 15 + y * i
        const d = 'M3 ' + py + 'H' + x + 'C21 ' + py + ' 20 15 32 15'
        a += path(d) + dot(3, py, 1.85)
        if (i !== 0) a += travel(d, i < 0 ? 0 : 0.2, 'quick', accent, 3.25)
      }
      break
    case 'history':
      for (let i = 0; i < 5; i++) {
        const top = 3 + (seed[i + 6] % 10),
          bottom = 17 + (seed[i + 11] % 10)
        const middle = Math.round((top + bottom) / 2)
        const d = 'M' + (3 + 5 * i) + ' ' + (middle - 3) + 'v6'
        a +=
          path('M' + (3 + 5 * i) + ' ' + top + 'V' + bottom, faint, 1) +
          path(d, i === 3 ? accent : axis, 2.8) +
          flash(d, 0.08 * i)
      }
      a += path('M26 15H32')
      break
    case 'model':
      for (const i of [-1, 1]) {
        const py = 15 + y * i
        const d = 'M3 15L' + x + ' ' + py + 'L27 15H32'
        a += path(d) + dot(x, py, 2.15) + travel(d, i < 0 ? 0 : 0.18, 'quick', accent, 3.25)
      }
      a += dot(3, 15, 2.1) + dot(27, 15, 2.1)
      break
    case 'weights':
      for (let i = 0; i < 4; i++) {
        const px = 3 + 5 * i,
          len = 4 + (seed[i + 6] % 17)
        const d = 'M' + px + ' 25v-' + len
        a += path(d, i === 1 ? accent : axis, 2) + flash(d, 0.06 * i)
      }
      a += path('M2 28H21', faint) + hop('M22 15H32', 0.15)
      break
    case 'orders':
      a =
        path('M2 10H' + x + 'M2 15H' + (x - 3) + 'M2 20H' + (x + 1), axis) +
        hop('M' + (x + 3) + ' 15H32') +
        dot(x + 3, 15, 2.2)
      break
    case 'client':
      a =
        path('M2 10l5 5-5 5M9 20h' + (x - 5), axis, 1.45) +
        flash('M9 20h' + (x - 5), 0) +
        hop('M' + (x + 7) + ' 15H32', 0.12)
      break
    default:
      for (let i = 0; i < 4; i++) {
        const d = 'M2 ' + (6 + 6 * i) + 'h' + (7 + (seed[6 + i] % 12))
        a += path(d, i === 1 ? accent : muted, 1.4) + flash(d, i * 0.09)
      }
      a += hop('M23 15H32', 0.25)
  }
  switch (outcome) {
    case 'check':
      a +=
        hop('M32 15H46', delay) +
        dot(54, 15, 8) +
        path('M50 15l3 3 5-6', accent, 1.5) +
        flash('M50 15l3 3 5-6', delay + 0.45)
      break
    case 'guard':
      a +=
        path('M35 ' + (15 - z) + 'H61M35 ' + (15 + z) + 'H61', faint, 1, 'stroke-dasharray="3 2"') +
        hop('M32 15H39L' + k + ' ' + (15 - z) + 'L56 ' + (15 + z - 3) + 'L62 15', delay) +
        point(k, 15 - z, 1.9)
      break
    case 'replay':
      a += hop(
        'M32 15H37Q37 ' +
          (15 - z) +
          ' ' +
          k +
          ' ' +
          (15 - z) +
          'H53Q61 ' +
          (15 - z) +
          ' 61 15Q61 ' +
          (15 + z) +
          ' 53 ' +
          (15 + z) +
          'H' +
          k +
          'Q37 ' +
          (15 + z) +
          ' 37 15',
        delay,
      )
      a += path('M40 12l-3 3-3-3', accent, 1.5)
      break
    case 'compress':
      for (let i = -2; i <= 2; i++) {
        const d = 'M32 ' + (15 + i * 5) + 'C' + k + ' ' + (15 + i * 5) + ' ' + k + ' 15 61 15'
        a += path(d, i === 0 ? axis : muted)
        if (i % 2 === 0) a += travel(d, delay + 0.04 * i, 'quick', accent, 3.2)
      }
      a += point(61, 15, 1.6)
      break
    case 'route':
      for (const i of [-1, 1]) {
        const d = 'M32 15H38C' + k + ' 15 ' + k + ' ' + (15 + z * i) + ' 59 ' + (15 + z * i)
        a += hop(d, delay + (i > 0 ? 0.12 : 0)) + dot(59, 15 + z * i, 2.6)
      }
      break
    case 'settle':
      a +=
        hop('M32 15H60', delay) +
        dot(k, 15, 2.45) +
        dot(59, 15, 3) +
        path('M' + k + ' 10V6h6M' + k + ' 20v4h6', faint) +
        point(59, 15, 1.3)
      break
    case 'signal':
      a += hop(
        'M32 15H39L' +
          k +
          ' ' +
          (15 - z) +
          'L' +
          (k + 4) +
          ' ' +
          (15 + z) +
          'L56 ' +
          (12 + inset) +
          'L61 15',
        delay,
      )
      break
    default:
      a +=
        hop('M32 15H' + k + 'V' + (15 - z) + 'H60', delay) +
        path('M' + k + ' 15V' + (15 + z) + 'H' + (54 + inset), faint) +
        dot(60, 15 - z, 2.25)
  }
  // Keep the final mark centered as stroke spacing varies across articles.
  const scale = 0.91 + (seed.readUInt16BE(18) % 160) / 1000
  return (
    '<g transform="translate(0 15) scale(1 ' +
    scale.toFixed(3) +
    ') translate(0 -15)">' +
    a +
    '</g>'
  )
}
