// Public Bank of Canada observations. No local data is sent to Valet.
async function fetchRates(priorRows = []) {
  const ids = [
    'V39079',
    'AVG.INTWO',
    ...[5, 25, 75, 95].map((p) => 'CORRA_RATE_AT_PERCENTILE_' + p),
    'CORRA_TOTAL_VOLUME',
  ]
  const day = 86400000
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Toronto' }).format(new Date())
  const start = new Date(Date.parse(today) - 205 * day).toISOString().slice(0, 10)
  const url =
    'https://www.bankofcanada.ca/valet/observations/' +
    ids.join(',') +
    '/json?start_date=' +
    start +
    '&end_date=' +
    today
  const fail = (message) => {
    throw new Error(message)
  }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 12000)
  let data
  try {
    const response = await fetch(url, {
      signal: ctrl.signal,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok) fail('Bank of Canada returned HTTP ' + response.status)
    data = await response.json()
  } finally {
    clearTimeout(timer)
  }
  if (!Array.isArray(data?.observations) || !ids.every((id) => data.seriesDetail?.[id]))
    fail('Unexpected Bank of Canada response')

  // Some holidays have a policy target but no repo trading. Never fill a missing series.
  const sessions = data.observations
    .filter((r) => ids.slice(1).some((id) => id in r))
    .sort((a, b) => a.d.localeCompare(b.d))
    .slice(-120)
  if (sessions.length !== 120) fail('Incomplete trading history')
  const dates = new Set()
  let last = 0
  const rows = sessions.map((r) => {
    const stamp = Date.parse(r.d)
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(r.d) ||
      !Number.isFinite(stamp) ||
      new Date(stamp).toISOString().slice(0, 10) !== r.d ||
      r.d > today ||
      (last && (stamp <= last || stamp - last > 5 * day))
    )
      fail('Invalid or missing trade dates')
    last = stamp
    dates.add(r.d)
    const values = ids.map((id, i) => {
      const text = r[id]?.v
      if (!/^\d+(?:\.\d+)?$/.test(text)) fail('Missing or invalid observation')
      const amount = Number(text)
      if (i === ids.length - 1) {
        if (!Number.isSafeInteger(amount) || amount <= 0) fail('Invalid trading volume')
        return amount
      }
      if (!(amount > 0 && amount < 20)) fail('Unexpected interest rate')
      return Number((amount * 100).toFixed(6))
    })
    const [, rate, a, b, c, d] = values
    if (!(a <= b && b <= rate && rate <= c && c <= d)) fail('Invalid percentile ordering')
    return [r.d, ...values]
  })
  if (Date.parse(today) - last > 7 * day || priorRows.some(([d]) => d >= rows[0][0] && !dates.has(d)))
    fail('Stale or incomplete Bank of Canada dates')
  return rows
}

export { fetchRates }
