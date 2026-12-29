import { setTimeout as delay } from 'node:timers/promises'

// Retry an individual GET, including a timeout while reading its body. Keep
// successful sibling requests and never retry a parser or validation failure.
export async function readFeed(url, timeout, read) {
  const request = () =>
    fetch(url, {
      signal: AbortSignal.timeout(timeout),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
    })
  try {
    const response = await request()
    if (![408, 500, 502, 503, 504].includes(response.status) || response.headers.has('Retry-After'))
      return await read(response)
    await response.body?.cancel()
  } catch (error) {
    const transient = [
      'ECONNRESET',
      'ETIMEDOUT',
      'EAI_AGAIN',
      'UND_ERR_SOCKET',
      'UND_ERR_CONNECT_TIMEOUT',
    ]
    if (error?.name !== 'TimeoutError' && !transient.includes(error?.cause?.code)) throw error
  }

  console.log('Retrying a temporary request failure at ' + new URL(url).hostname + '.')
  await delay(1500)
  return read(await request())
}
