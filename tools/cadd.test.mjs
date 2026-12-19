import { test } from 'node:test'
import assert from 'node:assert/strict'
import { caddDailyUrl, parseCadd, savedCadd, checkCaddContracts, fetchCadd } from './cadd.mjs'
import { ContractMismatchError } from './token-supply.mjs'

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

// Fixed fixtures independent of the monitor's allowlist, including the
// identical token address on two chains and the case-sensitive Solana mint.
const evm = '0x16F93eBC5320C89EfC8701577efe49d14A276a06'
const mint = 'Az9eyxEaiZD9AX4j5nP19Cm79eyfNriTuddMSQmLNEBm'
const records = [
  ['ETH', 18, evm, 'https://etherscan.io/token/'],
  ['BASE', 18, evm, 'https://basescan.org/token/'],
  [
    'Tempo',
    6,
    '0x20c000000000000000000000D65B4808c85DbB81',
    'https://explore.tempo.xyz/address/',
    '?tab=token',
  ],
  ['Solana', 6, mint, 'https://explorer.solana.com/address/'],
  [
    'Arc',
    18,
    '0x24Bf8ae7B8E073d766A3509C25b45a6Ad30e9046',
    'https://explorer.arc.io/token/',
    '?tab=index',
  ],
]
function listing(rows = records) {
  const items = rows.map(
    ([, , id, base, suffix = '']) => '<li><a href="' + base + id + suffix + '">View</a></li>',
  )
  const details = rows.map(([name, decimals, id, base, suffix = '']) => {
    const href = (id === evm ? base.replace('/token/', '/address/') : base) + id + suffix
    return (
      '<p><strong>Network: ' +
      name +
      '</strong><br>Ticker: CADD<br>Decimals: ' +
      decimals +
      '<br>Contract address: ' +
      id +
      '<br>Explorer link: <a href="' +
      href +
      '">Open contract</a></p>'
    )
  })
  return (
    '<ul><li><a href="/other">Other</a></li></ul><ul>' +
    items.reverse().join('') +
    '</ul>' +
    details.join('')
  )
}

test('both CADD listings must agree with the signed-off networks, addresses and decimals', () => {
  const html = listing()
  assert.doesNotThrow(() => checkCaddContracts(html.replaceAll(evm, evm.toLowerCase())))
  for (const changed of [
    html.replace('Contract address: ' + evm, 'Contract address: ' + evm.slice(0, -1) + '7'),
    html.replace(mint, mint.toLowerCase()),
    html.replace('Decimals: 18', 'Decimals: 6'),
    html.replace('Network: ETH', 'Network: BASE'),
    html.replace('Ticker: CADD', 'Ticker: USDC'),
    html.replace('etherscan.io', 'basescan.org'),
    listing(records.slice(1)),
    listing([...records, records[1]]),
    listing([...records, ['Extra', 6, evm, 'https://example.org/token/']]),
    html.replace(/<li><a href="https:[^<]+<\/a><\/li>/, ''),
  ])
    assert.throws(() => checkCaddContracts(changed), ContractMismatchError)
})

test('unavailable or malformed listings are distinct from confirmed CADD contract changes', async (t) => {
  const html = listing()
  for (const invalid of [
    '',
    html.slice(0, html.lastIndexOf('<p>')),
    html.replace('Decimals: 18', 'Decimals: 18.5'),
    html.replace('etherscan.io', 'etherscan.io.invalid'),
    html.replace('Decimals: 18', ''),
    html.replace('https://basescan.org', 'http://basescan.org'),
  ]) {
    assert.throws(
      () => checkCaddContracts(invalid),
      (e) => !(e instanceof ContractMismatchError) && /Unreadable CADD/.test(e.message),
    )
  }
  const requests = []
  let response = new Response(null, { status: 503 })
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    requests.push(url)
    assert.equal(opts.redirect, 'error')
    return response
  })
  await assert.rejects(fetchCadd(), /unavailable/)
  response = new Response(listing(records.slice(1)))
  await assert.rejects(fetchCadd(), ContractMismatchError)
  assert.deepEqual(requests, Array(2).fill('https://tetradg.com/legal/supported-blockchains'))
})
