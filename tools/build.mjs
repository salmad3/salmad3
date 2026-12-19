import { currentTokens, stablecoins, supplyNote } from './stablecoins.mjs'
import { europeanUnion } from './eu-profile.mjs'
import { savedWriting } from './writing.mjs'
import { writingIndex } from './writing-art.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { base, saved, read } from './data.mjs'
import { savedDocket, source } from './docket.mjs'
import { calendarName } from './singles.mjs'
import { corra, comparison, announcement, sources } from './editions.mjs'
import {
  fedComparison,
  fedSources,
  fedAnnouncement,
  effr,
  fedNotice,
  fedTerms,
  savedFed,
} from './fed.mjs'
import { savedUsDocket, calendarName as usCalendarName } from './us-docket.mjs'
import { financeLabel, shortTitle } from './docket-art.mjs'
import { benchmark, palette, altText, day, rate, volume, sign } from './draw.mjs'
import {
  sizes,
  fedStudy,
  sourceNote,
  sourceWidths,
  referenceLink,
  sourceExplanation,
  laterDates,
  firstGroup,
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
].map(([max, i]) => [max, sizes[i]])

// The fixed 14px labels need more of the row on the narrowest phones.
const chartQueries = [[374, 220], ...queries]
function chart(name, alt, draw) {
  return picture(name, alt, draw, '92%', true, chartQueries)
}

// Older WebKit can paint an embedded SVG with the light palette even on a
// dark page. Keep the new panel legible in those engines. The normal dark
// rule follows this fallback so a working theme signal always wins.
function webkitFallback() {
  const { ink, muted, axis, accent, grid } = palette(false)
  const colors = {
    [ink]: '#767b83',
    [muted]: '#747d86',
    [axis]: '#737c86',
    [accent]: '#bf5f29',
    [grid]: '#717b873f',
  }
  const rules = Object.entries(colors).map(([before, after]) =>
    ['stroke', 'fill']
      .map((key) => '[' + key + '="' + before + '" i]{' + key + ':' + after + '}')
      .join(''),
  )
  return (
    '<style>@supports (-webkit-nbsp-mode:space) and (not (color:contrast-color(black))){' +
    rules.join('') +
    '}</style>'
  )
}

