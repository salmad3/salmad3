import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'

// Issuer-listed contracts only. These are native token supplies, not dollar
// balances, attestations or estimates of Canadian ownership.
// https://stablecorp.ca/transparency (Ethereum, Base and Arc)
// https://tetradg.com/legal/supported-blockchains (all five networks)
// Entries are [contract or mint, decimals]. A new chain requires manual review.
const cadd = ['0x16f93ebc5320c89efc8701577efe49d14a276a06', 18]
const chains = [
  {
    name: 'Ethereum',
    url: 'https://ethereum-rpc.publicnode.com',
    id: 1,
    tokens: { QCAD: ['0x3fa142dd3f384414e05e71ad0939274edc82ec0a', 6], CADD: cadd },
  },
  {
    name: 'Base',
    url: 'https://mainnet.base.org',
    id: 8453,
    tokens: { QCAD: ['0xa15705e6fc8b3e08e7253f3758de1a754baa0761', 6], CADD: cadd },
  },
  {
    name: 'Arc',
    url: 'https://rpc.mainnet.arc.io',
    id: 5042,
    tokens: {
      QCAD: ['0xd70c2fa4232e054b373efaea98e4138511c2a309', 6],
      CADD: ['0x24bf8ae7b8e073d766a3509c25b45a6ad30e9046', 18],
    },
  },
  {
    name: 'Tempo',
    url: 'https://rpc.tempo.xyz',
    id: 4217,
    tokens: { CADD: ['0x20c000000000000000000000d65b4808c85dbb81', 6] },
  },
  {
    name: 'Solana',
    url: 'https://api.mainnet-beta.solana.com',
    id: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
    tokens: { CADD: ['Az9eyxEaiZD9AX4j5nP19Cm79eyfNriTuddMSQmLNEBm', 6] },
  },
]

function check(ok, reason) {
  if (!ok) throw Error('Stablecoin supply: ' + reason)
}

// Preserve original integer units. Round only the display value to six places.
function amount(raw, decimals) {
  check(typeof raw === 'string' && /^(0|[1-9]\d{0,77})$/.test(raw), 'invalid integer')
  const scale = 10n ** BigInt(decimals - 6)
  const micros = (BigInt(raw) + scale / 2n) / scale
  check(micros <= BigInt(Number.MAX_SAFE_INTEGER), 'amount out of range')
  return Number(micros) / 1e6
}

function validate(snapshot) {
  const { checkedAt, date, networks } = snapshot
  check(
    new Date(checkedAt).toISOString() === checkedAt && checkedAt.slice(0, 10) === date,
    'invalid date',
  )
  check(networks.length === chains.length, 'missing network')
  for (const [i, { name, tokens }] of chains.entries()) {
    const row = networks[i]
    check(row.name === name && Number.isSafeInteger(row.block) && row.block > 0, 'invalid block')
    // Ethereum and Base finality commonly lag the head by 15–20 minutes.
    const age = Date.parse(checkedAt) / 1000 - row.timestamp
    check(Number.isSafeInteger(row.timestamp) && age >= -60 && age <= 2400, 'stale ' + name)
    for (const symbol of ['QCAD', 'CADD']) {
      if (!tokens[symbol]) {
        check(!(symbol in row) && !(symbol in row.raw), 'unsupported contract')
        continue
      }
      check(row[symbol] === amount(row.raw[symbol], tokens[symbol][1]), 'incorrect token amount')
    }
  }
  for (const symbol of ['QCAD', 'CADD'])
    check(
      networks.some((row) => row[symbol] > 0),
      'empty ' + symbol,
    )
  return snapshot
}

export function savedSupply() {
  return validate(
    JSON.parse(readFileSync(new URL('../data/token-supply.json', import.meta.url), 'utf8')),
  )
}

// Cap the decoded body as public RPCs may use compression or chunked encoding.
async function readReply(res) {
  const chunks = []
  let length = 0
  for await (const chunk of res.body) {
    length += chunk.length
    check(length <= 1048576, 'oversized response')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function client(url, request, signal) {
  return async (method, params = []) => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await request(url, {
          method: 'POST',
          body,
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
          credentials: 'omit',
          redirect: 'error',
          cache: 'no-store',
        })
        if (!res.ok) {
          await res.body?.cancel()
          throw Error('Stablecoin supply: HTTP ' + res.status)
        }
        const reply = await readReply(res)
        check(
          reply.jsonrpc === '2.0' && reply.id === 1 && !reply.error && reply.result != null,
          'invalid ' + method,
        )
        return reply.result
      } catch (error) {
        if (attempt || signal.aborted) throw error
        await delay(850, undefined, { signal })
      }
    }
  }
}

function hex(value, word = false) {
  const format = word ? /^0x[0-9a-f]{64}$/i : /^0x[0-9a-f]{1,16}$/i
  check(typeof value === 'string' && format.test(value), 'malformed RPC value')
  return BigInt(value)
}

