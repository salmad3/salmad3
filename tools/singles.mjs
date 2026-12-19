import { lstatSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { calendar } from './calendar.mjs'

const folder = fileURLToPath(new URL('../data/deadlines/', import.meta.url))
const proposal =
  /^https:\/\/gazette\.gc\.ca\/rp-pr\/p1\/(\d{4})\/(\d{4}-\d{2}-\d{2})\/html\/([a-z0-9]+(?:-[a-z0-9]+)*)-eng\.html$/
const filename = /^(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)\.ics$/

// Extensions and title edits keep the original Gazette publication permalink.
export function calendarName({ url, opens }) {
  const match = typeof url === 'string' && proposal.exec(url)
  if (
    !match ||
    match[2] !== opens ||
    match[1] !== opens.slice(0, 4) ||
    !Number.isFinite(Date.parse(opens)) ||
    new Date(opens).toISOString().slice(0, 10) !== opens ||
    match[3].length > 200
  )
    throw new Error('Unexpected Gazette publication URL or date')
  return opens + '-' + match[3] + '.ics'
}

// A date-shaped filename alone does not establish ownership of a calendar.
function generated(text, [, date, slug]) {
  const link = 'https://gazette.gc.ca/rp-pr/p1/' + date.slice(0, 4) + '/' + date + '/html/' + slug + '-eng.html'
  const lines = text.replaceAll('\r\n ', '').split('\r\n')
  return (
    lines.some((line) => line.startsWith('PRODID:-//salmad3//')) &&
    lines.filter((line) => line === 'BEGIN:VEVENT').length === 1 &&
    lines.includes('URL:' + link)
  )
}

export function syncCalendars(events, directory = folder) {
  // Complete all validation before replacing a file or expiring any old entry.
  if (!Array.isArray(events)) throw new TypeError('Expected an array of consultations')
  const pending = new Map()
  for (const event of events) {
    const name = calendarName(event)
    if (pending.has(name)) throw new Error('Duplicate proposal calendar ' + name)
    pending.set(name, calendar([event]))
  }

  mkdirSync(directory, { recursive: true })
  if (!lstatSync(directory).isDirectory()) throw new Error('Expected a calendar directory')
  const stale = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const match = filename.exec(entry.name)
    if (!match) continue
    const path = join(directory, entry.name)
    const existing = entry.isFile() ? readFileSync(path, 'utf8') : null
    if (!existing || !generated(existing, match)) {
      if (pending.has(entry.name)) throw new Error('Unrelated file at ' + entry.name)
      continue
    }
    if (!pending.has(entry.name)) stale.push(path)
    else if (existing === pending.get(entry.name)) pending.delete(entry.name)
  }
  for (const [name, data] of pending) writeFileSync(join(directory, name), data)
  for (const path of stale) unlinkSync(path)
}
