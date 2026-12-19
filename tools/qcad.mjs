import { readFileSync } from 'node:fs'
import { ContractMismatchError, verifyIssuerContracts } from './token-supply.mjs'

// Stablecorp's reserve page reads these two public endpoints in order. Both
// serve one issuer report. Independent monthly attestations are separate.
const source = 'https://stablecorp.ca/transparency'
const feeds = [
  'https://stablecorp.ca/api/reserves',
  'https://api.sdc.stablecorp.ca/reports/balances?type=unformatted_text',
]
const networks = { ETH: 'Ethereum', ARC: 'Arc', BASE: 'Base' }
const names = Object.values(networks)
const historyLimit = 90

function amount(value) {
  if (typeof value !== 'string' || !/^\d+(?:\.\d{1,6})?$/.test(value))
    throw Error('Invalid QCAD quantity')
  return Number(value)
}

function units(value) {
  const scaled = Math.round(value * 1e6)
  if (!Number.isSafeInteger(scaled) || scaled < 0 || scaled / 1e6 !== value)
    throw Error('Invalid QCAD precision')
  return scaled
}

function syncTime(timestamp) {
  const time = Date.parse(timestamp)
  if (!Number.isFinite(time) || new Date(time).toISOString() !== timestamp)
    throw Error('Invalid QCAD sync')
  return time
}

function validate(snapshot) {
  const { observations } = snapshot
  if (
    snapshot.symbol !== 'QCAD' ||
    snapshot.source !== source ||
    !Array.isArray(observations) ||
    !observations.length ||
    observations.length > historyLimit
  )
    throw Error('Invalid QCAD history')
  let last = ''
  for (const { date, supply, reserves, chains, lastSyncedAt, kind, url } of observations) {
    if (
      kind !== 'issuer' ||
      !feeds.includes(url) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      date <= last ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      !units(supply) ||
      !units(reserves) ||
      Object.keys(chains).length !== names.length ||
      Object.keys(lastSyncedAt).length !== names.length ||
      names.some((name) => {
        syncTime(lastSyncedAt[name])
        return lastSyncedAt[name].slice(0, 10) !== date
      }) ||
      names.reduce((sum, name) => sum + units(chains[name]), 0) !== units(supply)
    )
      throw Error('Inconsistent QCAD snapshot')
    last = date
  }
  return snapshot
}

export function savedQcad() {
  return validate(JSON.parse(readFileSync(new URL('../data/qcad.json', import.meta.url), 'utf8')))
}

function observation(report, url, now) {
  if (!Array.isArray(report.chains) || report.chains.some((e) => !e?.chain || !e.name))
    throw Error('Unexpected QCAD networks')
  verifyIssuerContracts('QCAD', report.chains)
  const chains = {}
  const lastSyncedAt = {}
  let date
  for (const [code, name] of Object.entries(networks)) {
    const entry = report.chains.find((row) => row.chain === code)
    if (entry?.name !== name) throw Error('Missing QCAD network')
    // Only the chain syncs have timestamps. Use their common UTC date.
    const timestamp = entry.lastSyncedAt
    const time = syncTime(timestamp)
    if (time > now || now - time > 86400000 || (date && date !== timestamp.slice(0, 10)))
      throw Error('Invalid or stale QCAD sync')
    date = timestamp.slice(0, 10)
    lastSyncedAt[name] = timestamp
    chains[name] = amount(entry.totalSupply)
  }
  return {
    date,
    supply: amount(report.totalSupply),
    reserves: amount(report.totalFiatReserves),
    chains,
    lastSyncedAt,
    kind: 'issuer',
    url,
  }
}

// Bound the decoded bytes even for compressed and chunked JSON responses.
async function readReport(response) {
  const chunks = []
  let length = 0
  for await (const chunk of response.body) {
    length += chunk.length
    if (length > 65536) throw Error('Oversized QCAD report')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export async function fetchQcad(prior, now = new Date()) {
  const rows = prior ? validate(prior).observations : []
  const last = rows.at(-1)
  for (const url of feeds) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(12000),
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
      })
      if (!response.ok) throw Error('Stablecorp returned HTTP ' + response.status)
      const row = observation(await readReport(response), url, now)
      if (last && row.date < last.date) throw Error('QCAD history moved backwards')
      if (row.date === last?.date) {
        for (const name of names) {
          if (row.lastSyncedAt[name] < last.lastSyncedAt[name])
            throw Error('QCAD sync moved backwards')
          if (
            row.lastSyncedAt[name] === last.lastSyncedAt[name] &&
            row.chains[name] !== last.chains[name]
          )
            throw Error('Conflicting QCAD supply for the same sync')
        }
        // Keep the evidence for the last balance change through routine
        // resyncs and switches between the issuer's two endpoints.
        if (
          row.supply === last.supply &&
          row.reserves === last.reserves &&
          names.every((name) => row.chains[name] === last.chains[name])
        )
          return prior
      }
      // Replace intraday readings. Do not infer data for missing days.
      const previous = row.date === last?.date ? rows.slice(0, -1) : rows
      const observations = [...previous, row].slice(-historyLimit)
      return validate({ symbol: 'QCAD', source, observations })
    } catch (error) {
      // A lagging mirror must not hide a confirmed contract change.
      if (error instanceof ContractMismatchError || url === feeds.at(-1)) throw error
    }
  }
}
