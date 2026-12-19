import { day, surface } from './draw.mjs'
import { savedQcad } from './qcad.mjs'
import { savedCadd } from './cadd.mjs'
import { savedSupply, tokenExplorer } from './token-supply.mjs'
import { arrow, column, distributionSummary, frame, image, sourceExplanation } from './panels.mjs'

const order = ['Ethereum', 'Base', 'Tempo', 'Solana', 'Arc']
const whole = (v) => v.toLocaleString('en-CA', { maximumFractionDigits: 0 })
const exact = (v) =>
  v.toLocaleString('en-CA', { maximumFractionDigits: 6, minimumFractionDigits: 2 })
const group = (lines) => '<p align="center">&emsp;' + lines.join('<br>\n&emsp;') + '</p>'
const linkPolicy = 'https://www.bankofcanada.ca/regulatory-oversight/stablecoins/'
const chainSource = 'https://tetradg.com/legal/supported-blockchains'

export function scale(v) {
  for (const [factor, suffix] of [
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ]) {
    if (v >= (factor === 1e3 ? 999.5 : factor * 0.99995)) {
      const n = v / factor
      return [n.toFixed(n >= 100 ? 1 : 2), suffix]
    }
  }
  return [whole(v), '']
}

export function tokenModel(snapshot, issuers) {
  const networks = order.map((name) => snapshot.networks.find((row) => row.name === name))
  const coins = issuers.map(({ symbol, observations, source }) => {
    const counts = networks.map((row) => row[symbol])
    const total = counts.reduce((n, v) => n + Math.round((v ?? 0) * 1e6), 0) / 1e6
    const report = observations.at(-1)
    const coverage = 100 * (report.reserves / report.supply)
    return {
      symbol,
      source,
      counts,
      total,
      shares: counts.map((v) => (v ?? 0) / total),
      report,
      coverage,
    }
  })
  return {
    coins,
    networks,
    total: coins.reduce((n, c) => n + Math.round(c.total * 1e6), 0) / 1e6,
    date: snapshot.date,
    time: snapshot.checkedAt.slice(11, 16) + ' UTC',
  }
}

function fitNumber(value, limit) {
  if (value == null) return '—'
  if (value > 0 && value < 0.5) return '<1'
  return whole(value).length <= limit ? whole(value) : scale(value).join('')
}

// The profile sidebar reflows at tablet widths. Pivot the table on a narrow
// screen so all five networks and both totals stay visible, including zeros.
export function supplyTable(w, { coins }) {
  const narrow = w < 460
  const small = w === 270
  const full = w === 738
  const head = narrow ? 28 : 31
  const step = narrow ? 26 : 39
  const h = narrow ? head + step * 5 + 39 : head + step * 2 + 4
  const s = surface(w, h, false, 2, true)
  const { ink, axis, muted, accent, grid } = s.colors
  const txt = (label, x, y, size, align, color, lim, face = 'regular') =>
    s.type(label, x, y, size, face, color, align, -0.14, lim)
  s.line(0, 0.55, w, 0.55, grid)
  s.line(0, head, w, head, grid)
  if (narrow) {
    const xs = [w * 0.626, w - 1]
    const f = small ? 14 : 14.5
    txt('Network', 1, 19, 13.5, 'left', axis, 82)
    coins.forEach((coin, i) =>
      txt(coin.symbol, xs[i], 19, 14, 'right', i ? accent : ink, 80, 'book'),
    )
    order.forEach((name, k) => {
      const y = head + k * step + step / 2 + 4.7
      txt(name, 1, y, f, 'left', axis, w * 0.316)
      coins.forEach((coin, i) => {
        const value = coin.counts[k]
        txt(fitNumber(value, 11), xs[i], y, f, 'right', value == null ? muted : ink, w * 0.314)
      })
    })
    s.line(0, h - 39, w, h - 39, grid)
    txt('Supply', 1, h - 15, 14, 'left', ink, 80, 'book')
    coins.forEach((coin, i) =>
      txt(fitNumber(coin.total, 11), xs[i], h - 15, 15, 'right', ink, w * 0.33, 'book'),
    )
  } else {
    const l = full ? 114 : w === 565 ? 84 : 70
    const r = full ? 118 : w === 565 ? 99 : 80
    const cell = (w - l - r) / 5
    const right = (k) => l + cell * (k + 0.81)
    const label = full ? 13.5 : 13
    txt('Token', 1, 21, label, 'left', axis, l - 2)
    order.forEach((name, k) => txt(name, right(k), 21, label, 'right', axis, cell - 5))
    txt('Supply', w - 1, 21, label, 'right', axis, r - 4)
    coins.forEach((coin, i) => {
      const y = head + step * (i + 0.5) + 4.6
      txt(coin.symbol, 1, y, full ? 15.8 : 14.8, 'left', i ? accent : ink, l - 8, 'book')
      coin.counts.forEach((v, k) =>
        txt(
          fitNumber(v, w >= 565 ? 11 : 5),
          right(k),
          y,
          full ? 14.4 : 13.8,
          'right',
          v == null ? muted : ink,
          cell - 7,
        ),
      )
      txt(
        fitNumber(coin.total, w >= 565 ? 11 : 6),
        w - 1,
        y,
        full ? 15.8 : 14.8,
        'right',
        ink,
        r - 3,
        'book',
      )
    })
  }
  return image(s)
}

