import { surface } from './draw.mjs'
import { fit } from './docket-art.mjs'
import { arrow, image } from './panels.mjs'

const heading = 'Notes on trading systems'
const attribution = 'Published on Alpaca Learn'

// Short index labels for desktop and mobile. Every link retains the original headline.
const labels = new Map([
  [
    'alpaca-order-path-connection-reuse',
    ['Checking connection reuse in the order path', 'Connection reuse in the order path'],
  ],
  [
    'connect-alpaca-trading-mcp-server-to-ai-clients',
    ['Connecting AI clients to a trading API via MCP', 'Connecting AI clients via MCP'],
  ],
  ['spx-vs-spy-options', ['SPX vs. SPY options: contracts and costs', 'SPX vs. SPY options']],
  [
    'ai-agent-audit-trail-alpaca-paper-order',
    ['An audit trail for AI-assisted orders', 'Auditing AI-assisted orders'],
  ],
  [
    'how-to-choose-alpaca-mcp-or-cli',
    ['Choosing between a CLI and an MCP server', 'CLI, MCP server, or both?'],
  ],
  [
    'inference-optimization-in-ai-trading',
    ['Reducing token use in AI trading', 'Reducing token use in AI trading'],
  ],
])
const slug = ({ url }) => url.split('/').at(-1)

function articleRow(w, article) {
  const small = w < 460
  const h = small ? 42 : 36
  const s = surface(w, h, false, 2, true)
  const {
    type,
    colors: { ink, muted },
  } = s
  const size = small ? 14 : w === 738 ? 16 : 15
  const space = w - (small ? 21 : 28)
  const cy = h / 2
  const text = labels.get(slug(article))?.[small ? 1 : 0] ?? article.title
  const title = fit(s, text, space * 1.06, size, 'book')
  type(title, 1, cy + 0.35 * size, size, 'book', ink, 'left', -0.18, space)
  arrow(s, w - 6, cy, muted)
  return image(s)
}

function indexLine(w, archive = false) {
  const small = w < 460
  const label = archive ? attribution : heading
  const h = small ? 41 : archive ? 36 : 42
  const s = surface(w, h, false, 2, true)
  const {
    type,
    colors: { ink, axis, grid },
  } = s
  const size = archive ? (small ? 13 : 14.5) : small ? 15 : 17.5
  const cy = h / 2 - 1
  if (archive) s.line(0, 0.5, w, 0.5, grid, 0.85)
  type(
    label,
    1,
    cy + size * 0.35,
    size,
    'book',
    archive ? axis : ink,
    'left',
    -0.2,
    w - (archive ? 24 : 3),
  )
  if (archive) arrow(s, w - 6, cy, axis)
  return image(s)
}

export function writingIndex({ source, articles }, picture, link) {
  const rows = articles.slice(0, 6).map((article) =>
    link(
      article.url,
      picture('writing-post-' + slug(article), article.title, (w) => articleRow(w, article)),
      article.title,
    ),
  )
  const group = (list) => '<div align="center">&emsp;' + list.join('<br>\n&emsp;') + '</div>'
  const byline = link(
    source,
    picture('writing-archive', attribution, (w) => indexLine(w, true)),
    'Danny Salman on Alpaca Learn',
  )
  const cover = picture('writing-index', heading, (w) => indexLine(w))
  return (
    '<details><summary align="center" aria-label="' +
    heading +
    '">' +
    cover +
    '</summary>\n\n' +
    group([...rows, byline]) +
    '\n\n</details>'
  )
}
