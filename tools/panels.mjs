import { day, rate, sign, volume, surface } from './draw.mjs'
import { shortTitle, remaining, fit, financeLabel } from './docket-art.mjs'
import { comparison } from './editions.mjs'

// Drawing units are CSS pixels at a representative width for each layout.
// The profile sidebar switches position at 768px, so these are not monotone in viewport width.
export const sizes = [270, 366, 460, 565, 738]
const tidy = (n) => +n.toFixed(2)
const compactTitle = (title) =>
  shortTitle(title)
    .replace(/^Stablecoin Regulations$/, 'Stablecoin rules')
    .replace(/^Pari-mutuel betting supervision$/, 'Pari-mutuel betting')
    .replace(/^Federal child support guidelines$/, 'Child support guidelines')
    .replace(/^French in private businesses$/, 'French in private firms')
    .replace(/^CDIC differential premiums$/, 'CDIC premiums')

export function image(s) {
  const { width, height } = s.canvas
  const base = s.canvas
    .getContent()
    .toString('utf8')
    .replace(/<rect fill="white"[^>]*\/>/, '')
    .replace(
      /<path fill="(#[a-fA-F0-9]{6})"/g,
      '<path fill="$1" stroke="$1" stroke-width="0.18" stroke-linejoin="round"',
    )
    .replace(
      '<svg ',
      '<svg shape-rendering="geometricPrecision" viewBox="0 0 ' + width + ' ' + height + '" ',
    )
    .replace(/(\d+\.\d{3,})(?![\dEe])/g, (n) => String(tidy(+n)))
  if (!base.includes('</svg>') || /<(text|image|script|foreignObject|a)\b|\bhref=/i.test(base))
    throw Error('Unexpected SVG content')
  return base
}

// GitHub's profile h4 is 14 CSS px. Avoid a root viewBox here so the label
// stays at that size. Only the plot stretches into the space between columns.
const menuSize = 14
export function frame(height, content, divider = '') {
  const rule = divider
    ? '<line x1="0" y1=".6" x2="100%" y2=".6" stroke="' + divider + '" stroke-width="1"/>'
    : ''
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="' +
    height +
    '" shape-rendering="geometricPrecision">' +
    rule +
    content +
    '</svg>'
  )
}

export function column(s, side = 'left') {
  // A viewBox no wider than its content aligns to the requested edge at
  // natural size. A fixed height keeps text and the native marker centered.
  const align = side === 'right' ? 'xMaxYMid' : 'xMinYMid'
  const { width, height } = s.canvas
  const inner = image(s).replace(/^[^]*?<svg[^>]*>/, '')
  return (
    '<svg width="100%" height="100%" viewBox="0 0 ' +
    width +
    ' ' +
    height +
    '" preserveAspectRatio="' +
    align +
    ' meet">' +
    inner
  )
}

function headingColumn(label, h, width) {
  const s = surface(width, h, false, 1, true)
  s.type(label, 1, h / 2 - 1 + menuSize * 0.35, menuSize, 'book', s.colors.ink, 'left', -0.2)
  return column(s)
}

export function menuHeading(label) {
  return frame(44, headingColumn(label, 44, 210))
}

const motion = `<style>
@media (prefers-reduced-motion: no-preference) {
  .trace { stroke-dasharray:1 1; animation: draw .94s cubic-bezier(.24,.62,.28,1) both }
  .pin { transform-box:fill-box; transform-origin:center; animation: rest .27s cubic-bezier(.15,.85,.45,1) both }
  @keyframes rest { from { opacity:.3; transform:scale(.53) } to { opacity:1; transform:scale(1) } }
  @keyframes draw { from { stroke-dashoffset:1 } to { stroke-dashoffset:0 } }
}
</style>`

// Densest run of deadlines in eight consecutive calendar dates. Ties favor the earlier run.
export function cluster(docket) {
  let best = []
  for (const e of docket.events) {
    const span = docket.events.filter((p) => p.closes >= e.closes && remaining(p, e.closes) <= 7)
    if (span.length > best.length) best = span
  }
  if (best.length < 3) return null
  const first = best[0].closes,
    last = best.at(-1).closes
  const start = first.slice(0, 7) === last.slice(0, 7) ? String(+first.slice(-2)) : day(first)
  return {
    first,
    last,
    count: best.length,
    label: best.length + ' close ' + (first === last ? '' : start + '–') + day(last),
  }
}

// A dated series is drawn from a broad smoothing window at the back to a
// high-resolution trace in front. SVG is an isolated image on GitHub.