export function percent(v) {
  if (v < 100 && v >= 99.995) return '<100%'
  if (v > 100 && v < 100.005) return '>100%'
  return v.toFixed(2) + '%'
}

export function coverageHeading(w, { coins }) {
  const stacked = w === 270
  const long = w >= 460
  const h = stacked ? 54 : 44
  const l = surface(99, h, false, 1, true),
    r = surface(stacked ? 102 : long ? 272 : 200, h, false, 1, true)
  const { axis, grid, muted } = l.colors
  l.type('Issuer reports', 1, h / 2 + 3.9, 14, 'book', axis, 'left', -0.2)
  coins.forEach(({ symbol, report }, i) => {
    const x = stacked ? 101 : long ? (i ? 271 : 124) : i ? 199 : 90
    const y = stacked ? (i ? 42 : 21) : 26
    r.type(symbol, x - (long ? 88 : 47), y, 12.5, 'regular', muted, 'right', -0.2)
    r.type(day(report.date, long), x, y, 13.6, 'book', axis, 'right', -0.18, long ? 82 : 41)
  })
  return frame(h, column(l) + column(r, 'right'), grid)
}

export function reserveLine(w, coin, index) {
  const small = w < 460
  const full = w === 738
  const token = w >= 565
  const header = !coin
  const h = header ? 28 : small ? 61 : 44
  const s = surface(w, h, false, 2, true)
  const { ink, axis, grid, muted, accent } = s.colors
  const x = small
    ? [1, w * 0.64, w - 1]
    : token
      ? [1, w * 0.135, w * 0.334, w * 0.63, w * 0.838, w - 1]
      : [1, w * 0.24, w * 0.567, w * 0.803, w - 1]
  const label = small
    ? ['Issuer', 'Supply', 'Reserves (C$)']
    : [...(token ? ['Token'] : []), 'Issuer', 'As of', 'Supply', 'Reserves (C$)', 'Coverage']
  const put = (t, k, y, size, face, color, limit) =>
    s.type(
      t,
      x[k],
      y,
      size,
      face,
      color,
      k < (small ? 1 : token ? 3 : 2) ? 'left' : 'right',
      -0.17,
      limit,
    )
  if (header) {
    label.forEach((v, i) => put(v, i, 18, 13, 'regular', axis, small ? w * 0.33 : w * 0.18))
    s.line(0, h - 0.5, w, h - 0.5, grid)
  } else {
    const { report, coverage } = coin
    const y = small ? 23 : 26
    const size = full ? 15 : 14
    const c = token ? 1 : 0
    if (token) put(coin.symbol, 0, y, size, 'book', index ? accent : ink, w * 0.121)
    const len = put(
      index ? 'CAD Digital' : 'Stablecorp',
      c,
      y,
      size,
      'book',
      ink,
      small ? w * 0.34 - 12 : token ? w * 0.19 - 14 : w * 0.23 - 14,
    )
    arrow(s, x[c] + len + 11, y - size * 0.35, axis)
    if (small)
      s.type(day(report.date, true), 1, 44, 12.8, 'regular', muted, 'left', -0.12, w * 0.34)
    else put(day(report.date, true), c + 1, y, size - 0.7, 'regular', axis, full ? 94 : w * 0.16)
    const amount = (v) => (full && exact(v).length <= 14 ? exact(v) : fitNumber(v, 11))
    put(
      amount(report.supply),
      small ? 1 : c + 2,
      y,
      size,
      'regular',
      ink,
      small ? w * 0.305 : token ? w * 0.176 : w * 0.162,
    )
    put(
      amount(report.reserves),
      small ? 2 : c + 3,
      y,
      size,
      'regular',
      ink,
      small ? w * 0.33 : token ? w * 0.193 : w * 0.207,
    )
    if (small) s.type(coin.symbol, x[1], 44, 12.8, 'book', index ? accent : ink, 'right', -0.15)
    put(
      percent(coverage),
      small ? 2 : c + 4,
      small ? 44 : y,
      size,
      'book',
      axis,
      small ? w * 0.28 : w * 0.145,
    )
  }
  return image(s)
}

