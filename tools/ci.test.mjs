import { test } from 'node:test'
import assert from 'node:assert/strict'
import { read } from './data.mjs'

test('automatic updates use a short conventional commit subject', () => {
  const workflow = read('.github/workflows/refresh.yml')
  const messages = [...workflow.matchAll(/^\s+git commit -m '([^'\n]+)'$/gm)]
  assert.equal(messages.length, 1)
  const [, subject] = messages[0]
  assert.match(subject, /^chore(?:\([a-z-]+\))?: [a-z][^\n.]*$/)
  assert.ok(subject.length <= 50)
})
