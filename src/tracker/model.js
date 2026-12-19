export const STATUSES = ['drafted', 'sent', 'follow-up', 'yes', 'no']
export const STATUS_LABELS = { drafted: 'Drafted', sent: 'Sent', 'follow-up': 'Follow-up', yes: 'Yes', no: 'No' }

export function parseDealValue(v) {
  if (v === '' || v === null || v === undefined) return null
  const n = Number(String(v).replace(/[$,\s]/g, ''))
  if (!Number.isFinite(n) || n < 0 || n >= 1_000_000) throw new Error('Deal value must be a dollar amount under $1,000,000.')
  return Math.round(n * 100) / 100
}

export function summarize(prospects) {
  const s = { total: prospects.length, open: 0, won: 0, wonValue: 0, pipelineValue: 0, byStatus: Object.fromEntries(STATUSES.map((k) => [k, 0])) }
  for (const p of prospects) {
    s.byStatus[p.status] = (s.byStatus[p.status] ?? 0) + 1
    const v = Number(p.deal_value) || 0
    if (p.status === 'yes') { s.won++; s.wonValue += v }
    else if (p.status !== 'no') { s.open++; s.pipelineValue += v }
  }
  return s
}

// Next reminder the athlete will get, for display only (the server decides).
export function nextReminder(p, now = new Date()) {
  if (!['sent', 'follow-up'].includes(p.status) || !p.sent_at) return null
  const sent = new Date(p.sent_at)
  for (const [day, done] of [[4, p.reminded_day4_at], [10, p.reminded_day10_at]]) {
    const at = new Date(sent.getTime() + day * 86_400_000)
    if (!done && !(day === 4 && now >= new Date(sent.getTime() + 10 * 86_400_000))) return { day, at }
  }
  return null
}

export const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`