export function footer(w, model, notice, right) {
  const small = w <= 460
  const width = w / 2
  const s = surface(width, small ? 48 : 42, false, 2, true)
  const { axis, muted, grid } = s.colors
  const x = right ? width - 17 : 1,
    align = right ? 'right' : 'left'
  const size = small ? 13.5 : 14
  s.line(0, 0.55, width, 0.55, grid)
  const primary = right ? (notice ? 'Canada Gazette' : 'Bank of Canada') : 'On-chain data'
  const secondary = right
    ? notice
      ? (w === 738 ? 'Comments by ' : 'Comment by ') + day(notice.closes)
      : 'Stablecoins'
    : day(model.date, true)
  const y = small ? 18 : 25
  const span = s.type(primary, x, y, size, 'book', axis, align, -0.14, width - 18)
  arrow(s, right ? width - 6 : span + 12, y - 4.6, axis)
  const pos = small ? (right ? width - 1 : 1) : right ? width - span - 30 : span + 28
  const text = right ? secondary : secondary + (w >= 565 ? '  ·  ' + model.time : '')
  s.type(
    text,
    pos,
    small ? 37 : y,
    small ? 12.9 : 13.4,
    'regular',
    muted,
    align,
    -0.12,
    small ? width - 3 : width - span - 35,
  )
  return image(s)
}

export function currentTokens() {
  return tokenModel(savedSupply(), [savedQcad(), savedCadd()])
}

export function stablecoins({ chart, picture, link, toggle }, docket, model) {
  const { coins, total, date, time } = model
  const amounts = coins.map((c) => exact(c.total) + ' ' + c.symbol).join(' and ')
  const title =
    'CAD stablecoin supply across five networks. ' +
    exact(total) +
    ' tokens, comprising ' +
    amounts +
    '. Snapshot on ' +
    day(date, true) +
    ' at ' +
    time
  const description =
    title + '. Height shows each network’s share of each token, QCAD in grey and CADD in copper.'
  const mix = coins
    .map(({ shares, symbol }) => {
      const peak = Math.max(...shares)
      const share = peak < 1 && peak >= 0.99995 ? '>99.99' : (100 * peak).toFixed(2)
      return share + '% of ' + symbol + ' on ' + order[shares.indexOf(peak)]
    })
    .join(' and ')
  const caption = coins
    .map(
      (c) =>
        c.symbol +
        ' — ' +
        order
          .map((n, i) => n + ' ' + (c.counts[i] == null ? 'not listed' : exact(c.counts[i])))
          .join(', ') +
        '.',
    )
    .join(' ')
  const summary = chart('stablecoins', description, (w) =>
    distributionSummary(w, 'Stablecoins', ...scale(total), coins[0].shares, coins[1].shares),
  )
  const table = picture('stablecoin-supply', title + '. ' + caption, (w) => supplyTable(w, model))
  const ratios = coins
    .map((c) => c.symbol + ' ' + percent(c.coverage) + ' on ' + day(c.report.date, true))
    .join(', ')
  const cover = picture('stablecoin-coverage', 'Reported reserve coverage. ' + ratios + '.', (w) =>
    coverageHeading(w, model),
  )
  const header = picture(
    'stablecoin-columns',
    'Issuer reports, supply, reserves in Canadian dollars and coverage.',
    (w) => reserveLine(w),
  )
  const lines = coins.map((coin, i) => {
    const r = coin.report
    const label =
      (i ? 'CAD Digital' : 'Stablecorp') +
      ' · ' +
      day(r.date, true) +
      '. ' +
      exact(r.supply) +
      ' ' +
      coin.symbol +
      ' outstanding, C$' +
      exact(r.reserves) +
      ' reported reserves. Coverage ' +
      percent(coin.coverage) +
      '. Source updates in place.'
    return link(
      i ? r.url : coin.source,
      picture('stablecoin-' + coin.symbol.toLowerCase(), label, (w) => reserveLine(w, coin, i)),
      label,
    )
  })
  const paragraphs = [
    'Coverage uses each issuer’s reported supply and reserves. On-chain balances can change between reports.',
  ]
  const note = picture('stablecoin-method', paragraphs.join(' '), (w) =>
    sourceExplanation(w, paragraphs),
  )
  const coverage =
    '<details><summary align="center" aria-label="Issuer reports and reserve coverage">' +
    cover +
    '</summary>\n\n' +
    group([header, ...lines, note]) +
    '\n\n</details>'
  const notice = docket.events.find((e) => e.title === 'Stablecoin Regulations')
  const links = [
    [
      'https://github.com/salmad3/salmad3/blob/main/data/stablecoins.md',
      'Token contracts, network balances and finalized blocks. ' + title + '.',
    ],
    [
      notice?.url ?? linkPolicy,
      notice
        ? 'Stablecoin Regulations. Comments close ' +
          day(notice.closes, true) +
          ' at ' +
          notice.time +
          '.'
        : 'Bank of Canada stablecoin supervision.',
    ],
  ].map(([url, alt], i) =>
    link(
      url,
      picture('stablecoin-footer-' + i, alt, (w) => footer(w, model, notice, !!i), '46%'),
      alt,
    ),
  )
  return toggle(
    'View supply by network and issuer reserve reports.',
    title,
    summary,
    [group([table]), coverage, group([links.join('')])].join('\n\n'),
    title + '. The largest shares are ' + mix + '.',
  )
}

