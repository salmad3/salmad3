import { mkdirSync, writeFileSync } from 'node:fs'
import { base, saved, read } from './data.mjs'
import { savedDocket, source } from './docket.mjs'
import { calendarName } from './singles.mjs'
import { corra, comparison, announcement, sources } from './editions.mjs'
import { shortTitle } from './docket-art.mjs'
import { benchmark, palette, altText, day, rate, volume, sign } from './draw.mjs'
import {
  sizes,
  rateSummary,
  policySummary,
  study,
  proposal,
  calendarIcon,
  cluster,
  action,
} from './panels.mjs'
const destination = base
const raw = 'https://raw.githubusercontent.com/salmad3/salmad3/main/data/'
const escape = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const link = (href, content, title) =>
  '<a href="' + escape(href) + '" title="' + escape(title) + '">' + content + '</a>'
mkdirSync(destination + 'assets/', { recursive: true })
const history = saved(),
  docket = savedDocket()
const { asOf, events } = docket
const { events: periods, count, summary } = comparison(history.slice(-60))
const queries = [
  [431, 0],
  [528, 1],
  [635, 2],
  [767, 3],
  [816, 1],
  [923, 2],
  [1140, 3],
  [0, 4],
]

// Let GitHub's color-scheme select the palette inside the embedded SVG. Its
// themed-picture component can replace compound media conditions entirely.
// Width and motion are selected by the page, which knows both accurately.
function adaptive(svg) {
  const light = palette(false),
    dark = palette(true)
  const colors = Object.fromEntries(Object.keys(light).map((k) => [light[k], dark[k]]))
  colors.white = dark.bg
  const rules = new Set()
  const output = svg.replace(/^[ \t]+$/gm, '').replace(/(fill|stroke|stop-color)="(white|#[\da-f]{6})"/gi, (m, prop, value) => {
    const color = colors[value.toLowerCase()]
    if (!color) throw Error('No dark theme equivalent of ' + value)
    rules.add('[' + m + ']{' + prop + ':' + color + '}')
    return m
  })
  return output.replace(
    '</svg>',
    '<style>@media (prefers-color-scheme: dark){' + [...rules].join('') + '}</style></svg>',
  )
}
const stored = new Set()
function picture(name, alt, draw, width = '92%', motion = false) {
  const tags = []
  for (const still of motion ? [true, false] : [false])
    for (const [max, i] of queries) {
      const query = [
        max ? '(max-width: ' + max + 'px)' : '',
        still ? '(prefers-reduced-motion: reduce)' : '',
      ]
        .filter(Boolean)
        .join(' and ')
      const path = 'assets/' + name + '-' + sizes[i] + (still ? '-still' : '') + '.svg'
      if (!stored.has(path)) {
        const svg = adaptive(draw(sizes[i]))
        writeFileSync(
          destination + path,
          still
            ? svg
                .replace(/ style="animation-[^"]+"/g, '')
                .replace(/<style>\s*@media \(prefers-reduced-motion:[^]*?<\/style>/, '')
            : svg,
        )
        stored.add(path)
      }
      tags.push(
        query
          ? '<source media="' + query + '" srcset="' + path + '">'
          : '<img align="middle" width="' + width + '" src="' + path + '" alt="' + escape(alt) + '">',
      )
    }
  return '<picture>' + tags.join('') + '</picture>'
}
function toggle(action, label, graphic, body, title = action) {
  const summary =
    '<summary align="center" title="' +
    escape(title) +
    '" aria-label="' +
    escape(label + '. ' + action) +
    '">' +
    graphic +
    '</summary>'
  return '<details name="brief">' + summary + '\n\n' + body + '\n\n</details>'
}

function footer(prefix, first, second, description = '') {
  const actions = [first, second].map(([url, label, title], i) => {
    const img = picture(
      prefix + '-' + i,
      title,
      (w) => action(w, !!i, label, description),
      i ? '30%' : '62%',
    )
    return link(url, img, title)
  })
  return '<p align="center">&emsp;' + actions.join('') + '</p>'
}
const ratesAlt = altText(history.slice(-60), history)
const header = picture(
  'periods',
  'Effective date, target, CORRA minus target in basis points, sessions at target and average daily repo volume in Canadian dollars.',
  (w) => study(history, w, false, -1),
)
const observations = periods.map((e, index) => {
  const first = history.findIndex((r) => r[0] === e.d)
  const rows = history.slice(first, first + count)
  // Only link an announcement if its date was positively identified. Otherwise
  // let the visitor inspect the exact observations for this period at the Bank.
  const release = announcement(e.d)
  const href = release || sources(rows)
  const sentence =
    'Effective ' +
    day(e.d, true) +
    ', target ' +
    rate(e.t) +
    (e.move ? ' (' + sign(e.move) + ' bp)' : '') +
    '. CORRA matched in ' +
    e.matching +
    ' of ' +
    count +
    ' sessions. Average daily repo volume ' +
    volume(e.meanVol) +
    '.'
  const readings = e.spreads.map((v, j) => day(rows[j][0]) + ' ' + sign(v) + ' bp').join(', ') + '.'
  return link(
    href,
    picture('period-' + e.d, sentence + ' ' + readings, (w) => study(history, w, false, index)),
    (release ? 'Read the Bank of Canada decision. ' : 'Open Bank of Canada observations. ') + readings,
  )
})
const rates = toggle(
  summary + '.',
  benchmark + ' ' + rate(history.at(-1)[2]) + ' on ' + day(history.at(-1)[0], true),
  picture('overnight', ratesAlt, (w) => rateSummary(history, w, false), '92%', true),
  [
    '<p align="center">&emsp;' + [header, ...observations].join('<br>\n&emsp;') + '</p>',
    footer(
      'rates',
      [
        corra,
        'Bank of Canada',
        'CORRA on ' + day(history.at(-1)[0], true) + ' and calculation methodology',
      ],
      [raw + 'overnight-60.csv', 'Daily data', '60 sessions of observations in CSV format'],
      day(history.at(-1)[0], true),
    ),
  ].join('\n\n'),
  benchmark + '. ' + summary + '.',
)

const concentrated = cluster(docket)
const deadlinesAlt =
  'Canada Gazette, ' +
  day(asOf, true) +
  '. ' +
  events.length +
  (events.length === 1 ? ' open consultation. ' : ' open consultations. ') +
  (events.length ? 'Peaks show where closing dates cluster. The dot marks the first deadline. ' : '') +
  (events.length
    ? 'First deadline ' + day(events[0].closes, true) + ' for ' + shortTitle(events[0].title) + '. '
    : '') +
  (concentrated ? concentrated.label + '.' : '')
const proposals = events.map((e, i) => {
  const description = e.title + '. Comments close ' + day(e.closes, true) + ' at ' + e.time + '.'
  // Stable Gazette identifiers keep cached art tied to the correct notice when rows move.
  const noticeId = calendarName(e).slice(0, -4)
  const panel = picture('notice-' + noticeId, description, (w) => proposal(docket, i, w, false), '75%')
  const icon = picture(
    'closing-' + noticeId,
    'Calendar file for ' +
      shortTitle(e.title) +
      ' on ' +
      day(e.closes, true) +
      ' at ' +
      e.time +
      '. Save link as .ics.',
    (w) => calendarIcon(docket, i, w, false),
    '17%',
  )
  return (
    link(e.url, panel, description) +
    link(
      raw + 'deadlines/' + calendarName(e),
      icon,
      'Right-click or long-press to save the ' + shortTitle(e.title) + ' calendar file (.ics).',
    )
  )
})
const cutoff =
  events.length && events.every((e) => e.time === events[0].time)
    ? 'All deadlines at ' + events[0].time
    : ''
const policy = toggle(
  'View closing dates and calendar files.',
  events.length + ' open consultation' + (events.length === 1 ? '' : 's') + ' on ' + day(asOf, true),
  picture('deadlines', deadlinesAlt, (w) => policySummary(docket, w, false), '92%', true),
  [
    proposals.length ? '<p align="center">&emsp;' + proposals.join('<br>\n&emsp;') + '</p>' : '',
    footer(
      'policy',
      [source, 'Canada Gazette', 'Open consultations from ' + day(asOf, true) + '. ' + cutoff],
      [
        raw + 'docket.ics',
        'Calendar',
        'Copy this link to subscribe to all consultation deadlines in your calendar.',
      ],
      day(asOf, true),
    ),
  ]
    .filter(Boolean)
    .join('\n\n'),
)
// Only replace the data section. Personal text can be edited freely outside these markers.
const doc = read('README.md')
const start = '<!-- profile:start -->',
  end = '<!-- profile:end -->'
if (
  doc.split(start).length !== 2 ||
  doc.split(end).length !== 2 ||
  doc.indexOf(start) > doc.indexOf(end)
)
  throw Error('Missing, reversed or repeated profile markers')
const markdown =
  doc.slice(0, doc.indexOf(start) + start.length) +
  '\n\n' +
  rates +
  '\n\n' +
  policy +
  '\n\n' +
  doc.slice(doc.indexOf(end))
writeFileSync(destination + 'README.md', markdown)
console.log(markdown.length, 'characters,', stored.size, 'SVGs,', events.length, 'notices')
