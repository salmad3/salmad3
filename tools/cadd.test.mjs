import { test } from 'node:test'
import assert from 'node:assert/strict'
import { caddDailyUrl, parseCadd, savedCadd } from './cadd.mjs'

const url = 'https://drive.google.com/file/d/example_CADD_report/view?usp=sharing'
const link = '<a href="' + url + '"><strong>Daily Reserve Ratio Reports </strong></a>'
const report = `CADD Daily Reserve Ratio Report
Reporting Date: 17.12.2026\u200b
Prepared by: CAD Digital Inc.
Reserve Summary
Total Reserve Assets: $1,000,440.00\u200b
Total CADD Outstanding: 1,000,000.00
Reserve Ratio: [100%]`
function read(text = report, prior, now = '2026-12-19') {
  return parseCadd(text, url, prior, new Date(now))
}

test('the CADD index resolves only the daily issuer report', () => {
  assert.equal(caddDailyUrl('<a href="/other">November 2026 attestation</a>' + link), url)
  for (const input of ['', link + link, link.replace('google.com', 'example.org')])
    assert.throws(() => caddDailyUrl(input))
  assert.equal(savedCadd().observations.at(-1).kind, 'issuer')
})

test('CADD uses the reported balances and date, preserving more precision than a rounded ratio', () => {
  const snapshot = read()
  assert.deepEqual(snapshot.observations, [
    { date: '2026-12-17', supply: 1000000, reserves: 1000440, kind: 'issuer', url },
  ])
  assert.deepEqual(read(report, snapshot), snapshot)
  const corrected = read(report.replace('1,000,440.00', '999,900.00'), snapshot)
  assert.equal(corrected.observations.length, 1)
  assert.equal(corrected.observations[0].reserves, 999900)
  const next = read(report.replace('17.12', '19.12'), corrected)
  assert.deepEqual(
    next.observations.map((r) => r.date),
    ['2026-12-17', '2026-12-19'],
  )
  assert.throws(() => read(report, next))
})

test('CADD rejects inconsistent daily reports and retains a bounded observation history', () => {
  for (const invalid of [
    report.replace('CAD Digital', 'Other Firm'),
    report.replace('17.12.2026', '31.11.2026'),
    report.replace('17.12', '20.12'),
    report.replace('17.12', '02.12'),
    report.replace('1,000,440', '1,000,44'),
    report.replace('100%', '100.00%'),
    report.replace('1,000,440.00', '1,000.00'),
    report.replace('Total CADD Outstanding', 'Other'),
    report + '\nTotal CADD Outstanding: 1,000,000.00',
  ])
    assert.throws(() => read(invalid))

  let snapshot
  for (let i = 0; i < 91; i++) {
    const date = new Date(Date.UTC(2026, 7, 1 + i)).toISOString().slice(0, 10)
    snapshot = read(
      report.replace('17.12.2026', date.split('-').reverse().join('.')),
      snapshot,
      date,
    )
  }
  assert.equal(snapshot.observations.length, 90)
  assert.equal(snapshot.observations[0].date, '2026-08-02')
})
