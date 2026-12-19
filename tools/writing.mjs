import { readFileSync } from 'node:fs'
import { parse } from 'parse5'

export const authorURL = 'https://alpaca.markets/learn/author/danny'

function* find(node, tag) {
  if (node.nodeName === tag) yield node
  for (const child of node.childNodes ?? []) yield* find(child, tag)
}

function one(node, tag) {
  const matches = [...find(node, tag)]
  if (matches.length !== 1) throw Error('Expected one Alpaca ' + tag)
  return matches[0]
}

const attr = (node, key) => node.attrs.find(({ name }) => name === key)?.value
const text = (node) =>
  [...find(node, '#text')]
    .map((part) => part.value)
    .join('')
    .replace(/\s+/gu, ' ')
    .trim()

function validate({ source, articles }) {
  if (source !== authorURL || !Array.isArray(articles) || !articles.length)
    throw Error('Missing Alpaca author or articles')

  const urls = new Set()
  for (const { date, title, url } of articles) {
    if (
      typeof url !== 'string' ||
      !/^https:\/\/alpaca\.markets\/learn\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(url) ||
      urls.has(url)
    )
      throw Error('Unexpected or duplicate Alpaca article link')
    urls.add(url)
    if (
      typeof title !== 'string' ||
      !title.trim() ||
      title.length > 250 ||
      /[\p{Cc}\p{Bidi_Control}<>]/u.test(title)
    )
      throw Error('Invalid Alpaca article title')
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      throw Error('Invalid Alpaca publication date')
  }
  articles.sort((a, b) => b.date.localeCompare(a.date) || a.url.localeCompare(b.url, 'en'))
  return { source, articles }
}

export function savedWriting() {
  return validate(JSON.parse(readFileSync(new URL('../data/writing.json', import.meta.url), 'utf8')))
}

export function parseWriting(html, prior) {
  const main = one(parse(html, { sourceCodeLocationInfo: true }), 'main')
  if (!main.sourceCodeLocation?.endTag || text(one(main, 'h1')) !== 'Danny Salman')
    throw Error('Incomplete or unexpected Alpaca author page')

  // The author page itself is an article. Only linked cards are individual posts.
  const articles = []
  for (const card of find(main, 'article')) {
    if (card.parentNode.tagName !== 'a') continue
    const href = attr(card.parentNode, 'href')
    const url = href?.startsWith('/learn/') ? new URL(authorURL).origin + href : href
    const title = text(one(card, 'h3'))
    // Preserve the publication day displayed by Alpaca across time zones.
    const published = attr(one(card, 'time'), 'datetime') ?? ''
    const date = published.split('T')[0]
    if (!Number.isFinite(Date.parse(published))) throw Error('Invalid Alpaca timestamp')
    articles.push({ date, title, url })
  }
  const result = validate({ source: authorURL, articles })
  if (prior && (articles.length < prior.articles.length || articles[0].date < prior.articles[0].date))
    throw Error('Stale or incomplete Alpaca article list')
  return result
}

export async function fetchWriting(prior) {
  const response = await fetch(authorURL, {
    signal: AbortSignal.timeout(12000),
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
  })
  if (!response.ok || !/^text\/html\b/i.test(response.headers.get('content-type') ?? ''))
    throw Error('Alpaca author page unavailable')
  return parseWriting(await response.text(), prior)
}
