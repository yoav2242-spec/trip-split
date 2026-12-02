import type { Meta, Rec } from './types'
import { daysBetween, homeMinor, sharesOf, todayStr } from './money'

export interface Bucket { key: string; total: number; count: number; days: number }

export function expensesOnly(recs: Rec[]): Rec[] {
  return recs.filter((r) => !r.deleted && r.kind === 'expense')
}

function group(recs: Rec[], keyOf: (r: Rec) => string): Bucket[] {
  const m = new Map<string, { total: number; count: number; days: Set<string> }>()
  for (const r of recs) {
    const k = keyOf(r) || '—'
    const b = m.get(k) ?? { total: 0, count: 0, days: new Set<string>() }
    b.total += homeMinor(r)
    b.count++
    b.days.add(r.date)
    m.set(k, b)
  }
  return [...m.entries()].map(([key, b]) => ({ key, total: b.total, count: b.count, days: b.days.size })).sort((x, y) => y.total - x.total)
}

export interface Summary {
  total: number
  count: number
  days: number
  perDayAvg: number
  byDay: Bucket[]
  byCategory: Bucket[]
  byCountry: Bucket[]
  byCity: Bucket[]
  share: { a: number; b: number }
  paid: { a: number; b: number }
}

export function summarize(all: Rec[]): Summary {
  const recs = expensesOnly(all)
  const byDay = group(recs, (r) => r.date).sort((x, y) => y.key.localeCompare(x.key))
  const total = recs.reduce((n, r) => n + homeMinor(r), 0)
  const share = { a: 0, b: 0 }
  const paid = { a: 0, b: 0 }
  for (const r of recs) {
    const s = sharesOf(r)
    share.a += s.a
    share.b += s.b
    paid[r.payer] += homeMinor(r)
  }
  let days = byDay.length
  if (byDay.length) days = Math.max(byDay.length, daysBetween(byDay[byDay.length - 1].key, byDay[0].key) + 1)
  return {
    total, count: recs.length, days, perDayAvg: days ? Math.round(total / days) : 0, byDay,
    byCategory: group(recs, (r) => r.category), byCountry: group(recs, (r) => r.country), byCity: group(recs, (r) => (r.city ? `${r.city}${r.country ? ' · ' + r.country : ''}` : '')),
    share, paid,
  }
}

export interface Budget { dailyMinor: number; spentToday: number; left: number; mode: 'trip' | 'daily'; daysLeft?: number }

export function budgetStatus(meta: Meta, all: Rec[], today = todayStr()): Budget | null {
  const recs = expensesOnly(all)
  const spentToday = recs.filter((r) => r.date === today).reduce((n, r) => n + homeMinor(r), 0)
  if (meta.tripBudgetMinor && meta.tripEnd) {
    const before = recs.filter((r) => r.date < today).reduce((n, r) => n + homeMinor(r), 0)
    const daysLeft = Math.max(1, daysBetween(today, meta.tripEnd) + 1)
    const dailyMinor = Math.round((meta.tripBudgetMinor - before) / daysLeft)
    return { dailyMinor, spentToday, left: dailyMinor - spentToday, mode: 'trip', daysLeft }
  }
  if (meta.dailyBudgetMinor) return { dailyMinor: meta.dailyBudgetMinor, spentToday, left: meta.dailyBudgetMinor - spentToday, mode: 'daily' }
  return null
}

export interface Frequent { key: string; rec: Rec; count: number }
/** The most repeated past expenses, for one-tap repeat. */
export function frequent(all: Rec[], limit = 4): Frequent[] {
  const m = new Map<string, Frequent>()
  const recs = expensesOnly(all).sort((x, y) => y.updatedAt - x.updatedAt).slice(0, 400)
  for (const r of recs) {
    if (r.id.startsWith('rec-')) continue
    const key = [r.amountMinor, r.currency, r.category, r.payer, r.split.mode, r.split.who ?? '', r.split.a ?? '', r.note].join('|')
    const f = m.get(key)
    if (f) f.count++
    else m.set(key, { key, rec: r, count: 1 })
  }
  return [...m.values()].filter((f) => f.count >= 2).sort((x, y) => y.count - x.count || y.rec.updatedAt - x.rec.updatedAt).slice(0, limit)
}

