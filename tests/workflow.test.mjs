import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPayload, normalizeProgram, mergeRewardHistory } from '../lib/data.js'
import { programPage } from '../lib/handler.js'

const date = '2024-01-01'
const eligibility = {
  source: 'https://example.org/policy',
  checked: date,
  deposit: 'Not required',
  allowed: ['SG', 'ID', 'ID'],
}
const payment = { source: 'https://example.org/post', date, amount: 250, currency: 'USD', kind: 'publisher' }
const row = {
  company: 'Demo',
  kyc: 'not_required',
  public_eligibility: eligibility,
  public_payments: [payment],
}
const snapshot = (n, record) =>
  buildPayload({
    programsRaw: [record, { company: 'Other' }],
    manifestRaw: { generated_at_utc: new Date(Date.parse(date) + n * 86400000).toISOString() },
  })

test('Only approved eligibility and payment fields are displayed', () => {
  const p = normalizeProgram({
    ...row,
    internal: 'private-note',
    public_payments: [{ ...payment, note: 'private-note' }, payment],
  })
  assert.deepEqual(p.eligibility.allowed, ['ID', 'SG'])
  assert.equal(p.kyc, 'Not required')
  assert.deepEqual(p.payment_evidence, [payment])
  assert.doesNotMatch(JSON.stringify(p), /private-note/)
  const data = snapshot(0, row)
  const html = programPage(data, data.programs[0], 'https://example.org')
  assert.match(html, /USD 250/)
  assert.match(html, /Only ID, SG/)
  assert.match(html, /href="https:\/\/example.org\/post"/)
})
test('Unsupported sources and invalid or future dates never create evidence', () => {
  for (const source of [
    null,
    ['https://example.org'],
    'http://example.org',
    'https:example.org',
    'https://example.org/?a=1',
    'https://example.org/#anchor',
    'https://name@example.org',
    'https://example.org/a b',
  ]) {
    const p = normalizeProgram({
      ...row,
      public_eligibility: { ...eligibility, source },
      public_payments: [{ ...payment, source }],
    })
    assert.equal(p.eligibility, null)
    assert.deepEqual(p.payment_evidence, [])
  }
  for (const stamp of ['2024-01-01junk', '2024-02-31', '9999-12-31', '']) {
    const p = normalizeProgram({
      ...row,
      public_eligibility: { ...eligibility, checked: stamp },
      public_payments: [{ ...payment, date: stamp }],
    })
    assert.equal(p.eligibility, null)
    assert.deepEqual(p.payment_evidence, [])
  }
})
test('Ambiguous or invalid country rules never count as positive matches', () => {
  for (const rule of [
    { excluded: ['ID'] },
    { allowed: ['ID', 'XX1'] },
    { excluded: ['!'] },
    { worldwide: true },
  ]) {
    const { eligibility: e } = normalizeProgram({ ...row, public_eligibility: { ...eligibility, ...rule } })
    assert.deepEqual(e.allowed, [])
    assert.equal(e.worldwide, false)
  }
  const { eligibility: e } = normalizeProgram({
    ...row,
    public_eligibility: { ...eligibility, allowed: undefined, worldwide: true, deposit: 'maybe' },
  })
  assert.equal(e.worldwide, true)
  assert.equal(e.deposit, 'Unknown')
})
test('Observed changes require a newer snapshot and preserve before and after', () => {
  const old = snapshot(0, {
    ...row,
    status: 'paused',
    public_scope: 'Section A',
    payout_table: { high: 220 },
  })
  const next = snapshot(1, { ...row, public_scope: 'Section B', payout_table: { high: 240 } })
  const merged = mergeRewardHistory(next, old)
  const history = merged.programs[0].policy_history
  assert.deepEqual(history.map((h) => h.field).sort(), ['Reward', 'Reward tiers', 'Scope', 'Status'])
  const status = history.find((h) => h.field === 'Status')
  assert.deepEqual(status, { field: 'Status', before: 'Paused', after: 'Active', at: next.snapshot })
  assert.deepEqual(mergeRewardHistory(next, merged).programs[0].policy_history, history)
  assert.equal(old.programs[0].policy_history, undefined)
})
test('History is bounded and removed when the program becomes hidden', () => {
  let prev = snapshot(0, row)
  for (let i = 1; i <= 45; i++)
    prev = mergeRewardHistory(snapshot(i, { ...row, public_scope: 'revision ' + i }), prev)
  const history = prev.programs[0].policy_history
  assert.equal(history.length, 40)
  assert.match(history[0].after, /revision 45$/)
  const hidden = mergeRewardHistory(snapshot(46, { ...row, hidden: true }), prev)
  assert.equal(hidden.flags.total, 1)
  assert.doesNotMatch(JSON.stringify(hidden), /Demo|example\.org|revision/)
})
test('Only 20 most recent dated public records are retained and amounts are optional', () => {
  const list = Array.from({ length: 24 }, (_, i) => ({
    ...payment,
    date: '2024-01-' + String(i + 1).padStart(2, '0'),
    source: payment.source + '/' + i,
    amount: -1,
  }))
  const p = normalizeProgram({ ...row, public_payments: [...list, { ...payment, kind: 'anonymous' }] })
  assert.equal(p.payment_evidence.length, 20)
  assert.equal(p.payment_evidence[0].date, '2024-01-24')
  assert.ok(p.payment_evidence.every((q) => q.amount === null && q.currency === null))
})
