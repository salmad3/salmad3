import { readFileSync } from 'node:fs'
import { parse } from 'parse5'

export const authorURL = 'https://alpaca.markets/learn/author/danny'
export const writingLimit = 10
// The author page renders six cards. Its Load more button uses this public feed.
const feedURL = 'https://alpaca.markets/api/learn/posts?author=danny&page=1&limit=' + writingLimit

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
  // Stable sort retains publication order for articles from the same day on rebuilds.
  articles.sort((a, b) => b.date.localeCompare(a.date))
  return { source, articles: articles.slice(0, writingLimit) }
}

export function savedWriting() {
  return validate(
    JSON.parse(readFileSync(new URL('../data/writing.json', import.meta.url), 'utf8')),
  )
}

function latest(posts, prior) {
  for (const { published } of posts) {
    if (typeof published !== 'string' || !Number.isFinite(Date.parse(published)))
      throw Error('Invalid Alpaca timestamp')
  }
  posts.sort((a, b) => Date.parse(b.published) - Date.parse(a.published))
  // Persist only the original publication day and the public title and link.
  const articles = posts.map(({ published, title, url }) => ({
    date: published.split('T')[0],
    title,
    url,
  }))
  const result = validate({ source: authorURL, articles })
  if (
    prior &&
    (result.articles.length < prior.articles.length ||
      result.articles[0].date < prior.articles[0].date)
  )
    throw Error('Stale or incomplete Alpaca article list')
  return result
}

export function parsePosts({ pagination, posts }, prior) {
  if (
    pagination?.page !== 1 ||
    pagination.limit !== writingLimit ||
    !Number.isSafeInteger(pagination.total) ||
    !Array.isArray(posts) ||
    posts.length !== Math.min(writingLimit, pagination.total)
  )
    throw Error('Incomplete Alpaca author feed')
  const articles = posts.map(({ authors, visibility, slug, title, published_at, url }) => {
    if (
      visibility !== 'public' ||
      !Array.isArray(authors) ||
      !authors.some((a) => a.slug === 'danny' && a.name === 'Danny Salman')
    )
      throw Error('Unexpected Alpaca article or author')
    // The API uses /learn-api/ URLs. Readers should always land on /learn/.
    const link = 'https://alpaca.markets/learn/' + slug
    if (
      typeof slug !== 'string' ||
      (url !== 'https://alpaca.markets/learn-api/' + slug + '/' && url !== link)
    )
      throw Error('Unexpected Alpaca article link')
    return { published: published_at, title, url: link }
  })
  return latest(articles, prior)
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
    const published = attr(one(card, 'time'), 'datetime') ?? ''
    articles.push({ published, title, url })
  }
  if (
    articles.length < writingLimit &&
    [...find(main, 'button')].some((b) => /^Load more$/i.test(text(b)))
  )
    throw Error('Incomplete Alpaca author page')
  return latest(articles, prior)
}

async function request(url, type) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
  })
  if (!response.ok || !type.test(response.headers.get('content-type') ?? ''))
    throw Error('Alpaca author page unavailable')
  return response
}

export async function fetchWriting(prior) {
  try {
    const response = await request(feedURL, /^application\/json\b/i)
    return parsePosts(await response.json(), prior)
  } catch {
    // The HTML fallback must never replace a full snapshot with just the first six.
    const response = await request(authorURL, /^text\/html\b/i)
    return parseWriting(await response.text(), prior)
  }
}