function row(w, dark, label, number, unit) {
  const tiny = w <= 270,
    small = w < 450,
    big = w === 738
  const height = tiny ? 44 : small ? 46 : big ? 54 : 50
  const left = tiny ? 106 : small ? 122 : big ? 148 : w === 565 ? 134 : 125
  const space = tiny ? 65 : small ? 80 : big ? 113 : w === 565 ? 98 : 87
  const right = w - space
  const s = surface(space, height, dark, 1, true)
  const b = tiny ? 16.8 : small ? 18 : big ? 23 : 20
  const cy = height / 2 - 1
  const {
    type,
    colors: { ink },
  } = s
  const unitSize = b * (unit === '%' ? 0.77 : 0.72)
  const tail = type(
    unit.trim(),
    space - 1.5,
    cy + 0.35 * b,
    unitSize,
    'book',
    ink,
    'right',
    -0.026 * unitSize,
  )
  const pad = unit === '%' ? b * 0.135 : unit.length === 1 ? b * 0.17 : b * 0.205
  type(
    number,
    space - 1.5 - tail - pad,
    cy + 0.35 * b,
    b,
    'book',
    ink,
    'right',
    -0.04 * b,
    space - tail - pad - 8,
  )
  const labels = headingColumn(label, height, left) + column(s, 'right')
  return { s, w, height, labels, left, right, t: small ? 7 : 6, b: height - (small ? 8 : 7) }
}
function smooth(data, t, sigma) {
  let sum = 0,
    weights = 0
  for (let i = 0; i < data.length; i++) {
    const weight = Math.exp(-0.5 * ((i - t) / sigma) ** 2)
    sum += weight * data[i]
    weights += weight
  }
  return sum / weights
}

// Keep measured sessions on the front edge. The monotone Hermite segments
// preserve every observation and cannot create extra highs or lows.
export function interpolate(values, t) {
  const n = values.length - 1
  const i = Math.max(0, Math.min(n - 1, Math.floor(t)))
  const slope = (j) => {
    if (j === 0) return values[1] - values[0]
    if (j === n) return values[n] - values[n - 1]
    const a = values[j] - values[j - 1],
      b = values[j + 1] - values[j]
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  }
  const f = Math.max(0, Math.min(1, t - i)),
    g = 1 - f
  return (
    (1 + 2 * f) * g * g * values[i] +
    (1 + 2 * g) * f * f * values[i + 1] +
    f * g * (g * slope(i) - f * slope(i + 1))
  )
}

