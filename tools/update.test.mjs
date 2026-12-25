import {
  ListingError,
  snapshot as euSnapshot,
  calendarName as euName,
  calendar as euCalendar,
  syncCalendars as syncEU,
} from './eu-docket.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stageGenerated } from './stage.mjs'
import { refreshReport, refreshSources } from './update.mjs'
import { authorURL } from './writing.mjs'
import { calendar } from './calendar.mjs'
import { calendarName, syncCalendars } from './singles.mjs'
import {
  snapshot as usSnapshot,
  calendar as usCalendar,
  syncCalendars as syncUS,
} from './us-docket.mjs'

const proposal = (slug) => ({
  url: 'https://gazette.gc.ca/rp-pr/p1/2026/2026-11-14/html/' + slug + '-eng.html',
  title: 'Public consultation ' + slug,
  opens: '2026-11-14',
  deadline: '2026-12-24T04:59:00.000Z',
  updated: '2026-12-19T05:00:00.000Z',
  sequence: 0,
})
const original = { asOf: '2026-12-19', events: [proposal('reg1')] }
function usProposal(id) {
  return usSnapshot(
    [
      {
        document_number: id,
        type: 'Proposed Rule',
        title: 'Test proposal ' + id,
        publication_date: '2026-12-16',
        comments_close_on: '2026-12-21',
        agencies: [{ slug: 'securities-and-exchange-commission' }],
        regulation_id_numbers: [],
        citation: '91 FR 12345',
        pdf_url: 'https://www.govinfo.gov/content/pkg/FR-2026-12-16/pdf/' + id + '.pdf',
      },
    ],
    new Date('2026-12-19T12:00:00Z'),
  )
}
const article = {
  date: '2026-12-17',
  title: 'Trading API',
  url: 'https://alpaca.markets/learn/trading-api',
}
const euRecord = (agency, id) => ({
  agency,
  title: 'Consultation on ' + id,
  opens: '2026-12-17',
  closes: '2027-01-02',
  url:
    (agency === 'EBA'
      ? 'https://www.eba.europa.eu/publications-and-media/events/'
      : 'https://www.esma.europa.eu/press-news/consultations/') + id,
})
const euProposal = (id) =>
  euSnapshot([euRecord('EBA', id), euRecord('ESMA', 'clearing')], new Date('2026-12-19T12:00Z'))
const euRefresh = (agency) =>
  euSnapshot(
    [euRecord(agency, 'markets')],
    new Date('2026-12-20T12:00Z'),
    prior.euData,
    [agency],
  )
const issuer = (symbol, date) => ({ symbol, observations: [{ date }] })
const chainSnapshot = (date) => ({ date, checkedAt: date + 'T18:00:00.000Z' })
const prior = {
  euData: euProposal('prudential'),
  euRows: [['2026-12-17', 250, 244.3]],
  rows: [['2026-12-17', 275, 275]],
  data: original,
  fedRows: [['2026-12-17', 412.5, 414]],
  usData: usProposal('2026-12345'),
  writing: { source: authorURL, articles: [article] },
  qcad: issuer('QCAD', '2026-12-18'),
  cadd: issuer('CADD', '2026-12-17'),
  supply: chainSnapshot('2026-12-19'),
}
const fail = async () => {
  throw Error('Offline')
}
const offline = {
  rates: fail,
  notices: fail,
  fedRates: fail,
  usNotices: fail,
  euRates: fail,
  eba: fail,
  esma: fail,
  articles: fail,
  qcad: fail,
  cadd: fail,
  supply: fail,
}

