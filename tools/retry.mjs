import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// Allow ten minutes of drift between checks. Use the last run because unchanged
// feeds produce no commit.
const windowMs = 40 * 60 * 1000
export const completionStep = 'Record complete refresh'

export function recentRefresh(api, branch, now = Date.now()) {
  const query = new URLSearchParams({ branch, status: 'completed', per_page: 1 })
  const [last] = api('workflows/refresh.yml/runs?' + query).workflow_runs
  if (!last || last.conclusion !== 'success') return null
  const started = Date.parse(last.run_started_at)
  if (!(started <= now && now - started < windowMs)) return null

  // The retry check can itself succeed without fetching. Require evidence of
  // a validated refresh with no fallback data and no concurrent branch change.
  const { jobs } = api('runs/' + last.id + '/jobs')
  const complete = jobs.some((job) =>
    job.steps?.some((step) => step.name === completionStep && step.conclusion === 'success'),
  )
  return complete ? last : null
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_REPOSITORY, DEFAULT_BRANCH, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env
  const api = (path) =>
    JSON.parse(
      execFileSync('gh', ['api', 'repos/' + GITHUB_REPOSITORY + '/actions/' + path], {
        encoding: 'utf8',
        timeout: 15000,
      }),
    )
  let recent
  try {
    recent = recentRefresh(api, DEFAULT_BRANCH)
  } catch {
    console.warn('::warning::Could not verify the last refresh. Fetching all sources.')
  }
  const message = recent
    ? 'Skipped duplicate check. [All feeds were verified](' +
      recent.html_url +
      ') within 40 minutes.'
    : 'No recent complete refresh confirmed. Checking all feeds.'
  console.log(message)
  appendFileSync(GITHUB_STEP_SUMMARY, message + '\n')
  appendFileSync(GITHUB_OUTPUT, 'recent=' + Boolean(recent) + '\n')
}
