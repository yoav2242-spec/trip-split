import type { PID, Rec, Split } from './types'

export const toMinor = (n: number) => Math.round(n * 100)
export const fromMinor = (m: number) => m / 100
export const homeMinor = (r: Pick<Rec, 'amountMinor' | 'rate'>) => Math.round(r.amountMinor * r.rate)
export const other = (p: PID): PID => (p === 'a' ? 'b' : 'a')

export function fmt(minor: number) {
  const v = Math.abs(minor) / 100
  return v.toLocaleString('he-IL', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })
}

const SYMBOLS: Record<string, string> = { ILS: '₪', USD: '$', EUR: '€', GBP: '£', JPY: '¥', THB: '฿', KRW: '₩', INR: '₹', VND: '₫', TRY: '₺', PHP: '₱' }
export const sym = (c: string) => SYMBOLS[c] ?? c

/** Fraction (0..1) of the cost that person A bears. */
export function aFraction(split: Split, amountMinor: number): number {
  const a = split.a ?? 0
  const b = split.b ?? 0
  switch (split.mode) {
    case 'equal': return 0.5
    case 'percent': return a + b > 0 ? a / (a + b) : 0.5
    case 'shares': return a + b > 0 ? a / (a + b) : 0.5
    case 'exact': return amountMinor > 0 ? Math.min(1, Math.max(0, a / amountMinor)) : 0.5
    case 'only': return split.who === 'a' ? 1 : 0
  }
}

/** Each person's share in home currency minor units; always sums to the total. */
export function sharesOf(r: Pick<Rec, 'amountMinor' | 'rate' | 'split'>): { a: number; b: number } {
  const total = homeMinor(r)
  const a = Math.round(total * aFraction(r.split, r.amountMinor))
  return { a, b: total - a }
}

/** Positive = B owes A more because of this record. */
export function effect(r: Rec): number {
  const s = sharesOf(r)
  return r.payer === 'a' ? s.b : -s.a
}

/** Net: positive means B owes A; negative means A owes B. */
export function balance(records: Iterable<Rec>): number {
  let n = 0
  for (const r of records) if (!r.deleted) n += effect(r)
  return n
}

export function describeSplit(s: Split, names: { a: string; b: string }): string {
  switch (s.mode) {
    case 'equal': return 'חצי-חצי'
    case 'percent': return `${s.a}% / ${s.b}%`
    case 'shares': return `חלקים ${s.a}:${s.b}`
    case 'exact': return `${names.a} ${(s.a ?? 0) / 100} · ${names.b} ${(s.b ?? 0) / 100}`
    case 'only': return `רק ${s.who === 'a' ? names.a : names.b}`
  }
}

export const todayStr = (d = new Date()) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export const addDays = (date: string, n: number) => {
  const d = new Date(date + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return todayStr(d)
}
export const daysBetween = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000)
