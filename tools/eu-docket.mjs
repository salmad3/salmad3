// Consultation windows as listed by the two authorities. Closing days use
// Brussels time. Follow each notice for its actual filing time and procedure.
import { parse } from 'parse5'
import { createHash } from 'node:crypto'
import { readFileSync, lstatSync, mkdirSync, readdirSync, writeFileSync, unlinkSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { fold } from './calendar.mjs'

export const sources = Object.freeze({
  ESMA: 'https://www.esma.europa.eu/press-news/consultations',
  EBA: 'https://www.eba.europa.eu/publications-and-media/consultations',
})
export const source = sources.ESMA
const path = { ESMA: '/press-news/consultations/', EBA: '/publications-and-media/events/' }
const brussels = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Brussels' })
const order = (a, b) => a.closes.localeCompare(b.closes) || a.id.localeCompare(b.id)
const validDay = (d) =>
  typeof d === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  new Date(d).toISOString().slice(0, 10) === d
// The failed check is always one of the fixed descriptions below, never page text,
// so it is safe to publish in a run summary.
export class ListingError extends Error {
  constructor(what) {
    super('Invalid EU consultation ' + what)
    this.failedCheck = what
  }
}
function check(ok, what) {
  if (!ok) throw new ListingError(what)
}

function identifier(agency, url) {
  check(Object.hasOwn(sources, agency) && typeof url === 'string', 'authority')
  const prefix = new URL(path[agency], sources[agency]).href
  check(
    url.startsWith(prefix) && /^[a-z0-9][a-z0-9-]{0,240}$/.test(url.slice(prefix.length)),
    'link',
  )
  // A stable, short filename and iCalendar UID even after a deadline extension.
  return agency.toLowerCase() + '-' + createHash('sha256').update(url).digest('hex').slice(0, 16)
}

const labels = new Map([
  [
    'consultation-draft-rts-operational-risk-management-framework',
    ['Operational risk management', 'Operational risk'],
  ],
  [
    'consultation-revised-implementing-technical-standards-joint-decisions-institution-specific',
    ['Joint prudential decisions', 'Prudential decisions'],
  ],
  [
    'call-evidence-ccp-collateral-tokenisation',
    ['CCP collateral tokenisation', 'Tokenised collateral'],
  ],
  [
    'consultation-guidelines-making-and-designing-data-requests',
    ['Supervisory data requests', 'Data requests'],
  ],
  ['consultation-draft-reporting-technical-package', ['Reporting framework 4.4', 'Reporting 4.4']],
  [
    'consultation-csdr-guidelines-csd-participants-default-rules-and-procedures',
    ['CSD participant defaults', 'CSD defaults'],
  ],
  [
    'call-evidence-supporting-assessment-effectiveness-active-account',
    ['Active account requirement', 'Active accounts'],
  ],
  [
    'consultation-regulatory-technical-standards-methodology-estimate-p2-and-cbr-setting-mrel',
    ['MREL buffer estimates', 'MREL buffers'],
  ],
])
export function euroLabel(e, small = false) {
  const caption = labels.get(e.url.split('/').at(-1))
  if (caption) return caption[small ? 1 : 0]
  const short = e.title
    .replace(/^(?:consultation(?: paper)?|call for evidence) (?:on|for) (?:the )?/i, '')
    .replace(
      /^(?:draft |revised )?(?:regulatory technical standards|implementing technical standards|guidelines|RTS|ITS) on (?:the )?/i,
      '',
    )
  return short.charAt(0).toUpperCase() + short.slice(1) || e.title
}

function validateEvent(e) {
  check(e.id === identifier(e.agency, e.url), 'identity')
  check(validDay(e.opens) && validDay(e.closes) && e.opens <= e.closes, 'dates')
  for (const text of [e.title, ...(e.note === undefined ? [] : [e.note])]) {
    check(
      typeof text === 'string' &&
        text.trim().length &&
        text.length < 1200 &&
        !/[<>\p{Cc}\p{Bidi_Control}\u2028\u2029]/u.test(text),
      'title or note',
    )
  }
  check(
    Number.isInteger(e.sequence) &&
      e.sequence >= 0 &&
      e.sequence <= 2147483647 &&
      typeof e.updated === 'string' &&
      Number.isFinite(Date.parse(e.updated)) &&
      new Date(e.updated).toISOString() === e.updated,
    'revision',
  )
}

// Each authority keeps its own verification date. Snapshots saved before that
// was recorded used one date for both.
const verified = (d) =>
  Object.fromEntries(Object.keys(sources).map((agency) => [agency, d.checked?.[agency] ?? d.asOf]))
const oldest = (checked) => Object.values(checked).sort()[0]

export function validateDocket(d) {
  const checked = verified(d)
  check(
    d.source === source &&
      Object.entries(sources).every(([k, v]) => d.sources?.[k] === v) &&
      Object.values(checked).every(validDay) &&
      d.asOf === oldest(checked),
    'source',
  )
  check(
    Array.isArray(d.events) && d.events.length === new Set(d.events.map((e) => e.id)).size,
    'duplicate entries',
  )
  for (const [i, e] of d.events.entries()) {
    validateEvent(e)
    check(
      e.opens <= checked[e.agency] &&
        checked[e.agency] <= e.closes &&
        (!i || order(d.events[i - 1], e) < 0),
      'order or window',
    )
  }
  return d
}
export const savedEuDocket = () =>
  validateDocket(
    JSON.parse(readFileSync(new URL('../data/eu-docket.json', import.meta.url), 'utf8')),
  )

// Entries from an authority outside this check stay as last verified until they close.
export function snapshot(
  records,
  now = new Date(),
  prior = null,
  agencies = Object.keys(sources),
) {
  const asOf = brussels.format(now)
  const last = prior ? verified(validateDocket(prior)) : {}
  check(
    Object.values(last).every((day) => day <= asOf),
    'rollback',
  )
  const checked = { ...last, ...Object.fromEntries(agencies.map((agency) => [agency, asOf])) }
  check(
    Object.keys(sources).every((agency) => checked[agency]) &&
      records.every((r) => agencies.includes(r.agency)),
    'authority',
  )
  const previous = new Map((prior?.events || []).map((e) => [e.id, e]))
  const events = (prior?.events || []).filter(
    (e) => !agencies.includes(e.agency) && asOf <= e.closes,
  )
  for (const { agency, opens, closes, title, url } of records) {
    const id = identifier(agency, url)
    const item = { id, agency, title, opens, closes, url }
    // EBA's listing and response deadline agree. Its separate feedback instructions
    // specify an earlier date for this particular technical package.
    if (url.endsWith('/consultation-draft-reporting-technical-package') && closes === '2027-02-01')
      item.note =
        'The EBA requests feedback on Reporting 4.4 by 30 January 2027, before the listed 1 February close.'
    const last = previous.get(id)
    const same =
      last &&
      last.title === title &&
      last.opens === opens &&
      last.closes === closes &&
      last.note === item.note
    const event = same
      ? last
      : { ...item, updated: now.toISOString(), sequence: (last?.sequence ?? -1) + 1 }
    validateEvent(event)
    if (opens <= asOf && asOf <= closes) events.push(event)
  }
  for (const agency of agencies) {
    if (prior?.events.some((e) => e.agency === agency && asOf <= e.closes))
      check(
        events.some((e) => e.agency === agency),
        'disappearance of active ' + agency + ' entries',
      )
  }
  return validateDocket({
    source,
    sources,
    asOf: oldest(checked),
    checked,
    events: events.sort(order),
  })
}

// Combine separate checks of the same saved snapshot. The page prints one date,
// so it uses the older of the two.
export function merge(prior, eba, esma) {
  if (eba === prior && esma === prior) return prior
  const parts = { EBA: eba, ESMA: esma }
  const agencies = Object.keys(sources)
  const checked = Object.fromEntries(agencies.map((a) => [a, verified(parts[a])[a]]))
  return validateDocket({
    source,
    sources,
    asOf: oldest(checked),
    checked,
    events: agencies.flatMap((a) => parts[a].events.filter((e) => e.agency === a)).sort(order),
    ...(agencies.some((a) => parts[a].expiredOffline) && { expiredOffline: true }),
  })
}

export function expire(prior, now = new Date()) {
  const asOf = brussels.format(now)
  const events = validateDocket(prior).events.filter((e) => asOf <= e.closes)
  return events.length === prior.events.length ? prior : { ...prior, events, expiredOffline: true }
}

const attr = (node, key) => node.attrs?.find((a) => a.name === key)?.value
const has = (node, value) => attr(node, 'class')?.split(/\s+/).includes(value)
function all(node, tag) {
  return [
    ...(node.tagName === tag ? [node] : []),
    ...(node.childNodes || []).flatMap((n) => all(n, tag)),
  ]
}
function one(nodes, label) {
  check(nodes.length === 1, label)
  return nodes[0]
}
const contents = (node) =>
  node.nodeName === '#text' ? node.value : (node.childNodes || []).map(contents).join(' ')
const text = (node) => contents(node).replace(/\s+/g, ' ').trim()
function record(agency, link, opens, closes) {
  const href = attr(link, 'href')
  check(href?.startsWith(path[agency]), 'relative link')
  const url = new URL(href, sources[agency]).href
  check(new URL(url).pathname === href, 'canonical path')
  check(validDay(opens) && validDay(closes) && opens <= closes, 'window')
  return { agency, opens, closes, url, title: text(link) }
}

async function page(agency, query = '') {
  const r = await fetch(sources[agency] + query, {
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
  })
  check(r.ok, agency + ' response, HTTP ' + r.status)
  check(/^text\/html\b/i.test(r.headers.get('content-type') || ''), agency + ' content type')
  const html = await r.text()
  check(html.length < 2_000_000 && /<\/html>\s*$/i.test(html), agency + ' page length')
  const doc = parse(html)
  const canonical = one(
    all(doc, 'link').filter((l) => attr(l, 'rel') === 'canonical'),
    'canonical',
  )
  check(
    attr(canonical, 'href') === sources[agency] &&
      text(one(all(doc, 'h1'), 'heading')).toLowerCase() === 'consultations',
    agency + ' page',
  )
  return doc
}

const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const pad = (n) => String(n).padStart(2, '0')
const ymd = (day, month, year) => year + '-' + pad(months.indexOf(month) + 1) + '-' + pad(day)

// EBA orders the register by closing date. Continue through every page that
// could contain an open consultation. Exclude unrelated single-day discussions.
async function eba(asOf) {
  const records = []
  for (let i = 0; i < 10; i++) {
    const doc = await page('EBA', i ? '?page=' + i : '')
    const cards = all(doc, 'article').filter((n) => attr(n, 'data-element') === 'event-teaser')
    check(cards.length > 0, 'EBA cards')
    for (const card of cards) {
      if (has(card, 'teaser-event-calendar--discussion')) continue
      check(has(card, 'teaser-event-calendar--consultation'), 'EBA event type')
      const links = all(card, 'a')
      const date = one(
        links.filter((a) => attr(a, 'data-field') === 'date'),
        'EBA dates',
      )
      const title = one(
        links.filter((a) => attr(a, 'rel') === 'bookmark'),
        'EBA title',
      )
      check(attr(date, 'href') === attr(title, 'href'), 'EBA link mismatch')
      const m = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{1,2}) ([A-Z][a-z]{2}) (\d{4})(?: - (\d{4}))?$/.exec(
        text(date),
      )
      check(m, 'EBA dates')
      const item = record('EBA', title, ymd(m[1], m[2], m[5]), ymd(m[3], m[4], m[6] ?? m[5]))
      check(!records.length || item.closes <= records.at(-1).closes, 'EBA closing order')
      records.push(item)
    }
    if (records.at(-1)?.closes < asOf || !all(doc, 'a').some((a) => attr(a, 'rel') === 'next'))
      return records
  }
  throw new ListingError('EBA page limit')
}

