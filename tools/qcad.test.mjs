import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fetchQcad, savedQcad } from './qcad.mjs'
import { ContractMismatchError } from './token-supply.mjs'

const now = new Date('2026-12-19T04:00:00Z')
function report(date = '2026-12-19') {
  const lastSyncedAt = date + 'T03:55:00.000Z'
  return {
    totalSupply: '320.123456',
    totalFiatReserves: '320.22',
    chains: [
      {
        name: 'Base',
        chain: 'BASE',
        totalSupply: '0',
        link: 'https://basescan.org/token/0xA15705E6fC8b3E08e7253f3758dE1a754baA0761',
        lastSyncedAt,
      },
      {
        name: 'Ethereum',
        chain: 'ETH',
        totalSupply: '300.123456',
        link: 'https://etherscan.io/token/0x3Fa142dD3f384414e05E71Ad0939274EdC82EC0A',
        lastSyncedAt,
      },
      {
        name: 'Arc',
        chain: 'ARC',
        totalSupply: '20',
        link: 'https://explorer.arc.io/token/0xd70C2FA4232e054B373eFAEa98E4138511c2a309',
        lastSyncedAt,
      },
    ],
  }
}

function reply(data) {
  return Response.json(data)
}

test('QCAD keeps the issuer balances distinct and reconciles chain supply to six decimals', async (t) => {
  const data = report()
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://stablecorp.ca/api/reserves')
    assert.equal(options.redirect, 'error')
    return reply(data)
  })
  const first = await fetchQcad(undefined, now)
  assert.deepEqual(first.observations, [
    {
      date: '2026-12-19',
      supply: 320.123456,
      reserves: 320.22,
      chains: { Ethereum: 300.123456, Arc: 20, Base: 0 },
      lastSyncedAt: {
        Ethereum: '2026-12-19T03:55:00.000Z',
        Arc: '2026-12-19T03:55:00.000Z',
        Base: '2026-12-19T03:55:00.000Z',
      },
      kind: 'issuer',
      url: 'https://stablecorp.ca/api/reserves',
    },
  ])
  data.totalFiatReserves = '319.89'
  const revised = await fetchQcad(first, now)
  assert.equal(revised.observations.length, 1)
  assert.equal(revised.observations[0].reserves, 319.89)
  assert.equal(first.observations[0].reserves, 320.22)
  assert.deepEqual(await fetchQcad(revised, now), revised)
  assert.equal(savedQcad().symbol, 'QCAD')
})

test('routine syncs and mirror switches preserve the source of the last meaningful reading', async (t) => {
  const data = report()
  let primary = true
  t.mock.method(globalThis, 'fetch', async (url) =>
    !primary && url === 'https://stablecorp.ca/api/reserves'
      ? new Response(null, { status: 503 })
      : reply(data),
  )
  const first = await fetchQcad(undefined, now)
  for (const row of data.chains) row.lastSyncedAt = '2026-12-19T03:59:00.000Z'
  assert.equal(await fetchQcad(first, now), first)
  primary = false
  assert.equal(await fetchQcad(first, now), first)
  data.chains[1].totalSupply = '299.123456'
  data.chains[2].totalSupply = '21'
  const moved = await fetchQcad(first, now)
  const latest = moved.observations[0]
  assert.equal(latest.chains.Arc, 21)
  assert.equal(latest.lastSyncedAt.Arc, data.chains[2].lastSyncedAt)
  assert.notEqual(latest.url, first.observations[0].url)
  primary = true
  assert.equal(await fetchQcad(moved, now), moved)
})

test('a single older network or conflicting sync cannot replace the snapshot', async (t) => {
  const data = report()
  t.mock.method(globalThis, 'fetch', async () => reply(data))
  const first = await fetchQcad(undefined, now)
  data.totalFiatReserves = '300'
  data.chains[0].lastSyncedAt = '2026-12-19T03:59:00.000Z'
  data.chains[2].lastSyncedAt = '2026-12-19T03:54:59.999Z'
  await assert.rejects(fetchQcad(first, now), /sync moved backwards/)
  data.chains[2].lastSyncedAt = '2026-12-19T03:55:00.000Z'
  data.chains[2].totalSupply = '21'
  data.totalSupply = '321.123456'
  await assert.rejects(fetchQcad(first, now), /Conflicting/)
  assert.equal(first.observations[0].reserves, 320.22)
})

