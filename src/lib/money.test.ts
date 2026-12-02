import { describe, expect, it } from 'vitest'
import { balance, sharesOf, homeMinor } from './money'
import { budgetStatus, summarize } from './stats'
import type { Meta, Rec } from './types'

const base = { kind: 'expense' as const, currency: 'ILS', rate: 1, category: 'food', note: '', date: '2026-03-10', country: '', city: '', updatedAt: 1 }
const rec = (o: Partial<Rec>): Rec => ({ id: Math.random().toString(), amountMinor: 10000, payer: 'a', split: { mode: 'equal' }, ...base, ...o })

describe('balance', () => {
  it('equal split, a paid 100 -> b owes 50', () => {
    expect(balance([rec({})])).toBe(5000)
  })
  it('b paid 100 equal -> a owes 50 (negative)', () => {
    expect(balance([rec({ payer: 'b' })])).toBe(-5000)
  })
  it('only payer: nobody owes', () => {
    expect(balance([rec({ split: { mode: 'only', who: 'a' } })])).toBe(0)
  })
  it('I paid for her: she owes everything', () => {
    expect(balance([rec({ split: { mode: 'only', who: 'b' } })])).toBe(10000)
  })
  it('percent 60/40', () => {
    expect(balance([rec({ split: { mode: 'percent', a: 60, b: 40 } })])).toBe(4000)
  })
  it('shares 1:2', () => {
    const s = sharesOf(rec({ amountMinor: 9000, split: { mode: 'shares', a: 1, b: 2 } }))
    expect(s).toEqual({ a: 3000, b: 6000 })
  })
  it('exact', () => {
    expect(balance([rec({ amountMinor: 5000, split: { mode: 'exact', a: 3000, b: 2000 } })])).toBe(2000)
  })
  it('uses rate to home currency, integer minor units', () => {
    const r = rec({ amountMinor: 12000, currency: 'THB', rate: 0.105 })
    expect(homeMinor(r)).toBe(1260)
    expect(balance([r])).toBe(630)
  })
  it('odd cents add up', () => {
    const s = sharesOf(rec({ amountMinor: 101 }))
    expect(s.a + s.b).toBe(101)
  })
  it('settle payment zeroes the debt', () => {
    const e = rec({ payer: 'a' }) // b owes a 5000
    const pay = rec({ kind: 'payment', category: 'settle', payer: 'b', amountMinor: 5000, split: { mode: 'only', who: 'a' } })
    expect(balance([e, pay])).toBe(0)
  })
  it('deleted records are ignored', () => {
    expect(balance([rec({ deleted: true })])).toBe(0)
  })
})

describe('summary and budget', () => {
  const meta: Meta = { names: { a: 'a', b: 'b' }, home: 'ILS', favorites: [], catDefaults: {}, recurring: [], updatedAt: 1, dailyBudgetMinor: 30000 }
  const recs = [rec({ date: '2026-03-09', amountMinor: 10000 }), rec({ date: '2026-03-10', amountMinor: 20000, country: 'X' }), rec({ kind: 'payment', amountMinor: 99999 })]
  it('summarize ignores payments', () => {
    const s = summarize(recs)
    expect(s.total).toBe(30000)
    expect(s.days).toBe(2)
    expect(s.byCountry[0].key).toBe('X')
  })
  it('daily budget left today', () => {
    const b = budgetStatus(meta, recs, '2026-03-10')!
    expect(b.left).toBe(10000)
  })
  it('trip budget derives the daily number', () => {
    const b = budgetStatus({ ...meta, dailyBudgetMinor: undefined, tripBudgetMinor: 100000, tripEnd: '2026-03-12' }, recs, '2026-03-10')!
    // spent before today 10000; remaining 90000 over 3 days
    expect(b.dailyMinor).toBe(30000)
    expect(b.left).toBe(10000)
  })
})

import { filterScope, habits } from './stats'
describe('scopes and habits', () => {
  const mk = (o: Partial<Rec>) => rec({ id: Math.random().toString(), ...o })
  const recs = [
    mk({ amountMinor: 10000 }), // shared
    mk({ amountMinor: 3000, split: { mode: 'only', who: 'a' } }),
    mk({ amountMinor: 2000, split: { mode: 'only', who: 'b' }, payer: 'a' }),
    mk({ kind: 'payment', amountMinor: 5000 }),
  ]
  const sum = (rs: Rec[]) => rs.reduce((n, r) => n + homeMinor(r), 0)
  it('shared + personal = everything', () => {
    const all = sum(filterScope(recs, 'all'))
    expect(all).toBe(15000)
    expect(sum(filterScope(recs, 'shared')) + sum(filterScope(recs, 'personal', 'both'))).toBe(all)
    expect(sum(filterScope(recs, 'personal', 'a')) + sum(filterScope(recs, 'personal', 'b'))).toBe(sum(filterScope(recs, 'personal', 'both')))
  })
  it('personal by person', () => {
    expect(sum(filterScope(recs, 'personal', 'a'))).toBe(3000)
    expect(sum(filterScope(recs, 'personal', 'b'))).toBe(2000)
  })
  it('detects a repeated coffee habit and computes stats', () => {
    const coffee = [0, 1, 2, 3, 4, 5].flatMap((i) => [0, 1].map(() => mk({ amountMinor: 1500, payer: 'b', note: i % 2 ? 'Coffee' : 'קפה', split: { mode: 'only', who: 'b' }, date: `2026-03-0${i + 1}` })))
    const h = habits([...recs, ...coffee], '2026-03-10')
    expect(h[0].key).toBe('קפה')
    expect(h[0].owner).toBe('b')
    expect(h[0].count).toBe(12)
    expect(h[0].total).toBe(18000)
    expect(h[0].activeDays).toBe(6)
  })
  it('one-off item is not a habit', () => {
    expect(habits([mk({ amountMinor: 100, note: 'מתנה', split: { mode: 'only', who: 'a' } })], '2026-03-10')).toHaveLength(0)
  })
})
