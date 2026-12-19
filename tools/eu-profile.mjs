import { day, rate, sign } from './draw.mjs'
import { savedEuRates, estr, dfr, euSources } from './eu-rates.mjs'
import { savedEuDocket, euroLabel, calendarName } from './eu-docket.mjs'
import {
  rateSummary,
  study,
  policySummary,
  proposal,
  calendarIcon,
  firstGroup,
  laterDates,
  sourceNote,
  referenceLink,
  sourceWidths,
  sourceExplanation,
} from './panels.mjs'

// Match the latest six sessions to the preceding six. If policy changed inside
// either window, shorten the sample so each row always has just one DFR.
export function euroComparison(history) {
  const end = history.length
  if (end < 2) throw Error('Two €STR observations required')
  let count = Math.min(6, Math.floor(end / 2))
  const fixed = (stop) =>
    history.slice(stop - count, stop).every((r) => r[1] === history[stop - 1][1])
  while (count > 1 && (!fixed(end) || !fixed(end - count))) count--
  const split = end - count
  const events = [split, end].map((stop) => {
    const rows = history.slice(stop - count, stop)
    const [d, t] = rows[0]
    const spreads = rows.map((r) => +(r[2] - t).toFixed(1))
    // Work in tenths of a basis point before rounding the displayed mean.
    const tenths = rows.reduce((a, r) => a + Math.round(10 * r[2]), 0)
    const meanRate = (Math.sign(tenths) * Math.round(Math.abs(tenths) / count)) / 10
    const meanVol = rows.reduce((a, r) => a + r[7], 0) / count
    return { d, t, spreads, meanRate, meanVol, rows }
  })
  return { label: 'Starting', events, count }
}

const group = (rows) =>
  rows.length ? '<p align="center">&emsp;' + rows.join('<br>\n&emsp;') + '</p>' : ''

// Use GitHub-native links and a date-bearing disclosure, as in the US section.
function references({ picture, link }, prefix, source, date, action, links, explanation) {
  const title = source + ', ' + day(date, true) + '. ' + action + '.'
  const cover = picture(prefix + '-attribution', title, (w) =>
    sourceNote(w, day(date, true), source, action),
  )
  const buttons = links
    .map(([url, label, alt], i) =>
      link(
        url,
        picture(
          prefix + '-source-' + i,
          alt,
          (w) => referenceLink(w, i, label),
          sourceWidths[i] + '%',
        ),
        alt,
      ),
    )
    .join('')
  const body = picture(prefix + '-method', explanation.join(' '), (w) =>
    sourceExplanation(w, explanation),
  )
  return (
    '<details><summary align="center" aria-label="' +
    title +
    '">' +
    cover +
    '</summary>\n\n' +
    group([buttons, body]) +
    '\n\n</details>'
  )
}

function euroRates(history, helpers) {
  const { raw, picture, link, toggle } = helpers
  const model = euroComparison(history)
  const [date, facility, observed] = history.at(-1)
  const label =
    'Euro short-term rate (€STR) for the euro area, ' +
    rate(observed) +
    ' on ' +
    day(date, true) +
    '. ECB deposit facility rate (DFR) ' +
    rate(facility) +
    '.'
  const alt =
    label + ' The copper line shows the last 60 trading sessions. Source — ECB statistics.'
  const header = picture(
    'eu-periods',
    'First trading date, ECB deposit facility rate, daily difference between €STR and DFR in basis points, average €STR and average daily volume in euros.',
    (w) => study(history, w, false, -1, model),
  )
  const periods = model.events.map((e, i) => {
    const detail =
      day(e.d, true) +
      ' through ' +
      day(e.rows.at(-1)[0], true) +
      '. DFR ' +
      rate(e.t) +
      '. Average €STR ' +
      rate(e.meanRate) +
      '. Average daily volume €' +
      (e.meanVol / 1e9).toFixed(2) +
      ' billion. €STR minus DFR, in basis points. ' +
      e.spreads.map((v, j) => day(e.rows[j][0]) + ' ' + sign(v)).join(', ') +
      '.'
    return link(
      euSources(e.rows),
      picture('eu-period-' + e.d, detail, (w) => study(history, w, false, i, model)),
      'Download ECB observations for ' + detail,
    )
  })
  const info = references(
    helpers,
    'eu-rates',
    'ECB statistics',
    date,
    'Data and method',
    [
      [estr, '€STR', 'European Central Bank — euro short-term rate'],
      [dfr, 'DFR', 'European Central Bank — deposit facility rate'],
      [
        raw + 'estr-60.csv',
        'Daily data',
        'Download €STR, deposit rates and trading volumes for the last 60 trading sessions.',
      ],
    ],
    [
      'Each point shows €STR minus the ECB deposit facility rate (DFR) in basis points. Both rows use the same scale. Volume is measured before trimming.',
      'Source — ECB statistics. Spreads and averages are calculated for this profile.',
    ],
  )
  const action =
    'Compare two periods of ' +
    (model.count === 1 ? 'one trading day' : model.count + ' trading days') +
    '.'
  return toggle(
    action,
    label,
    picture('eu-estr', alt, (w) => rateSummary(history, w, false, 'Euro area €STR'), '92%', true),
    group([header, ...periods]) + '\n\n' + info,
    label + ' ' + action,
  )
}

