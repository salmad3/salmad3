import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stageGenerated } from './stage.mjs'
import { refreshSources } from './update.mjs'
import { calendar } from './calendar.mjs'
import { calendarName, syncCalendars } from './singles.mjs'

const proposal = (slug) => ({
  url: 'https://gazette.gc.ca/rp-pr/p1/2026/2026-11-14/html/' + slug + '-eng.html',
  title: 'Public consultation ' + slug,
  opens: '2026-11-14',
  deadline: '2026-12-24T04:59:00.000Z',
  updated: '2026-12-19T05:00:00.000Z',
  sequence: 0,
})
const original = { asOf: '2026-12-19', events: [proposal('reg1')] }
const rates = [['2026-12-17', 275, 275]]
const fail = async () => {
  throw Error('Offline')
}

test('each successful source updates independently of a failed one', async () => {
  const now = new Date('2026-12-20T16:00:00Z')
  const newRates = [['2026-12-18', 275, 275]]
  const newDocket = { ...original, asOf: '2026-12-20' }
  const first = await refreshSources(rates, original, { rates: fail, notices: async () => newDocket, now })
  assert.equal(first.rows, rates)
  assert.equal(first.data, newDocket)
  assert.equal(first.warnings.length, 1)
  const second = await refreshSources(rates, original, { rates: async () => newRates, notices: fail, now })
  assert.equal(second.rows, newRates)
  assert.equal(second.data, original)
  assert.equal(second.warnings.length, 1)
})

test('a full outage surfaces an error unless a verified deadline must be removed', async () => {
  const offline = { rates: fail, notices: fail }
  await assert.rejects(
    refreshSources(rates, original, {
      ...offline,
      now: new Date('2026-12-24T04:58:59Z'),
    }),
    /Neither public source/,
  )
  const result = await refreshSources(rates, original, {
    ...offline,
    now: new Date(original.events[0].deadline),
  })
  assert.equal(result.warnings.length, 2)
  assert.equal(result.rows, rates)
  assert.equal(result.data.asOf, original.asOf)
  assert.equal(result.data.expiredOffline, true)
  assert.deepEqual(result.data.events, [])
})

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'profile-refresh-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'core.autocrlf=false',
        '-c',
        'commit.gpgsign=false',
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        ...args,
      ],
      { cwd: root, encoding: 'utf8' },
    )
  const write = (name, value) => writeFileSync(join(root, name), value)
  const profile = (id, prose = 'Personal text') =>
    write(
      'README.md',
      prose +
        '\n<!-- profile:start -->\n<picture><source srcset="assets/' +
        id +
        '.svg">' +
        '<img src="assets/main.svg"></picture>\n<!-- profile:end -->\nMore prose\n',
    )
  const docket = (data) => {
    write('data/docket.json', JSON.stringify(data))
    write('data/docket.ics', calendar(data.events))
    syncCalendars(data.events, join(root, 'data/deadlines'))
  }
  mkdirSync(join(root, 'assets'))
  mkdirSync(join(root, 'data'))
  for (const path of [
    'assets/main.svg',
    'assets/old.svg',
    'assets/personal.svg',
    'data/overnight.csv',
    'data/overnight-20.csv',
    'data/overnight-60.csv',
  ])
    write(path, 'same\n')
  profile('old')
  docket(original)
  git('init', '-q')
  git('add', '.')
  git('commit', '-qm', 'Initial snapshot')
  const staged = () =>
    git('diff', '--cached', '--name-status', '--no-renames').trim().split('\n').filter(Boolean)
  return { root, write, git, staged, profile, docket }
}

test('an unchanged refresh stages nothing, including unrelated working files', (t) => {
  const f = fixture(t)
  f.write('assets/personal.svg', 'edited')
  f.write('assets/other.svg', 'untracked')
  f.write('data/deadlines/personal.ics', 'unrelated')
  stageGenerated(f.root)
  assert.deepEqual(f.staged(), [])
})

test('a proposal rollover stages its new graphic and calendar and retires the previous ones', (t) => {
  const f = fixture(t)
  const next = proposal('reg2')
  f.profile('new')
  f.write('assets/new.svg', 'replacement')
  f.write('assets/main.svg', 'updated')
  f.write('assets/personal.svg', 'edited')
  f.write('data/overnight-60.csv', 'updated')
  f.docket({ asOf: '2026-12-20', events: [next] })
  stageGenerated(f.root)
  assert.deepEqual(
    f.staged().sort(),
    [
      'M\tREADME.md',
      'M\tassets/main.svg',
      'D\tassets/old.svg',
      'A\tassets/new.svg',
      'M\tdata/overnight-60.csv',
      'M\tdata/docket.json',
      'M\tdata/docket.ics',
      'D\tdata/deadlines/' + calendarName(original.events[0]),
      'A\tdata/deadlines/' + calendarName(next),
    ].sort(),
  )
  f.git('commit', '-qm', 'Rollover')
  stageGenerated(f.root)
  assert.deepEqual(f.staged(), [])
})

test('staging stops if prose changed, a chart is missing or unrelated files were staged', (t) => {
  const f = fixture(t)
  f.profile('old', 'New prose')
  assert.throws(() => stageGenerated(f.root), /Profile prose/)
  f.profile('missing')
  assert.throws(() => stageGenerated(f.root), /missing.svg/)
  assert.deepEqual(f.staged(), [])
  f.profile('old')
  f.write('assets/personal.svg', 'unrelated')
  f.git('add', 'assets/personal.svg')
  assert.throws(() => stageGenerated(f.root), /Unexpected staged/)
})