export function supplyNote({ networks, coins, total, date, time }) {
  const [qcad, cadd] = coins
  const line = (fields) => '| ' + fields.join(' | ') + ' |'
  const rows = networks.map(({ name, block, timestamp }, i) => {
    const stamp = new Date(timestamp * 1000).toISOString()
    const at =
      (stamp.slice(0, 10) === date ? '' : day(stamp.slice(0, 10)) + ' ') + stamp.slice(11, 19)
    const amounts = coins.map(({ counts, symbol }) =>
      counts[i] == null ? '—' : '[' + exact(counts[i]) + '](' + tokenExplorer(name, symbol) + ')',
    )
    return line([name, ...amounts, block + (name === 'Solana' ? ' (slot)' : ''), at])
  })
  return [
    '# CAD stablecoins',
    '',
    '**' +
      exact(total) +
      ' tokens** across the listed QCAD and CADD contracts. Snapshot taken ' +
      day(date, true) +
      ' at ' +
      time +
      '.',
    '',
    '| Network | QCAD | CADD | Block or slot | UTC |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...rows,
    line(['**Total**', ...coins.map((c) => '**' + exact(c.total) + '**'), '', '']),
    '',
    'Amounts link to token explorers. A dash means the issuer lists no contract on that network. Zero means the contract reported zero supply. Each network finalizes independently. The [snapshot](token-supply.json) preserves raw units for each block or slot.',
    '',
    'The profile rounds amounts for display. Read the chart from left to right in network order. The grey ridge shows each network’s share of QCAD. The copper line shows the same for CADD, with a dot at its largest share.',
    '',
    'Contract lists from [Stablecorp](' + qcad.source + ') and [Tetra](' + chainSource + ').',
    '',
    '## Issuer reports',
    '',
    '| Token | Source | Date | Reported supply | Reserves (C$) | Coverage |',
    '| --- | --- | --- | ---: | ---: | ---: |',
    ...coins.map(({ symbol, report, coverage }, i) =>
      line([
        '[' + symbol + '](' + symbol.toLowerCase() + '.json)',
        '[' + (i ? 'CAD Digital' : 'Stablecorp') + '](' + report.url + ')',
        day(report.date, true),
        exact(report.supply),
        exact(report.reserves),
        percent(coverage),
      ]),
    ),
    '',
    'Coverage divides the reserves in each report by the supply in that report. Stablecorp timestamps its network updates only. [CAD Digital](' +
      cadd.source +
      ') replaces its daily report in place. Follow the token symbols for saved issuer figures. Percentages use the balances before rounding.',
    '',
  ].join('\n')
}
