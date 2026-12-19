import { compose, topicPlan } from './trading-topics.mjs'
// One small diagram per essay. Every illustration has a complete resting state.
// All coordinates are local to a 64 × 30 box. Titles never enter the motion group.
const designs = new Map([
  ['alpaca-order-path-connection-reuse', 'reuse'],
  ['connect-alpaca-trading-mcp-server-to-ai-clients', 'clients'],
  ['spx-vs-spy-options', 'options'],
  ['ai-agent-audit-trail-alpaca-paper-order', 'audit'],
  ['how-to-choose-alpaca-mcp-or-cli', 'interface'],
  ['inference-optimization-in-ai-trading', 'tokens'],
])
const cycle = 8.4
export function diagram(svg, { accent, axis, muted, faint, border, bg }, article, w, h, index) {
  const kind = designs.get(article.url.split('/').at(-1))
  const phase = [0, 1.4, 2.8, 4.2, 5.6, 7, 0.7, 3.5, 6.3, 2.1][index] ?? 0
  const path = (d, color = muted, weight = 1.2, attr = '') =>
    '<path d="' +
    d +
    '" fill="none" stroke="' +
    color +
    '" stroke-width="' +
    weight +
    '" ' +
    attr +
    '/>'
  const dot = (x, y, r = 2.55, color = axis, fill = bg) =>
    '<circle cx="' +
    x +
    '" cy="' +
    y +
    '" r="' +
    r +
    '" stroke="' +
    color +
    '" stroke-width="1.25" fill="' +
    fill +
    '"/>'
  const point = (x, y, r = 2.05) => dot(x, y, r, accent, accent)
  const timings = []
  // Vary the delay between articles so that the eye can follow a single gesture.
  // The standalone still file has neither keyframes nor visible transient ink.
  function movement(name, offset = 0) {
    const cls = 'm' + timings.length
    const delay = +(phase + offset - cycle).toFixed(3)
    timings.push(
      '.' + cls + '{animation:' + name + ' ' + cycle + 's linear ' + delay + 's infinite}',
    )
    return 'class="' + cls + '" opacity="0"'
  }
  const travel = (d, offset = 0, style = 'flow', color = accent, r = 4.6) =>
    path(
      d,
      color,
      1.8,
      movement(style + 'Tail', offset) + ' pathLength="100" stroke-dasharray="19 110"',
    ) + path(d, color, r, movement(style, offset) + ' pathLength="100" stroke-dasharray="0.05 110"')
  const flash = (d, offset = 0) =>
    path(d, accent, 1.9, movement('ink', offset) + ' pathLength="100" stroke-dasharray="100 100"')
  let art = ''
  switch (kind) {
    case 'reuse': {
      const out = 'M4 15 Q4 6 14 6 H50 Q60 6 60 15'
      const back = 'M60 15 Q60 24 50 24 H14 Q4 24 4 15'
      art =
        path(out, axis) +
        path(back, muted) +
        path('M31 3 L35 6 31 9', accent, 1.4) +
        path('M33 21 L29 24 33 27', axis, 1.25) +
        dot(4, 15, 3) +
        dot(60, 15, 3) +
        travel(out, 0, 'quick') +
        travel(back, 0.63, 'quick')
      break
    }
    case 'clients': {
      const inputs = [4, 15, 26].map((y) => 'M4 ' + y + ' H12 C23 ' + y + ' 22 15 34 15')
      const output = 'M34 15 H60'
      art =
        inputs.map((d) => path(d)).join('') +
        path(output, axis) +
        [4, 15, 26].map((y) => dot(4, y, 2.3)).join('') +
        path('M34 9.8 L39.2 15 34 20.2 28.8 15 Z', axis, 1.3) +
        point(34, 15, 1.7) +
        dot(60, 15, 3) +
        travel(inputs[0], 0, 'quick') +
        travel(inputs[2], 0.25, 'quick') +
        travel(output, 0.85, 'quick')
      break
    }
    case 'options': {
      // A schematic strike and two contract curves, without invented price observations.
      const line = 'M2 24 H25 Q31 24 36 20 L61 3'
      art =
        path('M2 27 H62 M31 3 V28', border, 1, 'stroke-dasharray="2 3"') +
        path('M2 19 C19 19 29 18 39 12 L54 3', muted) +
        path(line, axis, 1.45) +
        point(31, 23, 1.95) +
        travel(line)
      break
    }
    case 'audit': {
      const road = 'M4 15 H46'
      art =
        path(road, muted) +
        path('M4 11 V6 H12 M18 19 V24 H26 M32 11 V6 H40', faint, 1.05) +
        path('M8 3 H12 M22 27 H26 M36 3 H40', faint, 1.05) +
        [4, 18, 32].map((x) => dot(x, 15, 2.6)).join('') +
        dot(53, 15, 8, axis) +
        path('M49 15 L52 18 57 12', accent, 1.6) +
        travel(road, 0, 'quick') +
        flash('M49 15 L52 18 57 12', 0.64)
      break
    }
    case 'interface': {
      const top = 'M21 15 C32 15 30 6 40 6 L49 6'
      const bottom = 'M21 15 C32 15 30 24 40 24 L48 24'
      art =
        path('M2 10 L7 15 2 20 M9 20 H16', axis, 1.5) +
        path(top) +
        path(bottom) +
        path('M49 6 H61', accent, 1.7) +
        path('M48 24 H60', muted) +
        dot(48, 24, 2.3) +
        dot(60, 24, 2.3) +
        travel(top, 0, 'quick') +
        travel(bottom, 0.58, 'quick') +
        flash('M9 20 H16', 0.4)
      break
    }
    case 'tokens': {
      for (let i = -3; i <= 3; i++) {
        const left = 15 + 3.8 * i,
          right = 15 + 4.5 * Math.sign(i)
        const d = 'M3 ' + left + ' H14 C29 ' + left + ' 29 ' + right + ' 44 ' + right + ' H60'
        art += path(d, i === 0 ? axis : muted, i === 0 ? 1.35 : 1.0)
        if (i % 2 === 0)
          art += travel(d, (i + 2) * 0.064, 'flow', i === 0 ? accent : axis, i === 0 ? 4.1 : 2.7)
      }
      art += path('M51 15 H60', accent, 1.8)
      break
    }
    default: {
      art = compose(topicPlan(article), {
        path,
        dot,
        point,
        travel,
        flash,
        axis,
        muted,
        faint,
        accent,
      })
    }
  }
  const style =
    '<style>@media (prefers-reduced-motion: no-preference){' +
    timings.join('') +
    '@keyframes flow{0%{stroke-dashoffset:0;opacity:0}1.5%{opacity:1}14%{opacity:1}15.5%,100%{stroke-dashoffset:-99.9;opacity:0}}' +
    '@keyframes quick{0%{stroke-dashoffset:0;opacity:0}1%{opacity:1}7%{opacity:1}8%,100%{stroke-dashoffset:-99.9;opacity:0}}' +
    '@keyframes flowTail{0%{stroke-dashoffset:19;opacity:0}1.5%{opacity:1}14%{opacity:1}15.5%,100%{stroke-dashoffset:-80.9;opacity:0}}' +
    '@keyframes quickTail{0%{stroke-dashoffset:19;opacity:0}1%{opacity:1}7%{opacity:1}8%,100%{stroke-dashoffset:-80.9;opacity:0}}' +
    '@keyframes ink{0%{stroke-dashoffset:100;opacity:0}1%{opacity:1}5%,8%{stroke-dashoffset:0;opacity:1}11%,100%{stroke-dashoffset:0;opacity:0}}' +
    '}</style>'
  const scale = w < 460 ? 0.7 : 1
  const transform = 'scale(2) translate(0 ' + h / 2 + ') scale(' + scale + ') translate(0 -15)'
  return svg.replace(
    '</svg>',
    style +
      '<g transform="' +
      transform +
      '" stroke-linejoin="round" stroke-linecap="round">' +
      art +
      '</g></svg>',
  )
}