function total(doc) {
  const count = text(
    one(
      all(doc, 'span').filter((n) => has(n, 'total-consultations')),
      'ESMA count',
    ),
  )
  check(/^\d+$/.test(count), 'ESMA total')
  return Number(count)
}

// ESMA orders the register by opening date. Its closing-date filter is unreliable:
// the site's cache often returns the unfiltered page instead. Read back a full year.
// The longest of the 521 windows listed by December 2026 was 158 days.
const lookback = 365 * 86400000
async function esma(asOf) {
  const since = new Date(Date.parse(asOf) - lookback).toISOString().slice(0, 10)
  const records = []
  let count,
    rows = 0,
    previous
  for (let i = 0; i < 10; i++) {
    const doc = await page('ESMA', i ? '?page=' + i : '')
    count ??= total(doc)
    check(total(doc) === count, 'ESMA total')
    const dates = all(doc, 'td').filter(
      (td) => attr(td, 'headers') === 'view-field-consultation-date-1-table-column',
    )
    check(dates.length > 0, 'ESMA rows')
    for (const date of dates) {
      const m = /^From (\d\d)\/(\d\d)\/(\d{4}) to (\d\d)\/(\d\d)\/(\d{4})$/i.exec(text(date))
      check(m, 'ESMA dates')
      const opens = [m[3], m[2], m[1]].join('-')
      const closes = [m[6], m[5], m[4]].join('-')
      check(validDay(opens) && validDay(closes), 'ESMA dates')
      // A repeated page also breaks this order.
      check(!previous || opens <= previous, 'ESMA opening order')
      previous = opens
      rows++
      if (closes < asOf) continue
      const cell = one(
        date.parentNode.childNodes.filter((n) => attr(n, 'headers') === 'view-title-table-column'),
        'ESMA title',
      )
      records.push(record('ESMA', one(all(cell, 'a'), 'ESMA link'), opens, closes))
    }
    if (previous < since) return records
    if (!all(doc, 'a').some((a) => attr(a, 'rel') === 'next')) {
      check(rows === count, 'ESMA partial results')
      return records
    }
  }
  throw new ListingError('ESMA page limit')
}