// The projected surface is drawn front to back. Each contour is a function
// of x. Intersect a segment with every nearer contour on the shared x grid,
// then emit only the visible intervals. No opaque fills or theme-colored masks.
function wires(box, values, focal, sessions) {
  const { s, w, t, b, left, right, height, labels } = box
  const { ink, accent, axis } = s.colors
  const tiny = w <= 270,
    small = w < 450,
    big = w > 650
  const depth = big ? 14 : small ? 7 : 11
  const span = right - left,
    h = b - t
  const pitch = big ? 3 : small ? 2 : 3
  const steps = sessions ? 59 * pitch : big ? 208 : small ? 96 : 152
  const step = span / (steps + depth - 1)
  const P = (k, v) => tidy(left + k * step) + ' ' + tidy(v)
  const floor = Array(steps + depth).fill(Infinity)
  let layer = '',
    front,
    marker = '',
    edge = ''
  for (let j = 0; j < depth; j++) {
    const q = 1 - j / (depth - 1),
      primary = j === 0
    // Remove platform-specific rounding noise from the unit interval before
    // projection. SVG coordinates are stored to two decimal places.
    const normalized = values(steps, q).map((p) => Number(p.toFixed(10)))
    const points = normalized.map((p) => t + h * (0.57 + 0.43 * q - 0.57 * p))
    let path = '',
      mesh = '',
      drawing = false
    const advance = (a, y0, b, y1) => {
      if (!drawing) path += 'M' + P(a, y0)
      path += 'L' + P(b, y1)
      drawing = true
    }
    for (let k = 0; k < steps; k++) {
      const x = k + j,
        y0 = points[k],
        y1 = points[k + 1]
      const a = y0 - floor[x],
        d = y1 - floor[x + 1]
      if (!Number.isFinite(d) || (a <= 0 && d <= 0)) advance(x, y0, x + 1, y1)
      else if (a >= 0 && d >= 0) drawing = false
      else {
        const f = a / (a - d),
          y = y0 + f * (y1 - y0)
        if (a < 0) {
          advance(x, y0, x + f, y)
          drawing = false
        } else {
          drawing = false
          advance(x + f, y, x + 1, y1)
        }
      }
    }
    if (!tiny && front) {
      const skip = small ? 8 : big ? 3 : 4
      for (let k = 0; k <= steps; k += skip) {
        const i = k + j
        // Only join ridges on the visible face, leaving the silhouette clean.
        if (points[k] > floor[i] || front[k] > floor[i - 1] + 0.001) continue
        mesh += 'M' + P(i - 1, front[k]) + 'L' + P(i, points[k])
      }
    }
    for (let k = 0; k <= steps; k++) floor[k + j] = Math.min(floor[k + j], points[k])
    const weight = primary ? (small ? 1.52 : 1.7) : small ? 0.78 : 0.83
    const opacity = primary ? 1 : tidy(0.24 + 0.5 * q ** 1.4)
    const delay = Math.round(160 * q)
    const stroke = 'fill="none" stroke-linejoin="round" stroke-linecap="round"'
    if (mesh)
      layer +=
        '<path ' +
        stroke +
        ' d="' +
        mesh +
        '" stroke="' +
        ink +
        '" stroke-width=".69" opacity=".19"/>'
    if (path) {
      const style = ' d="' + path + '" ' + stroke + ' stroke-width="' + weight + '"'
      if (primary) edge += '<path ' + style + ' stroke="' + axis + '" opacity=".53"/>'
      const strokePath =
        '<path ' +
        style +
        ' stroke="' +
        (primary ? accent : ink) +
        '" pathLength="1" opacity="' +
        opacity +
        '" class="trace" style="animation-delay:' +
        delay +
        'ms"/>'
      if (primary) edge += strokePath
      else layer += strokePath
    }
    if (primary && focal !== null) {
      const x = steps * focal,
        y = interpolate(points, x)
      marker =
        '<circle class="pin" cx="' +
        tidy((100 * x * step) / span) +
        '%" cy="' +
        tidy(y) +
        '" r="' +
        (small ? 2.15 : 2.95) +
        '" fill="' +
        accent +
        '" style="animation-delay:' +
        Math.round(60 + 745 * focal) +
        'ms"/>'
    }
    front = points
  }
  // SVG lengths expressed as percentages work in WebKit and Chromium.
  // Keep the pin outside the stretched viewBox so it stays circular.
  const plot =
    '<svg x="' +
    tidy((100 * left) / w) +
    '%" height="100%" width="' +
    tidy((100 * span) / w) +
    '%" overflow="visible">' +
    '<svg width="100%" height="100%" viewBox="' +
    left +
    ' 0 ' +
    span +
    ' ' +
    height +
    '" preserveAspectRatio="none" overflow="visible">' +
    layer +
    edge +
    '</svg>' +
    marker +
    '</svg>'
  return frame(height, motion + labels + plot)
}

export function rateSummary(history, w, dark, label = 'Overnight rate') {
  const series = history.slice(-60).map((r) => r[2])
  const box = row(w, dark, label, rate(series.at(-1)).slice(0, -1), '%')
  const low = Math.min(...series),
    range = Math.max(1, Math.max(...series) - low)
  return wires(
    box,
    (samples, q) => {
      const sigma = 6.7 * (1 - q) ** 1.3
      const line = sigma < 0.2 ? series : series.map((_, i) => smooth(series, i, sigma))
      return Array.from(
        { length: samples + 1 },
        (_, i) => (interpolate(line, (59 * i) / samples) - low) / range,
      )
    },
    1,
    true,
  )
}

// The two outer edges show each token’s own distribution. A network occupies
// one equal-width slot. The ridges between the two edges are perspective lines.
export function distributionSummary(w, label, amount, suffix, back, front) {
  const box = row(w, false, label, amount, suffix)
  const n = front.length
  const peak = front.indexOf(Math.max(...front))
  return wires(
    box,
    (steps, depth) => {
      const heights = front.map((value, i) => value * depth + back[i] * (1 - depth))
      return Array.from({ length: steps + 1 }, (_, i) => {
        const pos = Math.min(n - 1e-8, (n * i) / steps)
        const index = Math.floor(pos)
        const x = 2 * (pos - index) - 1
        return heights[index] * (1 - x * x) ** 2
      })
    },
    (peak + 0.5) / n,
    false,
  )
}