test('QCAD bounds decoded bytes even when the server advertises a small body', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(' '.repeat(65536) + JSON.stringify(report()), {
        headers: { 'Content-Length': '5' },
      }),
  )
  await assert.rejects(fetchQcad(undefined, now), /Oversized QCAD/)
})

test('the issuer’s second feed can recover without filling gaps or rolling dates back', async (t) => {
  let date = '2026-12-17'
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url === 'https://stablecorp.ca/api/reserves') return { ok: false, status: 503 }
    assert.equal(url, 'https://api.sdc.stablecorp.ca/reports/balances?type=unformatted_text')
    return reply(report(date))
  })
  const then = new Date('2026-12-17T04:00:00Z')
  const first = await fetchQcad(undefined, then)
  date = '2026-12-19'
  const second = await fetchQcad(first, now)
  assert.deepEqual(
    second.observations.map((row) => row.date),
    ['2026-12-17', '2026-12-19'],
  )
  date = '2026-12-17'
  await assert.rejects(fetchQcad(second, then), /backwards/)
})

test('QCAD rejects bad quantities, partial or mismatched networks, and stale or future syncs', async (t) => {
  let data
  t.mock.method(globalThis, 'fetch', async () => reply(data))
  for (const change of [
    (r) => r.chains.pop(),
    (r) => (r.chains[0] = r.chains[1]),
    (r) => (r.chains[0].name = 'Other'),
    (r) => (r.chains[1].totalSupply = '300.123455'),
    (r) => (r.chains[2].lastSyncedAt = '2026-12-18T23:59:59.000Z'),
    (r) => (r.totalFiatReserves = null),
    (r) => (r.totalSupply = '320.1234561'),
    (r) => (r.totalFiatReserves = '-320'),
    (r) => (r.totalFiatReserves = 'Infinity'),
    (r) => (r.totalFiatReserves = '1e25'),
  ]) {
    data = report()
    change(data)
    await assert.rejects(fetchQcad(undefined, now), /QCAD/)
  }
  for (const date of ['2026-12-17', '2026-12-20', '2026-11-31']) {
    data = report(date)
    await assert.rejects(fetchQcad(undefined, now), /sync/)
  }
})

test('a changed QCAD contract set must stop before falling back to a lagging mirror', async (t) => {
  let data
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(url)
    return reply(url === 'https://stablecorp.ca/api/reserves' ? data : report())
  })
  for (const change of [
    (r) => {
      r.chains[0].link = r.chains[0].link.slice(0, -1) + '2'
    },
    (r) => {
      r.chains[1].link = r.chains[2].link
    },
    (r) => r.chains.shift(),
    (r) =>
      r.chains.push({
        ...r.chains[0],
        name: 'New network',
        chain: 'NEW',
        link: 'https://example.org/token/1234',
      }),
  ]) {
    calls.length = 0
    data = report()
    change(data)
    await assert.rejects(fetchQcad(undefined, now), ContractMismatchError)
    assert.deepEqual(calls, ['https://stablecorp.ca/api/reserves'])
  }
})

test('QCAD never uses untrusted explorer origins as evidence or request destinations', async (t) => {
  let data
  const calls = new Set()
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.add(url)
    return reply(data)
  })
  for (const origin of [
    'http://basescan.org',
    'https://basescan.org.invalid',
    'https://user@basescan.org',
    'https://basescan.org:8123',
  ]) {
    data = report()
    data.chains[0].link = data.chains[0].link.replace('https://basescan.org', origin)
    await assert.rejects(fetchQcad(undefined, now), /Unreadable QCAD/)
  }
  assert.deepEqual(
    [...calls],
    [
      'https://stablecorp.ca/api/reserves',
      'https://api.sdc.stablecorp.ca/reports/balances?type=unformatted_text',
    ],
  )
})
