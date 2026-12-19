import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextReminder, parseDealValue, summarize } from './model.js'

test('parseDealValue accepts $ and commas, rejects junk', () => {
  assert.equal(parseDealValue('$1,250.50'), 1250.5)
  assert.equal(parseDealValue(''), null)
  assert.throws(() => parseDealValue('abc'))
  assert.throws(() => parseDealValue('-5'))
  assert.throws(() => parseDealValue('2000000'))
})

test('summarize splits won, open and lost value', () => {
  const s = summarize([
    { status: 'yes', deal_value: '300' }, { status: 'sent', deal_value: 200 },
    { status: 'no', deal_value: 999 }, { status: 'drafted', deal_value: null },
  ])
  assert.deepEqual([s.total, s.won, s.wonValue, s.open, s.pipelineValue], [4, 1, 300, 2, 200])
  assert.equal(s.byStatus.no, 1)
})

test('nextReminder follows day 4 then day 10, none when closed', () => {
  const sent = '2026-12-01T12:00:00Z'
  assert.equal(nextReminder({ status: 'sent', sent_at: sent }, new Date('2026-12-02')).day, 4)
  assert.equal(nextReminder({ status: 'sent', sent_at: sent, reminded_day4_at: 'x' }).day, 10)
  assert.equal(nextReminder({ status: 'sent', sent_at: sent }, new Date('2026-12-12')).day, 10)
  assert.equal(nextReminder({ status: 'yes', sent_at: sent }), null)
  assert.equal(nextReminder({ status: 'drafted' }), null)
})
