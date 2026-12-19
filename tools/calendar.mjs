// RFC 5545. A deadline is an instant, so each VEVENT has a UTC start and no
// duration. PUBLISH/REQUEST scheduling, attendees and reminders are omitted.
const name = 'Canada Gazette consultation deadlines'
const encoder = new TextEncoder()

export function fold(line) {
  // A continuation begins with one space, which counts toward its 75 octets.
  let result = '',
    bytes = 0
  const chars = Array.from(line)
  for (const [index, char] of chars.entries()) {
    const size = char.length === 1 && char < '\x80' ? 1 : encoder.encode(char).length
    // Keep a boundary space with the word it precedes. Some readers trim
    // spaces before unfolding. Count the continuation marker separately.
    const following = char === ' ' && chars[index + 1] ? encoder.encode(chars[index + 1]).length : 0
    if (bytes + size + following > 75) {
      result += '\r\n '
      bytes = 1
    }
    result += char
    bytes += size
  }
  return result
}

function text(value) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uD800-\uDFFF]/u.test(value)
  ) {
    throw new TypeError('Invalid calendar text')
  }
  return value.replace(/[\\;,]/g, '\\$&').replace(/\r\n?|\n|\u2028|\u2029/g, '\\n')
}

function utc(value, field) {
  const match =
    typeof value === 'string' &&
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|\+00:00)$/.exec(value)
  if (!match) throw new TypeError('Expected UTC ' + field)
  const stamp = match[1] + ':' + (match[2] || '00')
  const parsed = new Date(stamp + 'Z')
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 19) !== stamp) {
    throw new RangeError('Invalid ' + field)
  }
  return stamp.replace(/[-:]/g, '') + 'Z'
}

function source(raw) {
  if (typeof raw !== 'string' || !/^https:\/\//i.test(raw) || /[\s\\\x00-\x1F\x7F]/.test(raw)) {
    throw new TypeError('Invalid consultation URL')
  }
  const url = new URL(raw)
  if (
    url.username ||
    url.password ||
    url.port ||
    !/(^|\.)(gazette\.gc\.ca|canada\.ca)$/.test(url.hostname)
  ) {
    throw new TypeError('Expected a Canada Gazette or Government of Canada URL')
  }
  return url.href
}

function entry({ url, title, opens, deadline, updated, sequence }) {
  const link = source(url)
  const start = utc(deadline, 'deadline')
  const stamp = utc(updated, 'updated timestamp')
  if (
    typeof opens !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(opens) ||
    utc(opens + 'T00:00:00Z', 'opening date') > start
  ) {
    throw new RangeError('Invalid consultation opening date')
  }
  if (!Number.isInteger(sequence) || sequence < 0 || sequence > 2147483647) {
    throw new RangeError('Invalid event sequence')
  }
  // Keep the source identity through deadline extensions, renames and rebuilds.
  const uid = text(link.slice('https://'.length)) + '@salmad3.github.io'
  return {
    uid,
    start,
    lines: [
      'BEGIN:VEVENT',
      'UID:' + uid,
      'DTSTAMP:' + stamp,
      'LAST-MODIFIED:' + stamp,
      'SEQUENCE:' + sequence,
      'DTSTART:' + start,
      'SUMMARY:' + text(title),
      'TRANSP:TRANSPARENT',
      'DESCRIPTION:' + text('Comments opened ' + opens + '.\n' + link),
      'URL:' + link,
      'END:VEVENT',
    ],
  }
}

export function calendar(events) {
  if (!Array.isArray(events)) throw new TypeError('Expected an array of consultations')
  const entries = events.map(entry)
  if (new Set(entries.map((e) => e.uid)).size !== entries.length)
    throw new Error('Duplicate consultation URL')
  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
  entries.sort((a, b) => compare(a.start, b.start) || compare(a.uid, b.uid))
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//salmad3//Canada Gazette consultation deadlines//EN',
    'CALSCALE:GREGORIAN',
    'NAME:' + name,
    'X-WR-CALNAME:' + name,
    ...entries.flatMap((e) => e.lines),
    'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n') + '\r\n'
}
