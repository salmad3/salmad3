import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fetchSupply, savedSupply } from './token-supply.mjs'

const start = Date.parse('2026-12-19T19:30:00Z')
const evmId = {
  'ethereum-rpc.publicnode.com': 1,
  'mainnet.base.org': 8453,
  'rpc.mainnet.arc.io': 5042,
  'rpc.tempo.xyz': 4217,
}
const word = (n) => BigInt(n).toString(16).padStart(64, '0')
const hex = (n) => '0x' + n.toString(16)

// Deliberately use different scales, contracts and block heights for each RPC.
function fixture({ now = start, offset = 0, extra = 0n, fault = '' } = {}) {
  const timestamp = Math.floor(now / 1000)
  const request = async (url, opts) => {
    const { method, params, id, jsonrpc } = JSON.parse(opts.body)
    const chain = evmId[new URL(url).hostname]
    const block = chain + 1000 + offset
    const send = (result) => Response.json({ jsonrpc, id, result })
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.credentials, 'omit')
    if (!chain) {
      assert.equal(url, 'https://api.mainnet-beta.solana.com')
      if (method === 'getGenesisHash') return send('5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')
      if (method === 'getTokenSupply') {
        assert.deepEqual(params, [
          'Az9eyxEaiZD9AX4j5nP19Cm79eyfNriTuddMSQmLNEBm',
          { commitment: 'finalized' },
        ])
        return send({
          context: { slot: 7500 + offset },
          value: { decimals: 6, amount: fault === 'mint' ? '12.5' : '56000001' },
        })
      }
      assert.equal(method, 'getBlockTime')
      assert.deepEqual(params, [7500 + offset])
      return send(timestamp)
    }
    if (method === 'eth_chainId') return send(hex(fault === 'chain' && chain === 1 ? 5 : chain))
    if (method === 'eth_getBlockByNumber') {
      assert.deepEqual(params, ['finalized', false])
      return send({
        number: hex(block),
        timestamp: hex(timestamp - (fault === 'stale' && chain === 5042 ? 3600 : 5)),
      })
    }
    assert.equal(method, 'eth_call')
    const [{ to, data }, height] = params
    assert.equal(height, hex(block))
    const qcad = /^0x(3fa142|a15705|d70c2f)/.test(to)
    const decimals = qcad || chain === 4217 ? 6 : 18
    const ticker = qcad && fault !== 'ticker' ? '51434144' : '43414444'
    if (data === '0x95d89b41') return send('0x' + word(32) + word(4) + ticker.padEnd(64, '0'))
    if (data === '0x313ce567') return send('0x' + word(fault === 'scale' ? 8 : decimals))
    assert.equal(data, '0x18160ddd')
    if (fault === 'amount') return send('0x01')
    if (qcad) return send('0x' + word(chain === 8453 ? 0 : 1000000))
    const units = chain === 1 ? 12000000000499999999999n + extra : 10n ** BigInt(decimals)
    return send('0x' + word(units))
  }
  return { request, now }
}

test('the saved snapshot includes all five networks and both issuer-defined sets', () => {
  const { networks } = savedSupply()
  assert.deepEqual(
    networks.map((n) => n.name),
    ['Ethereum', 'Base', 'Arc', 'Tempo', 'Solana'],
  )
  assert.deepEqual(
    networks.filter((n) => 'QCAD' in n).map((n) => n.name),
    ['Ethereum', 'Base', 'Arc'],
  )
  assert.equal(networks.filter((n) => 'CADD' in n).length, 5)
})

test('finalized reads preserve native integer precision and omit unsupported tokens', async () => {
  const first = await fetchSupply(null, fixture())
  const [eth, base, , , sol] = first.networks
  assert.equal(eth.raw.CADD, '12000000000499999999999')
  assert.equal(eth.CADD, 12000)
  assert.equal(base.QCAD, 0)
  assert.equal('QCAD' in sol, false)
  assert.equal(sol.CADD, 56.000001)
  const next = await fetchSupply(first, fixture({ offset: 1, extra: 1n }))
  assert.equal(next.networks[0].CADD, 12000.000001)
  const precise = await fetchSupply(first, fixture({ offset: 2, extra: -1n }))
  assert.equal(precise.networks[0].CADD, eth.CADD)
  assert.notEqual(precise.networks[0].raw.CADD, eth.raw.CADD)
})

test('unchanged intraday observations keep the original blocks and UTC timestamp', async () => {
  const prior = await fetchSupply(null, fixture())
  assert.equal(await fetchSupply(prior, fixture({ now: start + 3600000, offset: 7 })), prior)
  const next = await fetchSupply(prior, fixture({ now: start + 86400000, offset: 101 }))
  assert.equal(next.date, '2026-12-20')
  assert.notEqual(next.checkedAt, prior.checkedAt)
  await assert.rejects(fetchSupply(prior, fixture({ offset: -1 })), /block regressed/)
  await assert.rejects(fetchSupply(prior, fixture({ extra: 1n })), /conflicting reads/)
})

test('one stale or invalid RPC invalidates the entire supply pair', async () => {
  for (const fault of ['chain', 'ticker', 'scale', 'mint', 'stale', 'amount'])
    await assert.rejects(fetchSupply(null, fixture({ fault })), /Stablecoin supply/)
})

test('transient errors are retried once without refreshing the other chains twice', async () => {
  const { request, now } = fixture()
  let attempts = 0
  const retry = (url, opts) => {
    if (
      url === 'https://api.mainnet-beta.solana.com' &&
      JSON.parse(opts.body).method === 'getTokenSupply' &&
      ++attempts === 1
    )
      return new Response('', { status: 503 })
    return request(url, opts)
  }
  const data = await fetchSupply(null, { request: retry, now })
  assert.equal(attempts, 2)
  assert.equal(data.networks.length, 5)
})
