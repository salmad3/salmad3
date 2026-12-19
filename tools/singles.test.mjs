import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { calendar } from './calendar.mjs'
import { calendarName, syncCalendars } from './singles.mjs'

const first = {
  url: 'https://gazette.gc.ca/rp-pr/p1/2026/2026-10-24/html/reg1-eng.html',
  title: 'First proposal',
  opens: '2026-10-24',
  deadline: '2026-12-24T04:59:00.000Z',
  updated: '2026-10-24T12:00:00.000Z',
  sequence: 0,
}
const second = { ...first, title: 'Second proposal', url: first.url.replace('reg1', 'reg2') }
function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'gazette-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'deadlines')
}

test('Same-day proposals produce distinct single events with the feed UID and revisions', (t) => {
  const dir = temporary(t)
  const read = (event) => readFileSync(join(dir, calendarName(event)), 'utf8')
  syncCalendars([first, second], dir)
  assert.deepEqual(readdirSync(dir).sort(), ['2026-10-24-reg1.ics', '2026-10-24-reg2.ics'])
  for (const event of [first, second]) assert.equal(read(event), calendar([event]))
  const revision = { ...first, title: 'Extended', deadline: '2027-01-12T04:59:00Z', sequence: 1 }
  assert.equal(calendarName(first), calendarName(revision))
  syncCalendars([revision], dir)
  assert.deepEqual(readdirSync(dir), [calendarName(first)])
  assert.equal(read(first), calendar([revision]))
  syncCalendars([], dir)
  syncCalendars([], dir)
  assert.deepEqual(readdirSync(dir), [])
})

test('Expiry leaves unrelated files, mismatched permalinks and symlinks alone', (t) => {
  const dir = temporary(t)
  syncCalendars([first], dir)
  const keep = ['personal.ics', '2026-10-24-personal.ics', '2026-10-24-reg9.ics', calendarName(second)]
  writeFileSync(join(dir, keep[0]), calendar([first]))
  writeFileSync(join(dir, keep[1]), 'mine')
  writeFileSync(join(dir, keep[2]), calendar([first]))
  symlinkSync(keep[1], join(dir, keep[3]))
  assert.throws(() => syncCalendars([second], dir), /Unrelated/)
  assert.equal(readFileSync(join(dir, calendarName(first)), 'utf8'), calendar([first]))
  syncCalendars([], dir)
  assert.deepEqual(readdirSync(dir).sort(), keep.sort())
  assert.equal(readFileSync(join(dir, calendarName(second)), 'utf8'), 'mine')
})

test('Unexpected Gazette URLs, invalid dates and duplicate events abort the entire batch', (t) => {
  const dir = temporary(t)
  syncCalendars([first], dir)
  for (const url of [
    first.url.replace('gazette.gc.ca', 'gazette.gc.ca.example.org'),
    first.url.replace('/2026/', '/2025/'),
    first.url.replace('reg1', '../other'),
    first.url.replace('reg1', '%2e%2e%2fother'),
    first.url.replace('reg1', 'reg1.ics'),
    first.url + '?q=other',
  ])
    assert.throws(() => syncCalendars([second, { ...first, url }], dir), /Gazette/)
  const opens = '2026-02-30'
  assert.throws(() => calendarName({ opens, url: first.url.replace(first.opens, opens) }), /Gazette/)
  assert.throws(() => syncCalendars([second, { ...first, sequence: -1 }], dir), /sequence/)
  assert.throws(() => syncCalendars([second, second], dir), /Duplicate/)
  assert.deepEqual(readdirSync(dir), [calendarName(first)])
  assert.equal(readFileSync(join(dir, calendarName(first)), 'utf8'), calendar([first]))
})
