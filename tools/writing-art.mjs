import { writingLimit } from './writing.mjs'
import { diagram } from './trading-diagrams.mjs'
import { surface } from './draw.mjs'
import { fit } from './docket-art.mjs'
import { arrow, column, frame, menuHeading } from './panels.mjs'

const heading = 'Notes on trading systems'
const earlier = 'Earlier notes'
const visible = 2
const slug = ({ url }) => url.split('/').at(-1)

// Minimum available image width in each GitHub layout, including the sidebar.
// A narrow viewBox anchored to the left keeps each title at a fixed 14px.
const widths = new Map([
  [270, 218],
  [366, 321],
  [460, 410],
  [565, 508],
  [738, 649],
])

// Use the longest label that fits. The link and alt text retain the full title.
const labels = new Map([
  [
    'alpaca-order-path-connection-reuse',
    [
      'Checking connection reuse in the order path',
      'Reusing connections for order entry',
      'Reusing connections',
    ],
  ],
  [
    'connect-alpaca-trading-mcp-server-to-ai-clients',
    [
      'Connecting AI clients to a trading API via MCP',
      'Connecting clients via MCP',
      'Trading APIs via MCP',
    ],
  ],
  ['spx-vs-spy-options', ['SPX vs. SPY options: contracts and costs', 'SPX vs. SPY options']],
  [
    'ai-agent-audit-trail-alpaca-paper-order',
    ['An audit trail for AI-assisted orders', 'AI order audit trails'],
  ],
  [
    'how-to-choose-alpaca-mcp-or-cli',
    ['Choosing between a CLI and an MCP server', 'CLI or MCP server?'],
  ],
  [
    'inference-optimization-in-ai-trading',
    ['Reducing token use in AI trading', 'Reducing token use'],
  ],
])

// New articles can use a second line without moving the next row or shrinking
// the letterforms. Leave room for the link arrow at the end of the last line.
function titleLines(s, article, space) {
  const shorten = (title) => fit(s, title, space, 14, 'book')
  for (const text of labels.get(slug(article)) ?? []) if (shorten(text) === text) return [text]
  const fitted = shorten(article.title)
  if (fitted === article.title) return [article.title]
  const first = fitted.slice(0, -1)
  const split = first.lastIndexOf(' ')
  const end = split > 0 ? split : first.length
  return [article.title.slice(0, end), shorten(article.title.slice(end).trimStart())]
}

function articleRow(w, article, index) {
  const h = 44
  const width = widths.get(w)
  const s = surface(width, h, false, 1, true)
  const x = w < 460 ? 57 : 82
  const lines = titleLines(s, article, width - x - 18)
  let y = h / 2 - (lines.length - 1) * 9
  for (const [i, text] of lines.entries()) {
    const length = s.type(text, x, y + 4.8, 14, 'book', s.colors.ink, 'left', -0.18)
    if (i === lines.length - 1) arrow(s, x + length + 11, y, s.colors.muted)
    y += 18
  }
  return frame(h, diagram(column(s), s.colors, article, w, h, index))
}

export function writingIndex({ articles }, picture, link) {
  const rows = articles.slice(0, writingLimit).map((article, index) =>
    link(
      article.url,
      picture(
        'writing-post-' + slug(article),
        article.title,
        (w) => articleRow(w, article, index),
        '92%',
        true,
      ),
      article.title,
    ),
  )
  const group = (items) => '<div align="center">&emsp;' + items.join('<br>\n&emsp;') + '</div>'
  const first = '#### ' + heading + '\n\n' + group(rows.slice(0, visible))
  if (rows.length <= visible) return first

  return (
    first +
    '\n\n<details><summary align="center" aria-label="' +
    earlier +
    '">' +
    picture('writing-index', earlier, () => menuHeading(earlier)) +
    '</summary>\n\n' +
    group(rows.slice(visible)) +
    '\n\n</details>'
  )
}