function euroConsultations(docket, helpers) {
  const { raw, picture, link, toggle } = helpers
  const { asOf, events, sources } = docket
  const data = { ...docket, label: euroLabel }
  const label =
    events.length +
    ' open EU financial consultation' +
    (events.length === 1 ? '' : 's') +
    ' on ' +
    day(asOf, true) +
    '.'
  const scope =
    'European Banking Authority (EBA) and European Securities and Markets Authority (ESMA) consultations and calls for evidence.'
  const caption =
    label +
    ' ' +
    scope +
    (events.length
      ? ' The dot marks the first closing date on ' +
        day(events[0].closes, true) +
        '. Peaks show where closing dates cluster.'
      : '')
  const rows = events.map((e, i) => {
    const description =
      e.agency +
      ' — ' +
      e.title +
      '. Listed closing date ' +
      day(e.closes, true) +
      '. ' +
      (e.note ? e.note + ' ' : '') +
      'Check the notice for filing instructions.'
    const item = picture(
      'eu-notice-' + e.id,
      description,
      (w) => proposal(data, i, w, false),
      '75%',
    )
    const text =
      'Save the listed closing date for ' +
      euroLabel(e) +
      ' on ' +
      day(e.closes, true) +
      ' as an all-day calendar file.' +
      (e.note ? ' ' + e.note : '')
    const icon = picture('eu-closing-' + e.id, text, (w) => calendarIcon(data, i, w, false), '17%')
    return (
      link(e.url, item, description) + link(raw + 'eu-deadlines/' + calendarName(e), icon, text)
    )
  })
  const cut = firstGroup(events),
    rest = events.slice(cut)
  const more = rest.length
    ? '<details><summary align="center" aria-label="More closing dates">' +
      picture('eu-later', 'Open ' + rest.length + ' more closing dates.', (w) =>
        laterDates(w, rest, 'date'),
      ) +
      '</summary>\n\n' +
      group(rows.slice(cut)) +
      '\n\n</details>'
    : ''
  const info = references(
    helpers,
    'eu-policy',
    'EBA and ESMA',
    asOf,
    'Sources',
    [
      [sources.EBA, 'EBA', 'European Banking Authority consultations'],
      [sources.ESMA, 'ESMA', 'European Securities and Markets Authority consultations'],
      [raw + 'eu-docket.ics', 'Calendar', 'Subscribe to all EBA and ESMA closing dates.'],
    ],
    [
      'Dates follow the Brussels calendar. Check each consultation or call for evidence for the exact cutoff time and submission instructions.',
    ],
  )
  const caveats = events.filter((e) => e.note).map((e) => e.note)
  const notice = caveats.length
    ? group([picture('eu-caveats', caveats.join(' '), (w) => sourceExplanation(w, caveats))])
    : ''
  return toggle(
    'Open consultations and save closing dates.',
    label,
    picture(
      'eu-deadlines',
      caption,
      (w) => policySummary(data, w, false, 'Consultations'),
      '92%',
      true,
    ),
    [group(rows.slice(0, cut)), more, notice, info].filter(Boolean).join('\n\n'),
    scope,
  )
}
export function europeanUnion(helpers) {
  const docket = savedEuDocket()
  return {
    rates: euroRates(savedEuRates(), helpers),
    policy: euroConsultations(docket, helpers),
    count: docket.events.length,
  }
}
