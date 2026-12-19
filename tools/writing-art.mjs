import { writingLimit } from './writing.mjs'
import { diagram } from './trading-diagrams.mjs'
import { surface } from './draw.mjs'
import { fit } from './docket-art.mjs'
import { arrow, image } from './panels.mjs'

const heading = 'Notes on trading systems'

// Short index labels for desktop and mobile. Every link retains the original headline.
const labels = new Map([
  [
    'alpaca-order-path-connection-reuse',
    ['Checking connection reuse in the order path', 'Reusing a connection'],
  ],
  [
    'connect-alpaca-trading-mcp-server-to-ai-clients',
    ['Connecting AI clients to a trading API via MCP', 'Connecting clients via MCP'],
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
    ['Reducing token use in AI trading', 'Reducing token use'],
  ],
])
const slug = ({ url }) => url.split('/').at(-1)

function articleRow(w, article, index) {
  const small = w < 460
  const h = small ? 44 : 45
  const s = surface(w, h, false, 2, true)
  const {
    type,
    colors: { ink, muted },
  } = s
  const size = small ? 14 : w === 738 ? 16 : 15
  const x = small ? 57 : 85
  const space = w - x - (small ? 19 : 28)
  const cy = h / 2
  const text = labels.get(slug(article))?.[small ? 1 : 0] ?? article.title
  const title = fit(s, text, space * 1.06, size, 'book')
  type(title, x, cy + 0.35 * size, size, 'book', ink, 'left', -0.18, space)
  arrow(s, w - 6, cy, muted)
  return diagram(image(s), s.colors, article, w, h, index)
}

function indexLine(w) {
  const small = w < 460
  const h = small ? 41 : 42
  const s = surface(w, h, false, 2, true)
  const size = small ? 15 : 17.5
  s.type(heading, 1, h / 2 - 1 + size * 0.35, size, 'book', s.colors.ink, 'left', -0.2, w - 3)
  return image(s)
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
  const cover = picture('writing-index', heading, indexLine)
  return (
    '<details><summary align="center" aria-label="' +
    heading +
    '">' +
    cover +
    '</summary>\n\n' +
    '<div align="center">&emsp;' +
    rows.join('<br>\n&emsp;') +
    '</div>' +
    '\n\n</details>'
  )
}
