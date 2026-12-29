import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanTag, contrastOnWhite, friendly, safeNext } from './util.js'

test('safeNext only allows in-site paths', () => {
  assert.equal(safeNext('/admin/stats?x=1', '/app'), '/admin/stats?x=1')
  assert.equal(safeNext('/', '/app'), '/')
  for (const bad of [null, '', 'https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)']) {
    assert.equal(safeNext(bad, '/app'), '/app')
  }
})

test('cleanTag output always fits the database check', () => {
  assert.equal(cleanTag('  Facebook Groups! '), 'facebook-groups')
  assert.equal(cleanTag('***'), null)
  assert.equal(cleanTag(null), null)
  assert.match(cleanTag('x'.repeat(200)), /^[a-z0-9._-]{1,40}$/)
})

test('friendly hides unknown errors and explains known ones', () => {
  assert.match(friendly({ message: 'Invalid login credentials' }), /don't match/)
  assert.match(friendly({ message: 'User is banned' }), /disabled/)
  assert.match(friendly({ message: 'relation "x" does not exist' }), /Something went wrong/)
})

test('contrastOnWhite matches the WCAG formula', () => {
  assert.equal(Math.round(contrastOnWhite('#000000')), 21)
  assert.equal(contrastOnWhite('#ffffff'), 1)
  assert.ok(contrastOnWhite('#1F4E8C') >= 4.5)
  assert.ok(contrastOnWhite('#FFD400') < 4.5)
})
