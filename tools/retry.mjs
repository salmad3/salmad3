import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// Allow ten minutes of drift between checks. Use the last run because unchanged
// feeds produce no commit.
const windowMs = 40 * 60 * 1000
export const completionStep = 'Record complete refresh'

export function recentRefresh(api, branch, now = Date.now()) {
  // GitHub's status filter can lag behind the branch history after a run
  // completes. Filter the recent branch runs here, including after a push.
  const query = new URLSearchParams({ branch, per_page: 10 })
  const { workflow_runs: runs } = api('workflows/refresh.yml/runs?' + query)
  for (const run of runs) {
    if (run.status !== 'completed') continue
    const age = now - Date.parse(run.run_started_at)
    if (run.conclusion !== 'success' || !(age >= 0 && age < windowMs)) return null

    // A skipped retry never extends the time since the last actual refresh.
    const { jobs } = api('runs/' + run.id + '/jobs')
    const update = jobs.find((job) => job.name === 'update')
    if (update?.conclusion === 'skipped') continue
    const recorded = update?.steps?.some(
      (step) => step.name === completionStep && step.conclusion === 'success',
    )
    return recorded ? run : null
  }
  return null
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
