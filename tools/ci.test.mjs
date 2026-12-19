import { test } from 'node:test'
import assert from 'node:assert/strict'
import { read } from './data.mjs'
import { completionStep, recentRefresh } from './retry.mjs'

test('automatic updates use a short conventional commit subject', () => {
  const workflow = read('.github/workflows/refresh.yml')
  const messages = [...workflow.matchAll(/^\s+git commit -m '([^'\n]+)'$/gm)]
  assert.equal(messages.length, 1)
  const [, subject] = messages[0]
  assert.match(subject, /^chore(?:\([a-z-]+\))?: [a-z][^\n.]*$/)
  assert.ok(subject.length <= 50)
})

const now = Date.parse('2026-12-19T17:53:00Z')
function previous({ minutes = 30, conclusion = 'success', step = 'success' } = {}) {
  return (path) => {
    if (path === 'workflows/refresh.yml/runs?branch=main&status=completed&per_page=1') {
      const run_started_at = new Date(now - minutes * 60000).toISOString()
      return { workflow_runs: [{ id: 42, conclusion, run_started_at }] }
    }
    assert.equal(path, 'runs/42/jobs')
    const steps = step ? [{ name: completionStep, conclusion: step }] : []
    return { jobs: [{ steps }] }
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