export function policySummary(docket, w, dark, label = 'Consultations') {
  const { events, asOf } = docket
  const box = row(w, dark, label, String(events.length), 'open')
  const closes = events.map((e) => remaining(e, asOf))
  const to = Math.max(14, ...closes),
    edge = 5
  return wires(
    box,
    (n, z) => {
      const width = Math.max(1.36, ((to + 2 * edge) * 1.3) / n) + 3.8 * (1 - z)
      const windows = Array.from({ length: n + 1 }, (_, i) => {
        const day = ((to + 2 * edge) * i) / n - edge
        return closes.reduce((sum, d) => sum + Math.exp(-0.5 * ((d - day) / width) ** 2), 0)
      })
      const high = Math.max(0.01, ...windows)
      return windows.map((v) => v / high)
    },
    events.length ? (closes[0] + edge) / (to + 2 * edge) : null,
    false,
  )
}
// The two periods use identical baselines and domains. Instead of a separate
// y-axis the signed basis-point readings sit below their own trading session.
export function study(history, w, dark, index = 0, euro = null) {
  const { events, count, label } = euro || comparison(history.slice(-60))
  const header = index < 0,
    big = w > 650,
    tiny = w === 270,
    small = w < 450
  const h = header ? 30 : small ? 69 : big ? 61 : 58
  const s = surface(w, h, dark, 2, true)
  const {
    type,
    line,
    circle,
    colors: { axis, muted, border, grid, ink, accent, bg },
  } = s
  const font = big ? 15.6 : tiny ? 13.1 : 14.5
  const xTarget = big ? 172 : small ? 0 : w > 500 ? 144 : 126
  const left = small ? (tiny ? 72 : 85) : xTarget + 30
  const right = w - (small ? (tiny ? 60 : 78) : big ? 240 : w > 500 ? 186 : 156)
  const xMatch = w - (small ? 2 : big ? 146 : w > 500 ? 114 : 91)
  if (header) {
    const size = big ? 13.8 : tiny ? 11.75 : 12.8
    type(label, 1, 19, size, 'book', muted)
    if (!small) type(euro ? 'DFR' : 'Target', xTarget, 19, size, 'book', muted, 'right')
    type(
      euro ? '€STR − DFR, bp' : 'CORRA vs target, bp',
      (left + right) / 2,
      19,
      size,
      'book',
      muted,
      'center',
      -0.12,
      right - left + 4,
    )
    type(
      euro ? 'Avg. €STR' : 'At target',
      xMatch,
      19,
      size,
      'book',
      muted,
      'right',
      0,
      small ? w - right - 4 : 80,
    )
    if (!small)
      type(big ? 'Avg. daily volume' : 'Avg. vol.', w - 2, 19, size, 'book', muted, 'right')
    return image(s)
  }
  const e = events[index],
    recent = index === events.length - 1,
    color = recent ? accent : axis
  line(0, 0.6, w, 0.6, grid)
  const y = h / 2 + font * 0.35
  const len = type(
    day(e.d),
    1,
    small ? y - 9 : y,
    font,
    'sans',
    ink,
    'left',
    -0.15,
    small ? left - 20 : 62,
  )
  arrow(s, len + 12, (small ? y - 9 : y) - 0.34 * font, muted)
  type(
    rate(e.t),
    small ? 1 : xTarget,
    small ? y + 11 : y,
    small ? font - 1 : font,
    small ? 'regular' : 'book',
    small ? axis : ink,
    small ? 'left' : 'right',
    -0.16,
    small ? left - 7 : 54,
  )
  type(
    euro ? rate(e.meanRate) : e.matching + ' of ' + count,
    xMatch,
    y,
    font,
    'book',
    euro ? color : e.matching === count ? accent : ink,
    'right',
    -0.16,
    small ? w - right - 9 : 62,
  )
  if (!small)
    type(
      euro ? '€' + (e.meanVol / 1e9).toFixed(2) + 'B' : volume(e.meanVol),
      w - 2,
      y,
      font,
      'book',
      ink,
      'right',
      -0.15,
      w - xMatch - 10,
    )
  const values = events.flatMap((row) => row.spreads)
  // For the euro area, both windows share a scale of at least one basis
  // point. Only draw the zero line when that level is in view.
  const high = Math.max(...values)
  const low = Math.min(...values)
  const pad = Math.max(0, 1 - (high - low)) / 2
  const hi = euro ? high + pad : Math.max(0, high)
  const lo = euro ? low - pad : Math.min(0, low)
  const a = small ? 15 : 12,
    b = h - 26
  const Y = (v) => (hi !== lo ? a + ((hi - v) * (b - a)) / (hi - lo) : (a + b) / 2)
  const pitch = (right - left) / count
  const pts = e.spreads.map((v, i) => [left + pitch * (i + 0.5), Y(v)])
  if (lo <= 0 && hi >= 0) line(left, Y(0), right, Y(0), border, 0.8)
  for (let i = 1; i < pts.length; i++) line(...pts[i - 1], ...pts[i], color, 1.3)
  for (const [i, [x, y]] of pts.entries()) {
    circle(x, y, 3.15, recent ? color : bg, bg, 2)
    circle(x, y, recent ? 2.45 : 2.2, recent ? color : bg, color, 1.3)
    type(
      sign(e.spreads[i]),
      x,
      h - 7,
      small ? 11.7 : 12.7,
      'book',
      axis,
      'center',
      -0.18,
      pitch - (euro ? 4.5 : 2),
    )
  }
  return image(s)
}
// A target range has two boundaries. Map the observed mean to its true
// position between them, retaining space outside the band for excursions.
export function fedStudy(study, width, index) {
  const { events, label, count } = study
  const header = index < 0,
    big = width > 650,
    small = width < 450,
    tiny = width === 270
  const height = header ? 29 : small ? 60 : big ? 55 : 54
  const s = surface(width, height, false, 2, true)
  const {
    type,
    line,
    circle,
    colors: { axis, ink, muted, grid, border, accent, bg },
  } = s
  const center = height / 2
  const font = big ? 15.6 : tiny ? 13.1 : 14.5
  const xAvg = big ? 170 : width > 500 ? 135 : 119
  const xMatch = width - (small ? 2 : big ? 146 : width > 500 ? 114 : 91)
  const left = small ? (tiny ? 70 : 86) : xAvg + (big ? 31 : 18)
  const right = xMatch - (tiny ? 58 : small ? 70 : big ? 94 : width > 500 ? 76 : 66)
  if (header) {
    const size = big ? 13.8 : tiny ? 11.75 : 12.8
    type(small ? 'Avg. EFFR' : label, 1, 19, size, 'book', muted)
    if (!small) type('Avg. EFFR', xAvg, 19, size, 'book', muted, 'right')
    type('Target range', (left + right) / 2, 19, size, 'book', muted, 'center', -0.12, right - left)
    type('In range', xMatch, 19, size, 'book', muted, 'right')
    if (!small)
      type(big ? 'Avg. daily volume' : 'Avg. vol.', width - 2, 19, size, 'book', muted, 'right')
    return image(s)
  }
  const e = events[index]
  const recent = index === events.length - 1
  const color = recent ? accent : axis
  const readings = e.spreads.map((v) => v + e.t)
  const avg = readings.reduce((a, b) => a + b, 0) / readings.length
  const y = center + font * 0.35
  line(0, 0.6, width, 0.6, grid)
  const labelY = small ? y - 9 : y
  const len = type(day(e.d), 1, labelY, font, 'sans', ink, 'left', -0.15, small ? left - 20 : 62)
  arrow(s, len + 12, labelY - 0.34 * font, muted)
  type(
    rate(+avg.toFixed(1)),
    small ? 1 : xAvg,
    small ? y + 10 : y,
    small ? font - 1 : font,
    'book',
    ink,
    small ? 'left' : 'right',
    -0.16,
    small ? left - 5 : xAvg - 63,
  )
  type(
    e.matching + ' of ' + count,
    xMatch,
    y,
    font,
    'book',
    e.matching === count ? accent : ink,
    'right',
    -0.16,
    small ? width - right - 8 : 60,
  )
  if (!small)
    type(
      'US$' + (e.meanVol / 1e9).toFixed(2) + 'B',
      width - 2,
      y,
      font,
      'book',
      ink,
      'right',
      -0.15,
      width - xMatch - 10,
    )
  const stack = width <= 460
  const lab = stack ? 12.5 : big ? 14.8 : 13.6
  const l = left + (stack ? 4 : big ? 59 : 53),
    r = right - (stack ? 4 : big ? 59 : 53)
  const cy = stack ? center - 7 : center
  const a = Math.min(e.lower, ...readings),
    b = Math.max(e.upper, ...readings)
  const X = (v) => (a === b ? (l + r) / 2 : l + ((v - a) * (r - l)) / (b - a))
  const lo = X(e.lower),
    hi = X(e.upper)
  line(l, cy, r, cy, grid, 1)
  if (hi > lo) {
    line(lo, cy, hi, cy, border, 1.6)
    for (let j = 0; j <= 10; j++) {
      const x = lo + ((hi - lo) * j) / 10
      const d = j % 10 === 0 ? 5 : j === 5 ? 4 : 2.4
      line(x, cy - d, x, cy + d, j % 5 === 0 ? muted : border, 1)
    }
  }
  const min = X(Math.min(...readings)),
    max = X(Math.max(...readings))
  line(min, cy, max, cy, color, 2.6)
  circle(X(avg), cy, 4.4, bg)
  circle(X(avg), cy, 3.25, recent ? color : bg, color, 1.45)
  type(
    rate(e.lower),
    stack ? left : l - 9,
    stack ? y + 10 : y,
    lab,
    'book',
    axis,
    stack ? 'left' : 'right',
    -0.16,
    stack ? (right - left) / 2 - 2 : l - 9 - left,
  )
  type(
    rate(e.upper),
    stack ? right : r + 9,
    stack ? y + 10 : y,
    lab,
    'book',
    axis,
    stack ? 'right' : 'left',
    -0.16,
    stack ? (right - left) / 2 - 2 : right - r - 9,
  )
  return image(s)
}