async function readChain({ name, url, id, tokens }, request, signal) {
  const rpc = client(url, request, signal)
  if (name === 'Solana') {
    check((await rpc('getGenesisHash')) === id, 'wrong Solana network')
    const [mint, decimals] = tokens.CADD
    const { context, value } = await rpc('getTokenSupply', [mint, { commitment: 'finalized' }])
    check(value.decimals === decimals && Number.isSafeInteger(context.slot), 'invalid mint')
    const timestamp = await rpc('getBlockTime', [context.slot])
    return {
      name,
      block: context.slot,
      timestamp,
      CADD: amount(value.amount, decimals),
      raw: { CADD: value.amount },
    }
  }

  check(hex(await rpc('eth_chainId')) === BigInt(id), 'wrong ' + name + ' network')
  const head = await rpc('eth_getBlockByNumber', ['finalized', false])
  const block = Number(hex(head.number)),
    timestamp = Number(hex(head.timestamp))
  const row = { name, block, timestamp, raw: {} }
  for (const [symbol, [to, decimals]] of Object.entries(tokens)) {
    const call = (data) => rpc('eth_call', [{ to, data }, head.number])
    const [ticker, precision, total] = await Promise.all([
      call('0x95d89b41'),
      call('0x313ce567'),
      call('0x18160ddd'),
    ])
    // All listed contracts return an ABI string of exactly four ASCII bytes.
    const expected =
      '20'.padStart(64, '0') +
      '4'.padStart(64, '0') +
      Buffer.from(symbol).toString('hex').padEnd(64, '0')
    check(
      ticker === '0x' + expected && hex(precision, true) === BigInt(decimals),
      'unexpected ' + symbol + ' contract',
    )
    row.raw[symbol] = hex(total, true).toString()
    row[symbol] = amount(row.raw[symbol], decimals)
  }
  return row
}

export async function fetchSupply(prior, { request = fetch, now = Date.now() } = {}) {
  const checkedAt = new Date(now).toISOString()
  const controller = new AbortController()
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30000)])
  try {
    const networks = await Promise.all(chains.map((chain) => readChain(chain, request, signal)))
    const next = validate({ date: checkedAt.slice(0, 10), checkedAt, networks })
    if (!prior) return next
    validate(prior)
    check(prior.checkedAt <= checkedAt, 'snapshot date regressed')
    const unchanged = networks.map((row, i) => {
      const old = prior.networks[i]
      check(row.block >= old.block && row.timestamp >= old.timestamp, 'block regressed')
      if (row.block === old.block) {
        check(
          row.timestamp === old.timestamp &&
            row.raw.QCAD === old.raw.QCAD &&
            row.raw.CADD === old.raw.CADD,
          'conflicting reads of one block',
        )
      }
      return row.raw.QCAD === old.raw.QCAD && row.raw.CADD === old.raw.CADD
    })
    return next.date === prior.date && unchanged.every(Boolean) ? prior : next
  } finally {
    controller.abort()
  }
}

// Keep the destinations tied to the very same addresses used by the RPC calls.
export function tokenExplorer(network, symbol) {
  const [address] = chains.find((c) => c.name === network).tokens[symbol]
  switch (network) {
    case 'Ethereum':
      return 'https://etherscan.io/token/' + address
    case 'Base':
      return 'https://basescan.org/token/' + address
    case 'Arc':
      return 'https://explorer.arc.io/token/' + address
    case 'Tempo':
      return 'https://explore.tempo.xyz/address/' + address + '?tab=token'
    case 'Solana':
      return 'https://explorer.solana.com/address/' + address
    default:
      throw Error('Unknown token network')
  }
}

// An issuer can replace a contract or add a network before the monitor has
// been reviewed. Distinguish that signal from a missing or unreadable page.
export class ContractMismatchError extends Error {
  constructor(symbol) {
    super(symbol + ' issuer contract list differs from the monitored contracts')
    this.name = 'ContractMismatchError'
  }
}

// Issuer links are evidence only. Never send requests to a discovered URL.
// The explorer origin disambiguates Ethereum and Base, which share an address.
export function verifyIssuerContracts(symbol, entries) {
  const expected = chains
    .filter((c) => c.tokens[symbol])
    .map((c) => ({
      name: c.name,
      token: c.tokens[symbol],
      explorer: new URL(tokenExplorer(c.name, symbol)),
    }))
  const seen = new Set()
  const malformed = () => new Error('Unreadable ' + symbol + ' issuer contract listing')
  if (!entries.length) throw malformed()
  for (const { name, link, address, decimals } of entries) {
    if (typeof link !== 'string' || !URL.canParse(link)) throw malformed()
    const url = new URL(link)
    if (url.protocol !== 'https:' || url.username || url.password) throw malformed()
    const chain = expected.find((c) => c.explorer.origin === url.origin)
    if (!chain) {
      if (entries.length > expected.length || (name && !expected.some((c) => c.name === name)))
        throw new ContractMismatchError(symbol)
      throw malformed()
    }
    const [contract, precision] = chain.token
    const path = chain.explorer.pathname.split('/')[1]
    const parts = url.pathname.match(/^\/(token|address)\/([A-Za-z0-9]+)\/?$/)
    // The detailed CADD rows on Etherscan and BaseScan use /address/ links.
    const alternate = symbol === 'CADD' && ['Ethereum', 'Base'].includes(chain.name)
    if (!parts || (parts[1] !== path && !alternate)) throw malformed()
    const normalize = (id) => {
      if (typeof id !== 'string') throw malformed()
      return chain.name === 'Solana' ? id : id.toLowerCase()
    }
    if (
      seen.has(chain.name) ||
      (name != null && name !== chain.name) ||
      normalize(parts[2]) !== contract ||
      (address != null && normalize(address) !== contract) ||
      (decimals != null && decimals !== precision)
    )
      throw new ContractMismatchError(symbol)
    seen.add(chain.name)
  }
  if (seen.size !== expected.length) throw new ContractMismatchError(symbol)
}
