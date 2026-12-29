import { test } from 'node:test'
import assert from 'node:assert/strict'
import { read } from './data.mjs'
import { completionStep, recentRefresh } from './retry.mjs'

test('automatic updates use a short conventional commit subject', () => {
  const workflow = read('.github/workflows/refresh.yml')
  const messages = [...workflow.matchAll(/^\s+git commit -m '([^'\n]+)'$/gm)]
  assert.equal(messages.length, 1)
  const [, subject] = messages[0]
  assert.match(subject, /^chore\(profile\): [a-z][^\n.]*$/)
  assert.ok(subject.length <= 50)
})

const now = Date.parse('2026-12-19T17:53:00Z')
function previous({ minutes = 30, conclusion = 'success', step = 'success' } = {}) {
  return (path) => {
    if (path === 'workflows/refresh.yml/runs?branch=main&per_page=10') {
      const run_started_at = new Date(now - minutes * 60000).toISOString()
      return { workflow_runs: [{ id: 42, status: 'completed', conclusion, run_started_at }] }
    }
    assert.equal(path, 'runs/42/jobs')
    const steps = step ? [{ name: completionStep, conclusion: step }] : []
    return { jobs: [{ name: 'update', conclusion, steps }] }
  }
}

test('only a recent fully verified run suppresses the retry', () => {
  const workflow = read('.github/workflows/refresh.yml')
  assert.ok(workflow.includes('name: ' + completionStep))
  assert.ok(workflow.includes("steps.refresh.outputs.verified == 'true'"))
  assert.ok(workflow.includes("steps.publish.outputs.superseded != 'true'"))
  assert.equal(recentRefresh(previous(), 'main', now).id, 42)
  assert.equal(recentRefresh(previous({ minutes: 39 }), 'main', now).id, 42)
  for (const minutes of [40, 60, 300, -1]) {
    assert.equal(recentRefresh(previous({ minutes }), 'main', now), null)
  }
})

test('failed, partial, skipped and missing runs all allow recovery', () => {
  for (const conclusion of ['failure', 'cancelled', 'skipped', 'timed_out'])
    assert.equal(recentRefresh(previous({ conclusion }), 'main', now), null)
  for (const step of [null, 'skipped', 'failure'])
    assert.equal(recentRefresh(previous({ step }), 'main', now), null)
  assert.equal(
    recentRefresh(() => ({ workflow_runs: [] }), 'main', now),
    null,
  )
})

test('an in-progress check and a skipped retry never hide or extend a real refresh', () => {
  const request = previous()
  function api(path) {
    if (path === 'runs/43/jobs') return { jobs: [{ name: 'update', conclusion: 'skipped' }] }
    const response = request(path)
    if (response.workflow_runs) {
      const run = response.workflow_runs[0]
      response.workflow_runs.unshift(
        { id: 44, status: 'in_progress' },
        { ...run, id: 43, run_started_at: new Date(now - 60000).toISOString() },
      )
    }
    return response
  }
  assert.equal(recentRefresh(api, 'main', now).id, 42)
  assert.equal(recentRefresh(api, 'main', now + 10 * 60000), null)
})

test('read-only pull requests rebuild from saved inputs without live queries or publishing', () => {
  const check = read('.github/workflows/check.yml')
  assert.match(check, /\n  pull_request:/)
  assert.match(check, /contents: read/)
  assert.match(check, /persist-credentials: false/)
  assert.match(check, /npm ci --ignore-scripts/)
  assert.match(check, /npm run build/)
  assert.match(check, /npm test/)
  assert.match(check, /git diff --exit-code/)
  assert.match(check, /git ls-files --others/)
  assert.doesNotMatch(check, /pull_request_target|: write|npm run refresh|git push|GH_TOKEN/)
  for (const file of [check, read('.github/workflows/refresh.yml')])
    for (const [, ref] of file.matchAll(/uses: [^@\n]+@(\S+)/g)) assert.match(ref, /^[0-9a-f]{40}$/)
})

test('incomplete refreshes publish only validated changes and stay eligible for retry', () => {
  const workflow = read('.github/workflows/refresh.yml')
  const steps = [
    'npm test',
    'node tools/stage.mjs',
    'id: publish',
    'name: Flag incomplete refresh',
    'name: ' + completionStep,
  ].map((s) => workflow.indexOf(s))
  assert.ok(steps.every((i, k) => i >= 0 && (!k || i > steps[k - 1])))
  const gate = workflow.slice(steps[3], steps[4])
  assert.match(gate, /steps.refresh.outputs.verified != 'true'/)
  assert.match(gate, /exit 1/)
})

test('an unchanged checkout cannot certify a newer revision', () => {
  const workflow = read('.github/workflows/refresh.yml')
  const guard = workflow.indexOf('if [[ "$remote" != "$GITHUB_SHA" ]]')
  const superseded = workflow.indexOf('echo "superseded=true"')
  const unchanged = workflow.indexOf('if git diff --cached --quiet')
  assert.ok(guard > 0 && guard < superseded && superseded < unchanged)
  assert.ok(unchanged < workflow.indexOf('git commit -m'))
})