test('every combination of available sources updates only those sources', async () => {
  const refreshed = {
    eba: euRefresh('EBA'),
    esma: euRefresh('ESMA'),
    euRows: [['2026-12-18', 250, 244.4]],
    rows: [['2026-12-18', 275, 274]],
    data: { ...original, asOf: '2026-12-20' },
    fedRows: [['2026-12-18', 412.5, 413]],
    usData: usProposal('2026-12346'),
    writing: { source: authorURL, articles: [{ ...article, title: 'Revised title' }] },
    qcad: issuer('QCAD', '2026-12-20'),
    cadd: issuer('CADD', '2026-12-19'),
    supply: chainSnapshot('2026-12-20'),
  }
  const sources = [
    ['rates', 'rows'],
    ['notices', 'data'],
    ['fedRates', 'fedRows'],
    ['usNotices', 'usData'],
    ['euRates', 'euRows'],
    ['eba', 'eba'],
    ['esma', 'esma'],
    ['articles', 'writing'],
    ['qcad', 'qcad'],
    ['cadd', 'cadd'],
    ['supply', 'supply'],
  ]
  for (let mask = 1; mask < 2 ** sources.length; mask++) {
    const methods = { ...offline, now: new Date('2026-12-20T16:00:00Z') }
    const expected = { ...prior }
    let failures = sources.length
    for (const [i, [method, field]] of sources.entries()) {
      if (!(mask & (1 << i))) continue
      methods[method] = async () => refreshed[field]
      expected[field] = refreshed[field]
      failures--
    }
    const snapshot = await refreshSources(prior, methods)
    const { warnings, ...actual } = snapshot
    const { eba, esma, ...rest } = expected
    const { euData, ...others } = actual
    const { euData: saved, ...fixed } = rest
    assert.deepEqual(others, fixed)
    for (const [agency, latest] of [
      ['EBA', eba],
      ['ESMA', esma],
    ]) {
      const own = (docket) => docket.events.filter((e) => e.agency === agency)
      assert.deepEqual(own(euData), own(latest ?? saved))
      assert.equal(euData.checked[agency], latest ? '2026-12-20' : '2026-12-19')
    }
    assert.equal(euData.asOf, eba && esma ? '2026-12-20' : '2026-12-19')
    assert.equal(warnings.length, failures)
    for (const key of ['qcad', 'cadd', 'supply']) assert.equal(snapshot[key], expected[key])
    const report = refreshReport(snapshot)
    for (const [field, name, date] of [
      ['qcad', 'QCAD issuer', expected.qcad.observations.at(-1).date],
      ['cadd', 'CADD issuer', expected.cadd.observations.at(-1).date],
      ['supply', 'On-chain supply', expected.supply.date],
    ]) {
      const kept = expected[field] === prior[field]
      assert.ok(
        report.includes(
          '| ' + name + ' | ' + date + ' | ' + (kept ? 'Saved data' : 'Verified') + ' |',
        ),
      )
      if (kept) assert.ok(warnings.find(({ source }) => source === name)?.message.includes(date))
    }
    assert.equal(report.match(/Saved data/g)?.length ?? 0, failures)
    assert.equal(report.match(/Verified/g)?.length ?? 0, sources.length - failures)
    assert.equal(
      warnings.some(({ message }) => message.startsWith('Alpaca unavailable')),
      expected.writing === prior.writing,
    )
    assert.equal(
      report.includes('| Alpaca | ' + article.date + ' | Saved data |'),
      expected.writing === prior.writing,
    )
  }
})