// ---------- shared / personal scope ----------
export type Scope = 'all' | 'shared' | 'personal'
export type PersonSel = 'both' | 'a' | 'b'

/** Who a personal expense belongs to (the person who bears the whole cost), or undefined for shared. */
export const personalOwner = (r: Rec): 'a' | 'b' | undefined => (r.split.mode === 'only' ? r.split.who : undefined)

export function filterScope(all: Rec[], scope: Scope, person: PersonSel = 'both'): Rec[] {
  const recs = expensesOnly(all)
  if (scope === 'all') return recs
  if (scope === 'shared') return recs.filter((r) => !personalOwner(r))
  return recs.filter((r) => {
    const o = personalOwner(r)
    return !!o && (person === 'both' || o === person)
  })
}

// ---------- habits ----------
const SYN: Array<[string, string[]]> = [
  ['קפה', ['קפה', 'coffee', 'קפוצ', 'אספרסו', 'לאטה', 'latte', 'cappuccino', 'cafe', 'café']],
  ['אלכוהול', ['בירה', 'beer', 'יין', 'wine', 'קוקטייל', 'cocktail', 'וויסקי', 'whisky', 'וודקה', 'vodka', 'אלכוהול', 'drinks']],
  ['גלידה', ['גלידה', 'ice cream', 'gelato']],
  ['חטיפים', ['חטיף', 'snack', 'שוקולד', 'chocolate', 'ממתק', 'candy']],
  ['סיגריות', ['סיגרי', 'cigarette', 'טבק']],
  ['מים ושתייה', ['מים', 'water', 'שתיה', 'שתייה', 'קולה', 'coke', 'מיץ', 'juice', 'סמולי', 'smoothie']],
  ['עיסוי וספא', ['עיסוי', 'massage', 'ספא', 'spa']],
  ['תספורת וטיפוח', ['תספורת', 'מספרה', 'haircut', 'barber', 'איפור', 'קוסמטיקה']],
]
export function habitKey(r: Rec): string {
  const t = r.note.toLowerCase()
  for (const [label, stems] of SYN) if (stems.some((s) => t.includes(s))) return label
  if (r.note.trim()) {
    const w = t.split(/[\s,.;]+/).filter((x) => x.length > 2)[0]
    if (w) return w
  }
  return r.category
}

export interface Habit {
  key: string
  owner: 'a' | 'b'
  entries: Rec[]
  count: number
  total: number // home minor, whole range
  activeDays: number
  perDay: number // average spend per day over the range
  perWeekCount: number
  last30: number
  prev30: number
  trend: number | null // % change last30 vs prev30
}

export function habits(all: Rec[], today = todayStr()): Habit[] {
  const recs = filterScope(all, 'personal')
  const groups = new Map<string, Rec[]>()
  for (const r of recs) {
    const k = `${personalOwner(r)}|${habitKey(r)}`
    const g = groups.get(k) ?? []
    g.push(r)
    groups.set(k, g)
  }
  const out: Habit[] = []
  for (const [k, entries] of groups) {
    const days = new Set(entries.map((e) => e.date))
    if (entries.length < 3 && days.size < 2) continue // not a habit (yet)
    const [owner, key] = [k.slice(0, 1) as 'a' | 'b', k.slice(2)]
    const dates = entries.map((e) => e.date).sort()
    const range = Math.max(1, daysBetween(dates[0], today) + 1)
    const total = entries.reduce((n, e) => n + homeMinor(e), 0)
    const sumRange = (from: number, to: number) => entries.filter((e) => { const d = daysBetween(e.date, today); return d >= from && d < to }).reduce((n, e) => n + homeMinor(e), 0)
    const last30 = sumRange(0, 30)
    const prev30 = sumRange(30, 60)
    out.push({
      key, owner, entries: entries.sort((x, y) => y.date.localeCompare(x.date) || y.updatedAt - x.updatedAt), count: entries.length, total, activeDays: days.size,
      perDay: Math.round(total / range), perWeekCount: Math.round((entries.length / range) * 7 * 10) / 10, last30, prev30,
      trend: prev30 > 0 ? Math.round(((last30 - prev30) / prev30) * 100) : null,
    })
  }
  return out.sort((x, y) => y.total - x.total)
}
