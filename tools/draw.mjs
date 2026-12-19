import { createCanvas, GlobalFonts, SvgExportFlag } from '@napi-rs/canvas'
import { fileURLToPath } from 'node:url'
for (const face of ['regular', 'sans', 'book']) {
  const name = fileURLToPath(new URL('../fonts/' + face + '.ttf', import.meta.url))
  if (!GlobalFonts.registerFromPath(name, 'OV' + face)) throw Error('Missing typeface ' + face)
}
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const day = (d, long = false) =>
  +d.slice(-2) + ' ' + months[Number(d.slice(5, 7)) - 1] + (long ? ' ' + d.slice(0, 4) : '')
const rate = (v) => (v / 100).toFixed(Number.isInteger(v) ? 2 : 3) + '%'
const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Number(Math.abs(v).toFixed(3))
const volume = (v) => 'C$' + (v / 1e9).toFixed(2) + 'B'
function finding(history) {
  const last = history.at(-1)
  if (last[1] !== last[2]) return sign(last[2] - last[1]) + ' bp vs ' + rate(last[1]) + ' target'
  let first = history.length - 1
  while (first > 0 && history[first - 1][1] === last[1] && history[first - 1][2] === last[1]) first--
  if (!first) return 'At this target for ' + history.length + '+ sessions'
  if (first === history.length - 1) return 'At target'
  return 'At this target for ' + (history.length - first) + ' sessions'
}
const benchmark = 'Canadian Overnight Repo Rate Average (CORRA)'
function altText(rows, history = rows) {
  const [d, t, c] = rows.at(-1)
  return (
    benchmark +
    ', ' +
    rows.length +
    ' sessions through ' +
    day(d, true) +
    '. CORRA ' +
    rate(c) +
    ', policy target ' +
    rate(t) +
    '. ' +
    finding(history) +
    '. The copper line follows daily CORRA. The dot marks the latest observation. Source — Bank of Canada.'
  )
}
const palette = (dark) =>
  dark
    ? {
        bg: '#0d1117',
        ink: '#f0f6fc',
        muted: '#9ca7b4',
        axis: '#bdc6d1',
        grid: '#303740',
        border: '#3d444d',
        accent: '#ffa069',
        faint: '#79818b',
      }
    : {
        bg: '#ffffff',
        ink: '#13171e',
        muted: '#57616c',
        axis: '#505863',
        grid: '#e0e4e9',
        border: '#d1d9e0',
        accent: '#aa4318',
        faint: '#808892',
      }
const tau = 2 * Math.PI
function surface(w, h, dark, scale = 2, vector = false) {
  const canvas = vector
      ? createCanvas(w * scale, h * scale, SvgExportFlag.ConvertTextToPaths)
      : createCanvas(w * scale, h * scale),
    ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  const colors = palette(dark)
  const { bg, ink } = colors
  function box(x, y, w, h, color) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  box(0, 0, w, h, bg)
  function line(x, y, X, Y, color, weight = 1, dash = []) {
    ctx.beginPath()
    ctx.strokeStyle = color
    ctx.lineWidth = weight
    ctx.setLineDash(dash)
    ctx.moveTo(x, y)
    ctx.lineTo(X, Y)
    ctx.stroke()
    ctx.setLineDash([])
  }
  function circle(x, y, r, fill, stroke = null, weight = 1) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, tau)
    ctx.fillStyle = fill
    ctx.fill()
    if (stroke) {
      ctx.lineWidth = weight
      ctx.strokeStyle = stroke
      ctx.stroke()
    }
  }
  const labels = []
  function type(
    str,
    x,
    y,
    size,
    face = 'regular',
    color = ink,
    align = 'left',
    space = 0,
    maxWidth = Infinity,
  ) {
    ctx.font = size + 'px OV' + face
    ctx.letterSpacing = space + 'px'
    ctx.fillStyle = color
    ctx.textAlign = align
    const width = ctx.measureText(str).width
    if (width > maxWidth) ctx.font = (size * maxWidth) / width + 'px OV' + face
    if (vector) {
      // Validate actual glyph extents after layout, including the translated second column.
      const m = ctx.measureText(str)
      const transform = ctx.getTransform()
      const X = x + transform.e / scale,
        Y = y + transform.f / scale
      const rect = {
        str,
        l: X - m.actualBoundingBoxLeft,
        r: X + m.actualBoundingBoxRight,
        t: Y - m.actualBoundingBoxAscent,
        b: Y + m.actualBoundingBoxDescent,
      }
      if (rect.l < -1 || rect.r > w + 1 || rect.t < -1 || rect.b > h + 1)
        throw Error('Outside figure: ' + str + ' ' + JSON.stringify(rect))
      const hit = labels.find(
        (a) => a.l < rect.r + 1 && rect.l < a.r + 1 && a.t < rect.b + 1 && rect.t < a.b + 1,
      )
      if (hit) throw Error('Overlapping labels: ' + hit.str + ' / ' + str)
      labels.push(rect)
    }
    ctx.fillText(str, x, y)
    return ctx.measureText(str).width
  }
  return { canvas, ctx, colors, line, box, circle, type }
}
export { benchmark, day, rate, sign, volume, altText, finding, surface, palette }