export function arrow(s, x, y, color) {
  s.line(x - 3.5, y + 3.5, x + 3.5, y - 3.5, color, 1.05)
  s.line(x - 3, y - 3.5, x + 4, y - 3.5, color, 1.05)
  s.line(x + 3.5, y - 3.5, x + 3.5, y + 3, color, 1.05)
}
// Prefer meaningful words when two long titles would otherwise truncate to
// exactly the same visible text. The accessible link always uses the full title.
const labelCache = new WeakMap()
export function proposalLabels(s, docket, small, width, font) {
  let cache = labelCache.get(docket)
  if (!cache) {
    cache = new Map()
    labelCache.set(docket, cache)
  }
  const key = width + '/' + small + '/' + font
  if (cache.has(key)) return cache.get(key)
  const trim = (t) => fit(s, t, width * 1.115, font, 'regular')
  const titles = docket.events.map((e) =>
    (docket.label
      ? docket.label(e, small)
      : e.agency
        ? financeLabel(e, small)
        : small
          ? compactTitle(e.title)
          : shortTitle(e.title)
    )
      .replace(/^(?:Rules|Regulations|Guidelines) Amending (?:the )?/i, '')
      .replace(/^Certain Regulations Made Under the /i, ''),
  )
  const out = titles.map(trim)
  const groups = new Map()
  out.forEach((text, i) => {
    if (!groups.has(text)) groups.set(text, [])
    groups.get(text).push(titles[i])
  })
  const used = new Set()
  for (let i = 0; i < out.length; i++) {
    const text = out[i]
    const others = groups.get(text)
    let label = text
    if (others.length > 1) {
      const pieces = others.map((t) => t.split(/\s+/))
      let j = 0
      while (pieces[0][j] && pieces.every((p) => p[j] === pieces[0][j])) j++
      const specific = titles[i].split(/\s+/).slice(j).join(' ')
      if (specific) label = trim((j ? '… ' : '') + specific)
    }
    if (used.has(label)) {
      const suffix = ' (' + (i + 1) + ')'
      s.ctx.font = font + 'px OVregular'
      label =
        fit(s, titles[i], width - s.ctx.measureText(suffix).width - 2, font, 'regular') + suffix
    }
    used.add(label)
    out[i] = label
  }
  cache.set(key, out)
  return out
}

