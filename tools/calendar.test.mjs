import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calendar } from './calendar.mjs'

const sample = Object.freeze({
  url: 'https://gazette.gc.ca/rp-pr/p1/2026/2026-11-14/html/reg2-eng.html',
  title: 'Proposed regulations',
  opens: '2026-11-14',
  deadline: '2026-12-24T04:59:00.000Z',
  updated: '2026-11-14T10:17:31.562Z',
  sequence: 0,
})
const lines = (ics) => ics.replaceAll('\r\n ', '').split('\r\n')
const get = (ics, key) => lines(ics).find((line) => line.startsWith(key + ':'))

test('A deadline uses UTC and never schedules a meeting or an alarm', () => {
  const result = calendar([sample])
  assert.ok(result.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'))
  assert.ok(result.endsWith('END:VEVENT\r\nEND:VCALENDAR\r\n'))
  assert.doesNotMatch(result, /VALARM|METHOD:|DTEND:|DURATION:|ATTENDEE:|TZID=/)
  assert.equal(get(result, 'DTSTART'), 'DTSTART:20261224T045900Z')
  assert.equal(get(result, 'DTSTAMP'), 'DTSTAMP:20261114T101731Z')
  assert.equal(get(result, 'LAST-MODIFIED'), 'LAST-MODIFIED:20261114T101731Z')
  assert.equal(get(result, 'TRANSP'), 'TRANSP:TRANSPARENT')
  assert.equal(get(result, 'URL'), 'URL:' + sample.url)
  assert.ok(get(result, 'DESCRIPTION').includes(sample.opens))
  assert.equal(get(result, 'SUMMARY'), 'SUMMARY:' + sample.title)
  assert.equal(get(result, 'SEQUENCE'), 'SEQUENCE:0')
})

test('UTF-8 folds at 75 octets including continuation whitespace and escapes TEXT only', () => {
  const title = 'A'.repeat(66) + 'Québec 🌊 '.repeat(30) + 'a,b;c\\d\r\nBEGIN:VALARM\nEnd'
  const url = sample.url + '?section=3,4;5#draft'
  const result = calendar([{ ...sample, title, url }])
  assert.equal(Buffer.from(result).toString(), result)
  assert.doesNotMatch(result.replaceAll('\r\n', ''), /[\r\n]/)
  for (const part of result.split('\r\n')) assert.ok(Buffer.byteLength(part) <= 75)
  assert.equal(
    get(result, 'SUMMARY'),
    'SUMMARY:' + 'A'.repeat(66) + 'Québec 🌊 '.repeat(30) + 'a\\,b\\;c\\\\d\\nBEGIN:VALARM\\nEnd',
  )
  assert.ok(!lines(result).includes('BEGIN:VALARM'))
  assert.equal(get(result, 'URL'), 'URL:' + url)
})

test('A revision retains the UID and changes the sequence, time and timestamp', () => {
  const changed = {
    ...sample,
    title: 'Extended',
    sequence: 2,
    deadline: '2027-01-03T04:59Z',
    updated: '2026-12-22T15:00:00Z',
  }
  const original = calendar([sample])
  const revision = calendar([changed])
  assert.match(get(original, 'UID'), /@salmad3\.github\.io$/)
  assert.equal(get(original, 'UID'), get(revision, 'UID'))
  assert.equal(get(revision, 'SEQUENCE'), 'SEQUENCE:2')
  assert.equal(get(revision, 'DTSTAMP'), 'DTSTAMP:20261222T150000Z')
  assert.equal(get(revision, 'DTSTART'), 'DTSTART:20270103T045900Z')
})

test('Stable ordering by due date then source, with no fabricated events', () => {
  const other = { ...sample, url: sample.url + '#part-2' }
  const early = { ...sample, url: sample.url + '#part-3', deadline: '2026-12-02T04:59:00Z' }
  const result = calendar(Object.freeze([sample, other, early]))
  assert.equal(result, calendar([early, other, sample]))
  assert.equal(get(result, 'URL'), 'URL:' + early.url)
  assert.equal(new Set(lines(result).filter((l) => l.startsWith('UID:'))).size, 3)
  assert.ok(!calendar([]).includes('VEVENT'))
  assert.throws(() => calendar([sample, { ...sample, sequence: 1 }]), /Duplicate/)
})

test('Reject invalid dates, ambiguous timestamps, unsafe URLs and invalid sequences', () => {
  for (const patch of [
    { deadline: '2026-02-30T00:00:00Z' },
    { deadline: '2026-12-23T23:59:00' },
    { opens: '2026-12-28' },
    { opens: '2026-02-29' },
    { updated: 'invalid' },
    { url: 'http://gazette.gc.ca/' },
    { url: 'https://canada.ca.example.org/' },
    { url: sample.url + '\r\nATTENDEE:other' },
    { title: ' ' },
    { title: 'x\x00y' },
    { sequence: -1 },
    { sequence: 0.5 },
    { sequence: 2147483648 },
  ])
    assert.throws(() => calendar([{ ...sample, ...patch }]))
})

import { fold } from './calendar.mjs'
test('a space at a fold stays with the following word without losing bytes', () => {
  for (const word of ['bond', 'épargne', '🟠']) {
    const subject = 'x'.repeat(74) + ' ' + word
    const encoded = fold(subject)
    assert.equal(encoded.replaceAll('\r\n ', ''), subject)
    assert.ok(
      encoded.split('\r\n').every((part) => Buffer.byteLength(part) <= 75 && !part.endsWith(' ')),
    )
  }
})