test('a total outage can still retire U.S. calendar days and Canadian cutoff times', async () => {
  const run = (snapshot, timestamp) =>
    refreshSources(snapshot, { ...offline, now: new Date(timestamp) })
  await assert.rejects(run(prior, '2026-12-22T04:59:59Z'), /No public source/)
  const first = await run(prior, '2026-12-22T05:00:00Z')
  assert.equal(first.warnings.length, 11)
  assert.equal(first.usData.asOf, prior.usData.asOf)
  assert.equal(first.usData.expiredOffline, true)
  assert.deepEqual(first.usData.events, [])
  assert.equal(first.data, original)
  await assert.rejects(run(first, '2026-12-24T04:58:59Z'), /No public source/)
  const result = await run(first, original.events[0].deadline)
  assert.equal(result.warnings.length, 11)
  assert.equal(result.qcad, prior.qcad)
  assert.equal(result.cadd, prior.cadd)
  assert.equal(result.supply, prior.supply)
  assert.equal(result.writing, prior.writing)
  assert.equal(result.rows, prior.rows)
  assert.equal(result.fedRows, prior.fedRows)
  assert.equal(result.data.asOf, original.asOf)
  assert.equal(result.data.expiredOffline, true)
  assert.deepEqual(result.data.events, [])
  const afterBrussels = await run(result, '2027-01-02T23:00:00Z')
  assert.equal(afterBrussels.euData.expiredOffline, true)
  assert.equal(afterBrussels.euData.asOf, prior.euData.asOf)
  assert.deepEqual(afterBrussels.euData.events, [])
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
  const usDocket = (data) => {
    write('data/us-docket.json', JSON.stringify(data))
    write('data/us-docket.ics', usCalendar(data.events))
    syncUS(data.events, join(root, 'data/us-deadlines'))
  }
  const euDocket = (data) => {
    write('data/eu-docket.json', JSON.stringify(data))
    write('data/eu-docket.ics', euCalendar(data.events))
    syncEU(data.events, join(root, 'data/eu-deadlines'))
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
    'data/effr.csv',
    'data/effr-60.csv',
    'data/estr.csv',
    'data/estr-60.csv',
  ])
    write(path, 'same\n')
  profile('old')
  write('data/writing.json', JSON.stringify(prior.writing))
  write('data/qcad.json', JSON.stringify(prior.qcad))
  write('data/cadd.json', JSON.stringify(prior.cadd))
  write('data/stablecoins.md', 'old')
  write('data/token-supply.json', JSON.stringify(prior.supply))
  docket(original)
  usDocket(prior.usData)
  euDocket(prior.euData)
  git('init', '-q')
  git('add', '.')
  git('commit', '-qm', 'Initial snapshot')
  const staged = () =>
    git('diff', '--cached', '--name-status', '--no-renames').trim().split('\n').filter(Boolean)
  return { root, write, git, staged, profile, docket, usDocket, euDocket }
}

test('an unchanged refresh stages nothing, including unrelated working files', (t) => {
  const f = fixture(t)
  f.write('assets/personal.svg', 'edited')
  f.write('assets/other.svg', 'untracked')
  f.write('data/deadlines/personal.ics', 'unrelated')
  f.write('data/us-deadlines/personal.ics', 'unrelated')
  stageGenerated(f.root)
  assert.deepEqual(f.staged(), [])
})

test('stablecoin refreshes stage only published snapshots and referenced graphics', (t) => {
  const f = fixture(t)
  f.profile('stablecoins-738')
  f.write('assets/stablecoins-738.svg', 'new')
  f.write('assets/stablecoins-draft.svg', 'unrelated')
  f.write('data/cadd.pdf', 'unrelated')
  f.write('data/cadd.json', JSON.stringify(issuer('CADD', '2026-12-19')))
  f.write('data/qcad.json', JSON.stringify(issuer('QCAD', '2026-12-20')))
  f.write('data/stablecoins.md', 'new')
  f.write('data/token-supply.json', JSON.stringify(chainSnapshot('2026-12-20')))
  stageGenerated(f.root)
  assert.deepEqual(f.staged().sort(), [
    'A\tassets/stablecoins-738.svg',
    'D\tassets/old.svg',
    'M\tREADME.md',
    'M\tdata/cadd.json',
    'M\tdata/qcad.json',
    'M\tdata/stablecoins.md',
    'M\tdata/token-supply.json',
  ])
})