// Two native links meet at a shared boundary. Preserve equal pixel heights at
// every breakpoint so the calendar target fills the height of the row.
function deadlineCell(docket, index, width, dark, end) {
  const { events, asOf } = docket,
    e = events[index]
  const big = width > 650,
    tiny = width === 270,
    compact = width < 450
  const w = (width * (end ? 17 : 75)) / 92,
    h = e.agency ? (tiny ? 42 : big ? 35 : 38) : tiny ? 45 : big ? 40 : 42
  const s = surface(w, h, dark, 2, true)
  const d = remaining(e, asOf)
  const {
    line,
    colors: { axis, accent, grid },
  } = s
  const newMonth = !index || events[index - 1].closes.slice(0, 7) !== e.closes.slice(0, 7)
  if (newMonth) line(0, 0.55, w, 0.55, grid, 1)
  return { s, e, d, w, h, mid: h / 2, big, tiny, compact, color: d <= 7 ? accent : axis }
}
export function proposal(docket, index, width, dark) {
  const { s, e, d, w, h, mid, big, compact, tiny, color } = deadlineCell(
    docket,
    index,
    width,
    dark,
    false,
  )
  const {
    type,
    line,
    circle,
    colors: { grid, border, ink, muted },
  } = s
  const font = big ? 15.7 : tiny ? 14.45 : 15
  const dateW = tiny ? 57 : big ? 83 : 68
  const agency = e.agency
  const L = (big ? 348 : compact ? 255 : width > 500 ? 294 : 252) + (agency ? (big ? 71 : 43) : 0)
  const start = dateW + (agency ? (big ? 66 : tiny ? 0 : 49) : 0)
  const R = w - 6,
    useRail = !compact && R - L >= 75
  const titleEnd = useRail ? L - 20 : w - 2
  const text = proposalLabels(
    s,
    docket,
    compact || (agency && width < 650),
    titleEnd - start,
    font,
  )[index]
  type(day(e.closes), 1, mid + 5, font - 0.25, 'sans', color, 'left', -0.19, dateW - 9)
  if (agency && !tiny)
    type(
      agency.includes('/') ? 'Joint' : agency,
      dateW,
      mid + 4.4,
      big ? 13.1 : 12.0,
      'book',
      muted,
      'left',
      0.04,
      start - dateW - 7,
    )
  type(text, start, mid + 5, font, 'regular', ink, 'left', -0.22, titleEnd - start)
  if (useRail) {
    const n = Math.max(1, remaining(docket.events.at(-1), docket.asOf))
    const stop = L + (d * (R - L)) / n
    const perTick = 7 * Math.max(1, Math.ceil((n * 5) / (7 * (R - L))))
    line(L, mid, R, mid, grid, 1)
    for (let day = 0; day <= n; day += perTick) {
      const x = L + (day * (R - L)) / n
      line(x, mid - 2.65, x, mid + 2.65, day <= d ? muted : border, 1)
    }
    line(L, mid, stop, mid, color, 1.1)
    circle(stop, mid, 2.75, color)
  }
  return image(s)
}
export function calendarIcon(docket, index, width, dark) {
  const { s, d, w, mid, big, compact, color } = deadlineCell(docket, index, width, dark, true)
  const {
    type,
    ctx,
    colors: { axis },
  } = s
  if (!compact)
    type(
      d === 0 ? 'Today' : d === 1 ? '1 day' : d + ' days',
      w - (big ? 38 : 31),
      mid + 5,
      big ? 14.9 : 13.8,
      'regular',
      color,
      'right',
      -0.17,
      w - (big ? 44 : 35),
    )
  const x = w - 11,
    y = mid - 0.4
  ctx.strokeStyle = axis
  ctx.lineWidth = 1.25
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.roundRect(x - 7.6, y - 6.35, 15.2, 14.3, 2.4)
  for (const dir of [-1, 1]) {
    ctx.moveTo(x + dir * 3.8, y - 8.15)
    ctx.lineTo(x + dir * 3.8, y - 4.6)
  }
  ctx.moveTo(x - 7.5, y - 2.25)
  ctx.lineTo(x + 7.5, y - 2.25)
  ctx.stroke()
  for (const X of [-3.5, 0, 3.5])
    for (const Y of [1.25, 4.55]) if (!(X === 3.5 && Y === 4.55)) s.circle(x + X, y + Y, 0.73, axis)
  return image(s)
}
// Each side is one genuine GitHub link. The rule, label and glyph share a hit area.
export function action(width, right, label, description) {
  const w = Math.round((width * (right ? 30 : 62)) / 92)
  const tiny = width === 270,
    big = width > 650
  const h = tiny ? 53 : 39
  const s = surface(w, h, false, 2, true)
  const {
    type,
    line,
    colors: { axis, muted, grid },
  } = s
  const size = big ? 14 : tiny ? 13 : 13.5
  const y = tiny && !right ? 17 : h / 2 + 6
  line(0, 0.65, w, 0.65, grid, 1)
  const len = type(
    label,
    right ? w - 17 : 1,
    y,
    size,
    'book',
    axis,
    right ? 'right' : 'left',
    -0.08,
    w - 18,
  )
  const X = right ? w - 6 : len + 12,
    Y = y - 0.34 * size
  line(X - 3.5, Y + 3.5, X + 3.5, Y - 3.5, axis, 1.12)
  line(X - 3, Y - 3.5, X + 4, Y - 3.5, axis, 1.12)
  line(X + 3.5, Y - 3.5, X + 3.5, Y + 3, axis, 1.12)
  if (!right) {
    const dx = tiny ? 1 : X + 19
    type(description, dx, tiny ? 36 : y, size - 0.5, 'regular', muted, 'left', -0.09, w - dx - 1)
  }
  return image(s)
}

