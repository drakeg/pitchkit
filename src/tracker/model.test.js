import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contactParts, filterProspects, nextReminder, parseDealValue, summarize, toCsv } from './model.js'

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

test('filterProspects matches status and text together', () => {
  const rows = [{ id: 1, business_name: 'Slice House', status: 'sent', notes: 'ask for Dana' }, { id: 2, business_name: 'Iron Gym', status: 'drafted', contact: 'dana@gym.test' }]
  assert.deepEqual(filterProspects(rows, { text: 'DANA' }).map((r) => r.id), [1, 2])
  assert.deepEqual(filterProspects(rows, { text: 'dana', status: 'sent' }).map((r) => r.id), [1])
  assert.equal(filterProspects(rows).length, 2)
})

test('contactParts links phones, emails and web addresses, never scripts', () => {
  assert.deepEqual(contactParts('(517) 555-0100 · https://www.slice.test/').map((p) => p.href), ['tel:5175550100', 'https://www.slice.test/'])
  assert.equal(contactParts('dana@gym.test')[0].href, 'mailto:dana@gym.test')
  assert.equal(contactParts('javascript:alert(1)')[0].href, null)
  assert.deepEqual([contactParts('Dana')[0].href, contactParts(null)], [null, []])
})

test('toCsv quotes values and defuses formulas', () => {
  const csv = toCsv([{ business_name: 'A "B", Inc', contact: '=HYPERLINK("x")', status: 'follow-up', deal_value: 250, sent_at: '2026-12-01T10:00:00Z', notes: null }])
  assert.equal(csv.split('\r\n')[1], `"A ""B"", Inc","'=HYPERLINK(""x"")","Follow-up","250","2026-12-01",""`)
})
