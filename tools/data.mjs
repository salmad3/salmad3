import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { csvString } from './editions.mjs'
export const base = fileURLToPath(new URL('../', import.meta.url))
export const read = (path) => readFileSync(base + path, 'utf8')
export function saved() {
  const src = read('data/overnight.csv')
  const rows = src
    .trimEnd()
    .split('\n')
    .slice(1)
    .map((r) => r.split(',').map((d, i) => (i ? Number(d) : d)))
  if (
    rows.length !== 120 ||
    rows.some(
      (r, i) =>
        r.length !== 8 ||
        r.slice(1).some((v) => !Number.isFinite(v)) ||
        new Date(r[0]).toISOString().slice(0, 10) !== r[0] ||
        (i && r[0] <= rows[i - 1][0]),
    ) ||
    csvString(rows) !== src
  )
    throw Error('Invalid history')
  return rows
}