// The source line is itself a native disclosure. Keep the terms, source
// definition and original observations available together at every width.
export function sourceNote(w, date, source = 'New York Fed', action = '') {
  const tiny = w === 270
  const h = tiny ? 52 : 44
  const left = surface(tiny ? 112 : 198, h, false, 1, true)
  const right = surface(114, h, false, 1, true)
  const { axis, muted, grid } = left.colors
  const y = h / 2 - 1 + menuSize * 0.35
  const length = left.type(source, 1, tiny ? 19 : y, menuSize, 'book', axis, 'left', -0.14)
  left.type(date, tiny ? 1 : length + 16, tiny ? 37 : y, 13, 'regular', muted, 'left', -0.09)
  right.type(
    action || (tiny ? 'Data & terms' : 'Data and terms'),
    112,
    y,
    menuSize,
    'book',
    axis,
    'right',
    -0.2,
  )
  return frame(h, column(left) + column(right, 'right'), grid)
}

// Avoid splitting a month or a day when the list will fit after a small adjustment.
export function firstGroup(events) {
  if (events.length <= 8) return events.length
  const choices = [6, 5, 7, 4, 8]
  for (const n of [7, 10])
    for (const i of choices)
      if (events[i].closes.slice(0, n) !== events[i - 1].closes.slice(0, n)) return i
  return 6
}
export function laterDates(w, events, noun = 'proposal') {
  const h = 44
  const left = surface(125, h, false, 1, true)
  const right = surface(90, h, false, 1, true)
  const { axis, grid } = left.colors
  const y = h / 2 - 1 + menuSize * 0.35
  const first = events[0].closes,
    last = events.at(-1).closes
  const from = first.slice(0, 7) === last.slice(0, 7) ? Number(first.slice(-2)) : day(first)
  const range = first === last ? day(last) : from + '–' + day(last)
  left.type(
    events.length + ' more ' + noun + (events.length === 1 ? '' : 's'),
    1,
    y,
    menuSize,
    'book',
    axis,
    'left',
    -0.14,
    122,
  )
  right.type(range, 88, y, 13, 'regular', axis, 'right', -0.08, 86)
  return frame(h, column(left) + column(right, 'right'), grid)
}

