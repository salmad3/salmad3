// U.S. Federal Register proposal dates. The source gives calendar days, not a universal cutoff time.
import { fold } from './calendar.mjs'
import { readFileSync, lstatSync, mkdirSync, readdirSync, writeFileSync, unlinkSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

export const source = 'https://www.govinfo.gov/app/collection/fr'
const agencies = new Map([
  ['federal-reserve-system', 'Fed'],
  ['federal-deposit-insurance-corporation', 'FDIC'],
  ['comptroller-of-the-currency', 'OCC'],
  ['securities-and-exchange-commission', 'SEC'],
  ['commodity-futures-trading-commission', 'CFTC'],
  ['consumer-financial-protection-bureau', 'CFPB'],
  ['national-credit-union-administration', 'NCUA'],
])
const eastern = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' })
const fields = [
  'title',
  'type',
  'action',
  'document_number',
  'publication_date',
  'comments_close_on',
  'pdf_url',
  'agencies',
  'dates',
  'citation',
  'regulation_id_numbers',
]
const docNo = /^(?:[A-Z]\d+-)?\d{4}-\d{3,6}$/
const dateOK = (s) =>
  typeof s === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s
const check = (ok, what) => {
  if (!ok) throw Error('Invalid Federal Register ' + what)
}
const url = (d, id) => 'https://www.govinfo.gov/content/pkg/FR-' + d + '/html/' + id + '.htm'
const titleOK = (s) =>
  typeof s === 'string' &&
  s.trim().length &&
  s.length < 1500 &&
  !/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/u.test(s)
const order = (a, b) => a.closes.localeCompare(b.closes) || a.id.localeCompare(b.id)
const query = (day) => {
  const u = new URL('https://www.federalregister.gov/api/v1/documents.json')
  const add = (k, v) => u.searchParams.append(k, v)
  add('per_page', 250)
  add('conditions[type][]', 'PRORULE')
  add('conditions[publication_date][lte]', day)
  add('conditions[comment_date][gte]', day)
  for (const a of agencies.keys()) add('conditions[agencies][]', a)
  for (const f of fields) add('fields[]', f)
  return u.href
}

function validateEvent(e) {
  check(docNo.test(e.id) && docNo.test(e.noticeId), 'document ID')
  check(
    dateOK(e.opens) &&
      dateOK(e.published) &&
      dateOK(e.closes) &&
      e.opens <= e.published &&
      e.published <= e.closes,
    'date',
  )
  check(e.url === url(e.published, e.noticeId) && e.originalUrl === url(e.opens, e.id), 'link')
  check(titleOK(e.title) && /^\d+ FR \d+$/.test(e.citation), 'title or citation')
  check(Array.isArray(e.rins) && e.rins.every((r) => /^[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(r)), 'RIN')
  check(
    typeof e.agency === 'string' &&
      e.agency.split('/').every((s) => [...agencies.values()].includes(s)),
    'agency',
  )
  check(
    Number.isInteger(e.sequence) &&
      e.sequence >= 0 &&
      e.sequence <= 2147483647 &&
      typeof e.updated === 'string' &&
      new Date(e.updated).toISOString() === e.updated,
    'revision',
  )
}
export function validateDocket(d) {
  check(d.source === source && dateOK(d.asOf) && d.api === query(d.asOf), 'source')
  check(
    Array.isArray(d.events) &&
      new Set(d.events.map((e) => e.id)).size === d.events.length &&
      new Set(d.events.map((e) => e.noticeId)).size === d.events.length,
    'duplicate record',
  )
  for (const [i, e] of d.events.entries()) {
    validateEvent(e)
    check(
      e.published <= d.asOf && d.asOf <= e.closes && (!i || order(d.events[i - 1], e) < 0),
      'event order',
    )
  }
  return d
}
export const savedUsDocket = () =>
  validateDocket(JSON.parse(readFileSync(new URL('../data/us-docket.json', import.meta.url), 'utf8')))

export function snapshot(records, now = new Date(), prior = null) {
  const asOf = eastern.format(now)
  if (prior) check(validateDocket(prior).asOf <= asOf, 'rollback')
  const previous = new Map((prior?.events ?? []).map((e) => [e.id, e]))
  const seen = new Set(),
    active = new Map()
  for (const r of [...records].sort(
    (a, b) =>
      a.publication_date.localeCompare(b.publication_date) ||
      a.document_number.localeCompare(b.document_number),
  )) {
    const {
      document_number: id,
      publication_date: opens,
      comments_close_on: closes,
      citation,
      title,
    } = r
    check(r.type === 'Proposed Rule' && docNo.test(id) && !seen.has(id), 'notice')
    seen.add(id)
    check(dateOK(opens) && dateOK(closes) && opens <= asOf && asOf <= closes, 'comment window')
    check(
      r.pdf_url === 'https://www.govinfo.gov/content/pkg/FR-' + opens + '/pdf/' + id + '.pdf',
      'PDF',
    )
    const agency = [...agencies]
      .filter(([slug]) => r.agencies.some((a) => a.slug === slug))
      .map(([, label]) => label)
      .join('/')
    const rins = [...r.regulation_id_numbers].sort()
    let event = {
      id,
      agency,
      title,
      opens,
      closes,
      citation,
      rins,
      noticeId: id,
      published: opens,
      originalUrl: url(opens, id),
      url: url(opens, id),
    }
    // Only merge explicit amendments. Two unrelated proposals can share an agency and a RIN.
    if (/exten(?:sion|d)|reopen|correction/i.test(r.action + ' ' + title)) {
      const references = (r.dates ?? '').match(/\d+ FR \d+/g) ?? []
      // Keep the original identity when its old comment date falls out of the API query.
      const candidates = [...new Map([...previous, ...active]).values()].filter(
        (p) =>
          p.agency === agency &&
          p.opens < opens &&
          (references.includes(p.citation) ||
            p.noticeId === id ||
            (rins.some((key) => p.rins.includes(key)) &&
              title.toLowerCase().startsWith(p.title.toLowerCase()))),
      )
      check(candidates.length <= 1, 'ambiguous amendment')
      if (candidates.length) {
        const p = candidates[0]
        event = {
          ...event,
          id: p.id,
          title: p.title,
          citation: p.citation,
          opens: p.opens,
          originalUrl: p.originalUrl,
          rins: p.rins,
        }
      }
    }
    active.set(event.id, event)
  }
  const events = [...active.values()].sort(order).map((event) => {
    const last = previous.get(event.id)
    const same =
      last && Object.keys(event).every((k) => JSON.stringify(last[k]) === JSON.stringify(event[k]))
    if (same) return last
    return { ...event, updated: now.toISOString(), sequence: (last?.sequence ?? -1) + 1 }
  })
  check(
    events.length || !prior?.events.some((e) => asOf <= e.closes),
    'disappearance of all active records',
  )
  return validateDocket({ source, api: query(asOf), asOf, events })
}

export function expire(prior, now = new Date()) {
  const asOf = eastern.format(now)
  const events = validateDocket(prior).events.filter((e) => asOf <= e.closes)
  return events.length === prior.events.length ? prior : { ...prior, events, expiredOffline: true }
}

export async function live(prior = null, now = new Date()) {
  const r = await fetch(query(eastern.format(now)), {
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
  })
  check(r.ok && /^application\/json/i.test(r.headers.get('content-type') ?? ''), 'API response')
  const raw = await r.text()
  check(raw.length < 4000000, 'response length')
  const { count, results = [], total_pages } = JSON.parse(raw)
  check(
    Array.isArray(results) && count === results.length && (count === 0 || total_pages === 1),
    'incomplete page',
  )
  return snapshot(results, now, prior)
}

// The API gives a comment date. Use one transparent all-day event. No time or zone is inferred.
const product = 'PRODID:-//salmad3//Federal Register financial comment dates//EN'
const uid = (id) => 'UID:fr-' + id + '@salmad3.github.io'
const escape = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n')
export function calendarName({ id }) {
  check(typeof id === 'string' && docNo.test(id), 'calendar ID')
  return id + '.ics'
}
export function calendar(events) {
  check(new Set(events.map(calendarName)).size === events.length, 'duplicate calendar entry')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    product,
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:U.S. financial rule comment dates',
  ]
  for (const e of [...events].sort(order)) {
    validateEvent(e)
    const stamp = e.updated.slice(0, 19).replace(/[-:]/g, '') + 'Z'
    const description = [
      'Public comment date. Check the notice for filing instructions and cutoff times.',
      e.url,
      ...(e.url === e.originalUrl ? [] : ['Original proposal', e.originalUrl]),
    ].join('\n')
    lines.push(
      'BEGIN:VEVENT',
      uid(e.id),
      'DTSTAMP:' + stamp,
      'LAST-MODIFIED:' + stamp,
      'SEQUENCE:' + e.sequence,
      'DTSTART;VALUE=DATE:' + e.closes.replaceAll('-', ''),
      'SUMMARY:' + escape(e.agency + ' comments due — ' + e.title),
      'TRANSP:TRANSPARENT',
      'DESCRIPTION:' + escape(description),
      'URL:' + e.url,
      'END:VEVENT',
    )
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}

const folder = fileURLToPath(new URL('../data/us-deadlines/', import.meta.url))
export function syncCalendars(events, directory = folder) {
  const pending = new Map(events.map((e) => [calendarName(e), calendar([e])]))
  check(pending.size === events.length, 'duplicate calendar file')
  mkdirSync(directory, { recursive: true })
  check(lstatSync(directory).isDirectory(), 'calendar directory')
  const stale = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.name.endsWith('.ics')) continue
    const id = entry.name.slice(0, -4)
    if (!docNo.test(id)) continue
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
