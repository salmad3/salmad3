// Read the public list directly. URLs are checked before they reach Markdown or iCalendar.
import { parse } from 'parse5'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
export const source = 'https://gazette.gc.ca/consult/consult2-eng.html'
const months = 'January February March April May June July August September October November December'.split(
  ' ',
)
const pad = (n) => String(n).padStart(2, '0')
export const easternDay = (date) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Toronto' }).format(date)
function assertion(ok, message) {
  if (!ok) throw new Error(message)
}
function tags(node, name) {
  if (node.tagName === name) return [node]
  return (node.childNodes || []).flatMap((child) => tags(child, name))
}
const contents = (node) =>
  node.nodeName === '#text' ? node.value : (node.childNodes || []).map(contents).join('')
const text = (node) => contents(node).replace(/\s+/g, ' ').trim()
function datePart(str) {
  const m = /^([A-Za-z]+) (\d\d?), (\d{4})$/.exec(str)
  assertion(m, 'Unrecognized Gazette date')
  const date = m[3] + '-' + pad(months.indexOf(m[1]) + 1) + '-' + pad(+m[2])
  assertion(
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date,
    'Invalid consultation date',
  )
  return date
}
function deadlineParts(str) {
  const m = /^(.+? \d\d?, \d{4}) (\d\d?):(\d{2}) ([ap])\.?m\.? (EST|EDT)$/i.exec(str)
  assertion(m && +m[2] > 0 && +m[2] <= 12 && +m[3] < 60, 'Unrecognized consultation deadline')
  const closes = datePart(m[1]),
    hour = (Number(m[2]) % 12) + (m[4].toLowerCase() === 'p' ? 12 : 0)
  const zone = m[5].toUpperCase()
  const stamp = closes + 'T' + pad(hour) + ':' + m[3] + ':00' + (zone === 'EST' ? '-05:00' : '-04:00')
  const deadline = new Date(stamp).toISOString()
  const local = new Intl.DateTimeFormat('en-CA', {
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Toronto',
  }).format(new Date(deadline))
  assertion(
    easternDay(new Date(deadline)) === closes && local === pad(hour) + ':' + m[3],
    'Deadline inconsistent with Eastern time',
  )
  return { closes, time: pad(hour) + ':' + m[3] + ' ' + zone, deadline }
}
export function parseList(html) {
  const page = parse(html)
  const tables = tags(page, 'table').filter((t) =>
    tags(t, 'caption').some((c) => text(c).toLowerCase() === 'open consultations'),
  )
  assertion(tables.length === 1, 'Missing or ambiguous open consultations table')
  const table = tables[0]
  assertion(tags(table, 'th').map(text).join('|') === 'Date|Title|Deadline', 'Gazette columns changed')
  const bodies = tags(table, 'tbody')
  assertion(bodies.length === 1, 'Missing consultations body')
  const rows = tags(bodies[0], 'tr')
  assertion(rows.length > 0 && rows.length <= 300, 'Unexpected Gazette table size')
  const seen = new Set()
  return rows.map((row) => {
    const cells = tags(row, 'td')
    assertion(cells.length === 3, 'Incomplete Gazette row')
    const links = tags(cells[1], 'a')
    assertion(links.length === 1, 'Missing or ambiguous proposal link')
    const href = links[0].attrs.find((a) => a.name === 'href')?.value
    assertion(
      href &&
        /^((https:\/\/gazette\.gc\.ca)?\/|(\.\.\/)+)rp-pr\/p1\/\d{4}\/\d{4}-\d{2}-\d{2}\/html\/[a-z0-9-]+-eng\.html$/i.test(
          href,
        ),
      'Unexpected Gazette proposal link',
    )
    const url = new URL(href, source).href
    assertion(!seen.has(url), 'Duplicate Gazette URL')
    seen.add(url)
    const title = text(links[0])
    assertion(
      title.length > 0 && title.length <= 600 && !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(title),
      'Invalid proposal title',
    )
    // The visible date and permalink agree even when the table's sorting attribute is stale.
    const opens = datePart(text(cells[0]))
    const due = deadlineParts(text(cells[2]))
    assertion(opens <= due.closes && url.includes('/' + opens + '/'), 'Inconsistent Gazette date or link')
    return { url, title, opens, ...due }
  })
}
export function snapshot(rows, now = new Date(), prior = null) {
  const asOf = easternDay(now),
    at = now.toISOString()
  if (prior) assertion(asOf >= prior.asOf, 'Refusing to roll back the docket date')
  const prev = new Map((prior?.events || []).map((event) => [event.url, event]))
  const events = rows
    .filter((e) => e.opens <= asOf && e.deadline > at)
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.url.localeCompare(b.url))
    .map((e) => {
      const last = prev.get(e.url)
      const same = last && last.title === e.title && last.deadline === e.deadline && last.opens === e.opens
      return {
        ...e,
        updated: same ? last.updated : at,
        sequence: same ? last.sequence : (last?.sequence ?? -1) + 1,
      }
    })
  // Recheck suspicious total disappearances on a future run instead of wiping an active calendar.
  if (!events.length && prior?.events.some((e) => e.deadline > at))
    throw Error('All unexpired consultations disappeared')
  return { source, asOf, events }
}
// A failed request cannot extend a consultation or advance the last verified date.
export function expire(prior, now = new Date()) {
  const events = prior.events.filter((e) => Date.parse(e.deadline) > now.getTime())
  return events.length === prior.events.length ? prior : { ...prior, events, expiredOffline: true }
}
export async function live(prior = null) {
  const response = await fetch(source, {
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
  })
  assertion(
    response.ok && /^text\/html/.test(response.headers.get('content-type') || ''),
    'Gazette unavailable',
  )
  const html = await response.text()
  assertion(html.length < 2_000_000, 'Unexpected Gazette document size')
  return snapshot(parseList(html), new Date(), prior)
}
export const savedDocket = () =>
  JSON.parse(readFileSync(new URL('../data/docket.json', import.meta.url), 'utf8'))
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const i = args.indexOf('--within')
  const days = i < 0 ? null : Number(args[i + 1])
  if (i >= 0 && (!Number.isSafeInteger(days) || days < 0 || days > 3660))
    throw Error('Use --within followed by an integer from 0 to 3660')
  const result = await live()
  if (days !== null)
    result.events = result.events.filter(
      (e) => Date.parse(e.closes) - Date.parse(result.asOf) <= days * 86400000,
    )
  if (args.includes('--json')) console.log(JSON.stringify(result, null, 2))
  else if (args.includes('--ics')) {
    const { calendar } = await import('./calendar.mjs')
    process.stdout.write(calendar(result.events))
  } else {
    console.log('Canada Gazette • ' + result.asOf + ' • ' + result.events.length + ' open')
    for (const e of result.events) console.log(e.closes + ' ' + e.time + '  ' + e.title + '\n' + e.url)
  }
}
