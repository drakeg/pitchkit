import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { rememberNext, takeNext } from './next.js'

beforeEach(() => {
  const m = new Map()
  globalThis.localStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }
  rememberNext('/login', '')
})

test('an invite survives the step from sign-in to sign-up, once', () => {
  rememberNext('/login', '?next=/join/abc')
  rememberNext('/signup', '')
  assert.equal(takeNext(), '/join/abc')
  assert.equal(takeNext(), null)
})

test('plain sign-in stores nothing, and a later sign-in forgets the earlier one', () => {
  rememberNext('/login', '?next=/app')
  assert.equal(takeNext(), null)
  rememberNext('/login', '')
  rememberNext('/signup', '')
  assert.equal(takeNext(), null)
})

test('other sites and old entries are ignored', () => {
  for (const bad of ['//evil.test', 'https://evil.test', '/\\evil.test']) {
    rememberNext('/signup', `?next=${encodeURIComponent(bad)}`)
    assert.equal(takeNext(), null, bad)
  }
  rememberNext('/signup', '?next=/app', 0)
  assert.equal(takeNext(86_400_001), null)
})