// Each source is a real anchor on GitHub. The three adjacent pictures use
// the same 92% span and the same inset as the disclosure above them.
export const sourceWidths = [34, 27, 31]
export function referenceLink(width, i, label) {
  const w = (width * sourceWidths[i]) / 92
  const s = surface(w, 37, false, 2, true)
  const { axis } = s.colors
  const size = width <= 270 ? 12.15 : width > 650 ? 14.5 : 14
  const text = label
  const y = 18 + 0.35 * size
  const x = i === 0 ? 1 : i === 1 ? w / 2 - 8 : w - 17
  const length = s.type(
    text,
    x,
    y,
    size,
    'book',
    axis,
    i === 0 ? 'left' : i === 1 ? 'center' : 'right',
    -0.1,
    w - 21,
  )
  arrow(s, x + length * (1 - i / 2) + 11, y - size * 0.33, axis)
  return image(s)
}

// GitHub removes custom margins from markup, so wrap the explanation in the
// same coordinate space as its summary. Keep the full text in the alt attribute.
export function sourceExplanation(w, paragraphs) {
  const font = w === 270 ? 13.3 : w > 650 ? 14.2 : 13.7
  const leading = font * 1.43
  const measure = surface(w, 30, false, 2, true).ctx
  measure.font = font + 'px OVregular'
  const wrapped = paragraphs.map((text) => {
    const lines = []
    let line = ''
    for (const word of text.split(/\s+/)) {
      const candidate = line ? line + ' ' + word : word
      if (line && measure.measureText(candidate).width > w - 7) {
        lines.push(line)
        line = word
      } else line = candidate
    }
    if (line) lines.push(line)
    if (lines.length > 1) {
      const i = lines.length - 1
      const words = lines[i - 1].split(' ')
      while (words.length > 1 && measure.measureText(lines[i]).width < w * 0.34) {
        const next = words.at(-1) + ' ' + lines[i]
        if (measure.measureText(next).width > w - 7) break
        lines[i] = next
        words.pop()
      }
      lines[i - 1] = words.join(' ')
    }
    return lines
  })
  const gap = leading * 0.55
  const height = Math.ceil(wrapped.flat().length * leading + (wrapped.length - 1) * gap + 7)
  const s = surface(w, height, false, 2, true)
  let y = font + 2
  for (const [index, lines] of wrapped.entries()) {
    for (const line of lines) {
      s.type(line, 1, y, font, 'regular', index ? s.colors.muted : s.colors.axis, 'left', 0, w - 3)
      y += leading
    }
    y += gap
  }
  return image(s)
}
