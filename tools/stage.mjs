import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { base } from './data.mjs'
import { calendarName } from './singles.mjs'

function section(readme) {
  const start = '<!-- profile:start -->'
  const end = '<!-- profile:end -->'
  const a = readme.indexOf(start)
  const b = readme.indexOf(end)
  if (a < 0 || b <= a || a !== readme.lastIndexOf(start) || b !== readme.lastIndexOf(end))
    throw Error('Expected one marked profile section')
  const body = readme.slice(a + start.length, b)
  const svg = new Set(
    Array.from(body.matchAll(/\b(?:src|srcset)=["'](assets\/[a-z0-9_-]+\.svg)["']/gi), (m) => m[1]),
  )
  return { before: readme.slice(0, a), after: readme.slice(b + end.length), svg }
}

function calendars(json) {
  return new Set(JSON.parse(json).events.map((e) => 'data/deadlines/' + calendarName(e)))
}

// Read both manifests so a change in consultation count can add and retire
// individual graphics and calendars without staging a whole directory.
export function stageGenerated(root = base) {
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const prior = (path) => git('show', 'HEAD:' + path)
  const read = (path) => readFileSync(join(root, path), 'utf8')
  if (realpathSync(git('rev-parse', '--show-toplevel').trim()) !== realpathSync(root))
    throw Error('Expected the profile repository root')
  if (git('diff', '--cached', '--name-only')) throw Error('Unexpected staged changes')

  const old = section(prior('README.md'))
  const current = section(read('README.md'))
  if (!current.svg.size) throw Error('No generated charts in profile')
  if (old.before !== current.before || old.after !== current.after)
    throw Error('Profile prose changed outside the generated section')

  const docket = 'data/docket.json'
  const previousFiles = calendars(prior(docket))
  const active = calendars(read(docket))
  const next = [
    'README.md',
    docket,
    'data/docket.ics',
    'data/overnight.csv',
    'data/overnight-20.csv',
    'data/overnight-60.csv',
    ...current.svg,
    ...active,
  ]
  for (const path of next) {
    if (!lstatSync(join(root, path)).isFile()) throw Error('Expected a generated file at ' + path)
  }

  const stale = [...old.svg].filter(
    (path) => !current.svg.has(path) && !current.before.includes(path) && !current.after.includes(path),
  )
  // syncCalendars removes only verified generated records. Never stage a
  // deletion for an unrelated file it deliberately left behind.
  for (const path of previousFiles)
    if (!active.has(path) && !lstatSync(join(root, path), { throwIfNoEntry: false })) stale.push(path)

  git('add', '--', ...next)
  if (stale.length) git('rm', '--cached', '--ignore-unmatch', '--', ...stale)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) stageGenerated()
