import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { parse } from 'parse5'
import { ContractMismatchError, verifyIssuerContracts } from './token-supply.mjs'

const source = 'https://tetradg.com/legal/cadd-reserve-attestations'
const listing = 'https://tetradg.com/legal/supported-blockchains'
const file = /^https:\/\/drive\.google\.com\/file\/d\/([\w-]{10,100})\/view(?:\?usp=[\w-]+)?$/
const limit = 90
const day = 86400000

function* find(node, tag) {
  if (node.nodeName === tag) yield node
  for (const child of node.childNodes ?? []) yield* find(child, tag)
}

// Tetra publishes a network list and separate contract records. Check both
// independently of their order and of the human-readable explorer captions.
export function checkCaddContracts(html) {
  const doc = parse(html)
  const invalid = () => new Error('Unreadable CADD issuer contract listing')
  const href = (node) => node.attrs.find((attr) => attr.name === 'href')?.value
  function link(node) {
    const links = [...find(node, 'a')]
    if (links.length !== 1) throw invalid()
    return href(links[0])
  }
  const records = []
  for (const p of find(doc, 'p')) {
    const text = [...find(p, '#text')]
      .map((n) => n.value)
      .join(' ')
      .trim()
    if (!/^Network\s*:/i.test(text)) continue
    function field(pattern) {
      const matches = [...text.matchAll(pattern)]
      if (matches.length !== 1) throw invalid()
      return matches[0][1]
    }
    const network = field(/\bNetwork\s*:\s*(\S+)/gi).toUpperCase()
    const ticker = field(/\bTicker\s*:\s*(\S+)/gi)
    const decimals = Number(field(/\bDecimals\s*:\s*(\d+)(?=\s|$)/gi))
    const address = field(/\bContract\s+address\s*:\s*(\S+)/gi)
    if (ticker !== 'CADD') throw new ContractMismatchError('CADD')
    const name = network === 'ETH' ? 'Ethereum' : network[0] + network.slice(1).toLowerCase()
    records.push({ name, decimals, address, link: link(p) })
  }
  const lists = [...find(doc, 'ul')].filter((list) =>
    [...find(list, 'a')].some((a) => /\/(token|address)\//.test(href(a))),
  )
  if (lists.length !== 1) throw invalid()
  const networks = [...find(lists[0], 'li')].map((li) => ({ link: link(li) }))
  verifyIssuerContracts('CADD', networks)
  // A partial set of paragraphs alongside an intact list can just mean the
  // document was truncated or its layout changed.
  if (records.length < networks.length) throw invalid()
  verifyIssuerContracts('CADD', records)
}

// Only follow the issuer's explicit daily report link. The same page also
// contains independent monthly attestations with different measurement dates.
export function caddDailyUrl(html) {
  const links = [...find(parse(html), 'a')].filter((node) => {
    const label = [...find(node, '#text')]
      .map((n) => n.value)
      .join('')
      .replace(/\s+/g, ' ')
      .trim()
    return /^Daily Reserve Ratio Reports?$/i.test(label)
  })
  const url = links[0]?.attrs.find((a) => a.name === 'href')?.value
  if (links.length !== 1 || !file.test(url)) throw Error('Expected one CADD daily report link')
  return url
}

function validate(snapshot) {
  const { observations } = snapshot
  if (
    snapshot.symbol !== 'CADD' ||
    snapshot.source !== source ||
    !Array.isArray(observations) ||
    !observations.length ||
    observations.length > limit
  )
    throw Error('Invalid CADD source or history')
  let previous = ''
  for (const { date, reserves, supply, kind, url } of observations) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      date <= previous ||
      kind !== 'issuer' ||
      !file.test(url) ||
      ![reserves, supply].every((v) => Number.isFinite(v) && v > 0 && v < 1e13)
    )
      throw Error('Invalid CADD observation')
    previous = date
  }
  return snapshot
}

export function savedCadd() {
  return validate(JSON.parse(readFileSync(new URL('../data/cadd.json', import.meta.url), 'utf8')))
}

export function parseCadd(text, url, prior, now = new Date()) {
  const report = text
    .replace(/[\u200b\ufeff]/g, '')
    .replace(/[\t \u00a0]+/g, ' ')
    .trim()
  function field(pattern) {
    const matches = [...report.matchAll(pattern)]
    if (matches.length !== 1) throw Error('Missing or ambiguous CADD report field')
    return matches[0][1]
  }
  if (
    !/^CADD Daily Reserve Ratio Report\b/i.test(report) ||
    !/Prepared by: CAD Digital Inc\./i.test(report)
  )
    throw Error('Unexpected CADD report')
  const date = field(/^ *Reporting Date: (\d{1,2}\.\d{1,2}\.\d{4}) *$/gim)
    .split('.')
    .reverse()
    .map((n) => n.padStart(2, '0'))
    .join('-')
  const age = now.getTime() - Date.parse(date)
  if (
    !Number.isFinite(age) ||
    age < 0 ||
    age > 10 * day ||
    (prior && date < validate(prior).observations.at(-1).date)
  )
    throw Error('Stale or future CADD report')

  function amount(raw) {
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw)) throw Error('Invalid CADD amount')
    return Number(raw.replaceAll(',', ''))
  }
  const reserves = amount(field(/^ *Total Reserve Assets: \$([\d,.]+) *$/gim))
  const supply = amount(field(/^ *Total CADD Outstanding: ([\d,.]+) *$/gim))
  // CAD Digital rounds its printed percentage. Check the amounts against its
  // displayed precision, without assuming the reserve always exceeds supply.
  const ratio = field(/^ *Reserve Ratio: \[?(\d+(?:\.\d+)?)%\]? *$/gim)
  const tolerance = 0.5 * 10 ** -(ratio.split('.')[1]?.length ?? 0)
  if (Math.abs((100 * reserves) / supply - Number(ratio)) > tolerance + 1e-9)
    throw Error('CADD ratio disagrees with balances')

  // The issuer replaces this file in place. Retain actual observation dates
  // and replace same-day revisions without filling unreported dates.
  const observations = (prior?.observations ?? []).filter((row) => row.date < date)
  observations.push({ date, supply, reserves, kind: 'issuer', url })
  return validate({ symbol: 'CADD', source, observations: observations.slice(-limit) })
}

async function download(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(20000),
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
  })
  if (!response.ok) throw Error('CADD source unavailable')
  const chunks = []
  let length = 0
  for await (const chunk of response.body) {
    length += chunk.length
    if (length > 2_000_000) throw Error('Oversized CADD response')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export async function fetchCadd(prior, now = new Date()) {
  checkCaddContracts((await download(listing)).toString('utf8'))
  const url = caddDailyUrl((await download(source)).toString('utf8'))
  const id = file.exec(url)[1]
  const pdf = await download(
    'https://drive.usercontent.google.com/download?export=download&id=' + id,
  )
  if (pdf.toString('ascii', 0, 5) !== '%PDF-') throw Error('Expected CADD daily PDF')
  const text = execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', '-', '-'], {
    input: pdf,
    encoding: 'utf8',
    timeout: 5000,
    maxBuffer: 128 * 1024,
  })
  return parseCadd(text, url, prior, now)
}