test('an article update stages only its snapshot and referenced assets', (t) => {
  const f = fixture(t)
  f.profile('writing-dark')
  f.write('assets/writing-dark.svg', 'new')
  f.write('assets/writing-draft.svg', 'unrelated')
  f.write(
    'data/writing.json',
    JSON.stringify({ source: authorURL, articles: [{ ...article, title: 'Revised title' }] }),
  )
  stageGenerated(f.root)
  assert.deepEqual(f.staged().sort(), [
    'A\tassets/writing-dark.svg',
    'D\tassets/old.svg',
    'M\tREADME.md',
    'M\tdata/writing.json',
  ])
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

test('U.S. source updates stage no unrelated files or Canadian data', (t) => {
  const f = fixture(t)
  f.write('data/effr.csv', 'updated')
  f.write('data/effr-60.csv', 'updated')
  f.write('data/us-deadlines/personal.ics', 'unrelated')
  f.usDocket(usProposal('2026-12346'))
  stageGenerated(f.root)
  assert.deepEqual(
    f.staged().sort(),
    [
      'M\tdata/effr.csv',
      'M\tdata/effr-60.csv',
      'M\tdata/us-docket.json',
      'M\tdata/us-docket.ics',
      'D\tdata/us-deadlines/2026-12345.ics',
      'A\tdata/us-deadlines/2026-12346.ics',
    ].sort(),
  )
  f.git('commit', '-qm', 'U.S. rollover')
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

test('EU updates stage only the relevant observations, listings and calendars', (t) => {
  const f = fixture(t)
  const next = euProposal('markets')
  f.write('data/estr.csv', 'updated')
  f.write('data/estr-60.csv', 'updated')
  f.write('data/eu-deadlines/unrelated.ics', 'unrelated')
  f.euDocket(next)
  stageGenerated(f.root)
  assert.deepEqual(
    f.staged().sort(),
    [
      'M\tdata/estr.csv',
      'M\tdata/estr-60.csv',
      'M\tdata/eu-docket.json',
      'M\tdata/eu-docket.ics',
      'D\tdata/eu-deadlines/' + euName(prior.euData.events[0]),
      'A\tdata/eu-deadlines/' + euName(next.events[0]),
    ].sort(),
  )
  f.git('commit', '-qm', 'EU rollover')
  stageGenerated(f.root)
  assert.deepEqual(f.staged(), [])
})

test('the report distinguishes report age from fetch time and does not echo untrusted errors', async () => {
  const next = await refreshSources(prior, {
    ...offline,
    now: new Date('2026-12-19T23:23:00Z'),
    rates: async () => prior.rows,
    cadd: async () => {
      throw Object.assign(Error('unsafe\n::error::injected'), { code: 'ENOENT', path: 'pdftotext' })
    },
  })
  const report = refreshReport(next, new Date('2026-12-19T23:23:00Z'))
  assert.match(report, /CADD report is 2 calendar days old/)
  assert.match(report, /missing PDF reader/)
  assert.match(report, /2026-12-19 18:00 UTC/)
  assert.doesNotMatch(report, /injected|unsafe/)
})

test('a rejected EU listing names the authority and the failed check', async () => {
  const next = await refreshSources(prior, {
    ...offline,
    now: new Date('2026-12-20T12:00Z'),
    eba: async () => euRefresh('EBA'),
    esma: async () => {
      throw new ListingError('ESMA partial results')
    },
  })
  const report = refreshReport(next)
  assert.match(report, /\| EBA \| 2026-12-20 \| Verified \|/)
  assert.match(report, /\| ESMA \| 2026-12-19 \| Saved data \|/)
  assert.match(report, /ESMA unavailable \(failed check: ESMA partial results\)/)
  assert.match(report, /Keeping unexpired entries from 2026-12-19/)
})

test('a changed issuer contract set blocks publication of old-set totals only on confirmed drift', async () => {
  const { ContractMismatchError } = await import('./token-supply.mjs')
  for (const field of ['qcad', 'cadd']) {
    const current = chainSnapshot('2026-12-20')
    const methods = {
      ...offline,
      now: new Date('2026-12-19T23:23:00Z'),
      rates: async () => prior.rows,
      supply: async () => current,
    }
    const outage = await refreshSources(prior, methods)
    assert.equal(outage.supply, current)
    const result = await refreshSources(prior, {
      ...methods,
      [field]: async () => {
        throw new ContractMismatchError('changed address')
      },
    })
    assert.equal(result.supply, prior.supply)
    assert.equal(result[field], prior[field])
    assert.equal(result.warnings.filter((w) => w.source === 'On-chain supply').length, 1)
    assert.match(refreshReport(result), /issuer contract list changed/i)
  }
})
