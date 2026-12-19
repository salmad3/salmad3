const bank = 'https://www.bankofcanada.ca'
const corra = bank + '/rates/interest-rates/corra/'
const policy = bank + '/core-functions/monetary-policy/key-interest-rate/'
const sources = (rows) =>
  bank +
  '/valet/observations/V39079,AVG.INTWO,CORRA_RATE_AT_PERCENTILE_5,CORRA_RATE_AT_PERCENTILE_25,CORRA_RATE_AT_PERCENTILE_75,CORRA_RATE_AT_PERCENTILE_95,CORRA_TOTAL_VOLUME/json?start_date=' +
  rows[0][0] +
  '&end_date=' +
  rows.at(-1)[0]
const headerCSV = 'trade_date,target_bp,corra_bp,p05_bp,p25_bp,p75_bp,p95_bp,volume_cad'
const csvString = (rows) => [headerCSV, ...rows.map((row) => row.join(','))].join('\n') + '\n'
// Compare independent windows beginning on the effective date, not on announcement day.
function comparison(rows) {
  const shifts = []
  for (let i = 1; i < rows.length; i++) if (rows[i][1] !== rows[i - 1][1]) shifts.push(i)
  const recent = shifts.slice(-2)
  const start = recent.length ? recent : [Math.max(0, rows.length - 6)]
  const count = Math.min(6, ...start.map((s, j) => (start[j + 1] ?? rows.length) - s))
  const events = start.map((i) => {
    const slice = rows.slice(i, i + count)
    const [d, t] = slice[0]
    const spreads = slice.map(([, target, corra]) => +(corra - target).toFixed(3))
    return {
      d,
      t,
      move: recent.length ? t - rows[i - 1][1] : 0,
      spreads,
      matching: spreads.filter((v) => v === 0).length,
      meanVol: slice.reduce((a, r) => a + r[7], 0) / count,
    }
  })
  const noun = events.every((e) => e.move > 0)
    ? 'increases'
    : events.every((e) => e.move < 0)
      ? 'cuts'
      : 'changes'
  const summary =
    events.length === 2
      ? 'Compare the two rate ' + noun
      : recent.length
        ? 'After the latest rate change'
        : 'Recent rates and volume'
  const label = recent.length ? 'Effective' : 'Starting'
  return { events, count, label, summary }
}
const announcement = (d) => {
  const releases = { '2026-10-29': '2026-10-28', '2026-12-10': '2026-12-09' }
  const entry = releases[d]
  return entry
    ? bank + '/' + entry.slice(0, 4) + '/' + entry.slice(5, 7) + '/fad-press-release-' + entry + '/'
    : null
}
export { sources, comparison, csvString, corra, policy, announcement }