const readers = { EBA: eba, ESMA: esma }
export async function live(prior = null, now = new Date(), agencies = Object.keys(sources)) {
  const asOf = brussels.format(now)
  const lists = await Promise.all(agencies.map((agency) => readers[agency](asOf)))
  return snapshot(lists.flat(), now, prior, agencies)
}
export const liveEba = (prior, now) => live(prior, now, ['EBA'])
export const liveEsma = (prior, now) => live(prior, now, ['ESMA'])

const product = 'PRODID:-//salmad3//EU financial consultation dates//EN'
const uid = (id) => 'UID:' + id + '@salmad3.github.io'
const escape = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n')
const idFormat = /^(?:eba|esma)-[a-f0-9]{16}$/
export function calendarName({ id }) {
  check(typeof id === 'string' && idFormat.test(id), 'calendar ID')
  return id + '.ics'
}
export function calendar(events) {
  check(new Set(events.map(calendarName)).size === events.length, 'duplicate calendar entry')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    product,
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:EU financial consultation dates',
  ]
  for (const e of [...events].sort(order)) {
    validateEvent(e)
    const stamp = e.updated.slice(0, 19).replace(/[-:]/g, '') + 'Z'
    const description = [
      'Check the notice for filing instructions and cutoff times.',
      e.note,
      e.url,
    ]
      .filter(Boolean)
      .join('\n')
    lines.push(
      'BEGIN:VEVENT',
      uid(e.id),
      'DTSTAMP:' + stamp,
      'LAST-MODIFIED:' + stamp,
      'SEQUENCE:' + e.sequence,
      'DTSTART;VALUE=DATE:' + e.closes.replaceAll('-', ''),
      'SUMMARY:' + escape(e.agency + ' consultation closes — ' + e.title),
      'TRANSP:TRANSPARENT',
      'DESCRIPTION:' + escape(description),
      'URL:' + e.url,
      'END:VEVENT',
    )
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}

const folder = fileURLToPath(new URL('../data/eu-deadlines/', import.meta.url))
export function syncCalendars(events, directory = folder) {
  const pending = new Map(events.map((e) => [calendarName(e), calendar([e])]))
  check(pending.size === events.length, 'duplicate calendar file')
  mkdirSync(directory, { recursive: true })
  check(lstatSync(directory).isDirectory(), 'calendar directory')
  const stale = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const id = entry.name.slice(0, -4)
    if (!entry.name.endsWith('.ics') || !idFormat.test(id)) continue
    const path = join(directory, entry.name)
    const existing = entry.isFile() ? readFileSync(path, 'utf8') : ''
    const lines = existing.replaceAll('\r\n ', '').split('\r\n')
    if (
      !lines.includes(product) ||
      !lines.includes(uid(id)) ||
      lines.filter((l) => l === 'BEGIN:VEVENT').length !== 1
    ) {
      check(!pending.has(entry.name), 'unrelated calendar file')
      continue
    }
    if (!pending.has(entry.name)) stale.push(path)
    else if (pending.get(entry.name) === existing) pending.delete(entry.name)
  }
  for (const [name, data] of pending) writeFileSync(join(directory, name), data)
  for (const path of stale) unlinkSync(path)
}