// Let GitHub's color-scheme select the palette inside the embedded SVG. Its
// themed-picture component can replace compound media conditions entirely.
// Width and motion are selected by the page, which knows both accurately.
function adaptive(svg, fallback = '') {
  const light = palette(false),
    dark = palette(true)
  const colors = Object.fromEntries(Object.keys(light).map((k) => [light[k], dark[k]]))
  colors.white = dark.bg
  const rules = new Set()
  const output = svg
    .replace(/^[ \t]+$/gm, '')
    .replace(/(fill|stroke|stop-color)="(white|#[\da-f]{6})"/gi, (m, prop, value) => {
      const color = colors[value.toLowerCase()]
      if (!color) throw Error('No dark theme equivalent of ' + value)
      rules.add('[' + m + ']{' + prop + ':' + color + '}')
      return m
    })
  return output.replace(
    /<\/svg>(?=\s*$)/,
    fallback +
      '<style>@media (prefers-color-scheme: dark){' +
      [...rules].join('') +
      '}</style></svg>',
  )
}
const stored = new Set()
// In Chromium, align=middle uses the text baseline. absmiddle aligns the image
// with the line's visual center, keeping the native GitHub marker level.
function picture(name, alt, draw, width = '92%', motion = false, layouts = queries) {
  const tags = []
  for (const still of motion ? [true, false] : [false])
    for (const [max, size] of layouts) {
      const query = [
        max ? '(max-width: ' + max + 'px)' : '',
        still ? '(prefers-reduced-motion: reduce)' : '',
      ]
        .filter(Boolean)
        .join(' and ')
      const path = 'assets/' + name + '-' + size + (still ? '-still' : '') + '.svg'
      if (!stored.has(path)) {
        const svg = adaptive(draw(size), name.startsWith('stablecoin') ? webkitFallback() : '')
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
          : '<img align="absmiddle" width="' +
              width +
              '" src="' +
              path +
              '" alt="' +
              escape(alt) +
              '">',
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
    (release ? 'Read the Bank of Canada decision. ' : 'Open Bank of Canada observations. ') +
      readings,
  )
})
const rates = toggle(
  summary + '.',
  benchmark + ' ' + rate(history.at(-1)[2]) + ' on ' + day(history.at(-1)[0], true),
  chart('overnight', ratesAlt, (w) => rateSummary(history, w, false)),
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
  (events.length
    ? 'Peaks show where closing dates cluster. The dot marks the first deadline. '
    : '') +
  (events.length
    ? 'First deadline ' + day(events[0].closes, true) + ' for ' + shortTitle(events[0].title) + '. '
    : '') +
  (concentrated ? concentrated.label + '.' : '')
const proposals = events.map((e, i) => {
  const description = e.title + '. Comments close ' + day(e.closes, true) + ' at ' + e.time + '.'
  // Stable Gazette identifiers keep cached art tied to the correct notice when rows move.
  const noticeId = calendarName(e).slice(0, -4)
  const panel = picture(
    'notice-' + noticeId,
    description,
    (w) => proposal(docket, i, w, false),
    '75%',
  )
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
  chart('deadlines', deadlinesAlt, (w) => policySummary(docket, w, false)),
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
// U.S. rates use an interval rather than Canada's single policy target.
function federalFunds(history) {
  const study = fedComparison(history)
  const { events, count, summary, label } = study
  const [date, , value, , , , , , lower, upper] = history.at(-1)
  const current =
    'Effective federal funds rate (EFFR) ' +
    rate(value) +
    ' on ' +
    day(date, true) +
    '. Target range ' +
    rate(lower) +
    ' to ' +
    rate(upper)
  const caption =
    current + '. The copper line tracks the last 60 trading sessions. Source — New York Fed.'
  const header = picture(
    'us-periods',
    label +
      ' date, average effective federal funds rate, target range, sessions in range and average daily volume in US dollars.',
    (w) => fedStudy(study, w, -1),
  )
  const comparisons = events.map((e, i) => {
    const index = history.findIndex((r) => r[0] === e.d)
    const rows = history.slice(index, index + count)
    const avg = rows.reduce((sum, r) => sum + r[2], 0) / count
    const detail = rows.map((r) => day(r[0]) + ' ' + rate(r[2])).join(', ') + '.'
    const sentence =
      label +
      ' ' +
      day(e.d, true) +
      '. Average EFFR ' +
      rate(+avg.toFixed(1)) +
      '. Target range ' +
      rate(e.lower) +
      ' to ' +
      rate(e.upper) +
      '. ' +
      e.matching +
      ' of ' +
      count +
      ' sessions in range. Average daily volume US$' +
      (e.meanVol / 1e9).toFixed(2) +
      ' billion. '
    const announcement = label === 'Effective' && fedAnnouncement(e.d)
    return link(
      announcement || fedSources(rows),
      picture('us-period-' + e.d, sentence + detail, (w) => fedStudy(study, w, i)),
      (announcement ? 'Read the FOMC statement. ' : 'Download the New York Fed observations. ') +
        detail,
    )
  })
  const dateLabel = day(date, true)
  const referenceLinks = [
    [effr, 'New York Fed'],
    [fedSources(history), 'Daily data'],
    [fedTerms, 'Terms of use'],
  ]
    .map(([url, text], i) =>
      link(
        url,
        picture('us-source-' + i, text, (w) => referenceLink(w, i, text), sourceWidths[i] + '%'),
        text,
      ),
    )
    .join('')
  const method =
    'The dot marks the average effective rate over ' +
    (count === 1 ? 'one session' : count + ' sessions') +
    ' starting on each date. If the rate varied, the line shows the lowest and highest readings.'
  const explanation = picture('us-method', method + ' ' + fedNotice, (w) =>
    sourceExplanation(w, [method, fedNotice]),
  )
  const sources =
    '<details><summary align="center" title="Open the New York Fed data, calculation and terms." aria-label="New York Fed. Data as of ' +
    dateLabel +
    '. Open data and terms.">' +
    picture('us-attribution', 'New York Fed, ' + dateLabel + '. Data and terms.', (w) =>
      sourceNote(w, dateLabel),
    ) +
    '</summary>\n\n' +
    '<p align="center">&emsp;' +
    referenceLinks +
    '<br>\n&emsp;' +
    explanation +
    '</p>' +
    '\n\n</details>'
  return toggle(
    summary + '.',
    current,
    chart('us-effr', caption, (w) => rateSummary(history, w, false, 'Fed funds rate')),
    '<p align="center">&emsp;' + [header, ...comparisons].join('<br>\n&emsp;') + '</p>\n\n' + sources,
    'Effective federal funds rate (EFFR). ' + summary + '.',
  )
}

function financialConsultations(docket) {
  const { events, asOf } = docket
  const date = day(asOf, true)
  const scope = 'Proposed rules open for comment at the Fed, FDIC, OCC, SEC, CFTC, CFPB and NCUA.'
  const label =
    events.length + ' open financial rule proposal' + (events.length === 1 ? '' : 's') + ' on ' + date
  const caption =
    label +
    '. ' +
    scope +
    ' Source — Federal Register.' +
    (events.length
      ? ' The dot marks the first deadline on ' +
        day(events[0].closes, true) +
        '. Peaks show where comment dates cluster.'
      : '')
  const rows = events.map((e, i) => {
    const file = usCalendarName(e),
      id = file.slice(0, -4)
    const description =
      e.agency +
      ' — ' +
      e.title +
      '. Comments due ' +
      day(e.closes, true) +
      '. Check the notice for cutoff times.'
    const display = picture(
      'us-notice-' + id,
      description,
      (w) => proposal(docket, i, w, false),
      '75%',
    )
    const title =
      'Save the ' +
      e.agency +
      ' comment date for ' +
      financeLabel(e) +
      ' on ' +
      day(e.closes, true) +
      ' as an all-day calendar file.'
    const icon = picture('us-closing-' + id, title, (w) => calendarIcon(docket, i, w, false), '17%')
    return link(e.url, display, description) + link(raw + 'us-deadlines/' + file, icon, title)
  })
  const n = firstGroup(events)
  const group = (list) =>
    list.length ? '<p align="center">&emsp;' + list.join('<br>\n&emsp;') + '</p>' : ''
  const rest = events.slice(n)
  const captionMore =
    rest.length + (rest.length === 1 ? ' more proposal' : ' more proposals') + ' for public comment.'
  const more = rest.length
    ? '<details><summary align="center" aria-label="' +
      captionMore +
      '">' +
      picture('us-later', captionMore, (w) => laterDates(w, rest)) +
      '</summary>\n\n' +
      group(rows.slice(n)) +
      '\n\n</details>'
    : ''
  const footerLinks = footer(
    'us-policy',
    [docket.source, 'Federal Register', 'Federal Register, ' + date + '. ' + scope],
    [
      raw + 'us-docket.ics',
      'Calendar',
      'All financial comment dates as a calendar. Consult notices for cutoff times.',
    ],
    date,
  )
  return toggle(
    'Open notices and save comment dates.',
    label,
    chart('us-deadlines', caption, (w) => policySummary(docket, w, false, 'Financial rules')),
    [group(rows.slice(0, n)), more, footerLinks].filter(Boolean).join('\n\n'),
    scope,
  )
}
const usRates = federalFunds(savedFed())
const usPolicy = financialConsultations(savedUsDocket())

const tokens = currentTokens()
writeFileSync(destination + 'data/stablecoins.md', supplyNote(tokens))
const eu = europeanUnion({ raw, chart, picture, link, toggle })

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
  writingIndex(savedWriting(), picture, link) +
  '\n\n#### Canada\n\n' +
  rates +
  '\n\n' +
  policy +
  '\n\n' +
  stablecoins({ chart, picture, link, toggle }, docket, tokens) +
  '\n\n#### United States\n\n' +
  usRates +
  '\n\n' +
  usPolicy +
  '\n\n#### European Union\n\n' +
  eu.rates +
  '\n\n' +
  eu.policy +
  '\n\n' +
  doc.slice(doc.indexOf(end))
writeFileSync(destination + 'README.md', markdown)
console.log(
  markdown.length,
  'characters,',
  stored.size,
  'SVGs,',
  events.length + savedUsDocket().events.length + eu.count,
  'notices',
)
