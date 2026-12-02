// Pretend data for the private test workspace (#/workspace). Never touches real data.
import type { PID, Rec, State, Split } from './types'
import { addDays, todayStr } from './money'
import { CATEGORIES } from './categories'
const defaultCatDefaults = () => Object.fromEntries(CATEGORIES.map((c) => [c.id, c.def]))

const EQ: Split = { mode: 'equal' }
const only = (who: PID): Split => ({ mode: 'only', who })

export function seedWorkspace(): State {
  const today = todayStr()
  const stamp = Date.now() - 100000
  const recs: Record<string, Rec> = {}
  let n = 0
  const add = (dayOffset: number, o: { amount: number; cur: string; rate: number; payer: PID; cat: string; split?: Split; note: string; country: string; city: string; kind?: 'payment' }) => {
    const id = `seed-${++n}`
    recs[id] = {
      id, kind: o.kind ?? 'expense', amountMinor: Math.round(o.amount * 100), currency: o.cur, rate: o.rate, payer: o.payer, category: o.cat,
      split: o.split ?? EQ, note: o.note, date: addDays(today, dayOffset), country: o.country, city: o.city, updatedAt: stamp + n,
    }
  }
  const TH = { cur: 'THB', rate: 0.105, country: 'תאילנד' }
  const BKK = { ...TH, city: 'בנגקוק' }
  const CM = { ...TH, city: 'צ׳יאנג מאי' }
  const JP = { cur: 'JPY', rate: 0.024, country: 'יפן', city: 'טוקיו' }
  add(-9, { ...BKK, amount: 2400, payer: 'a', cat: 'lodging', note: 'מלון 3 לילות' })
  add(-9, { ...BKK, amount: 180, payer: 'b', cat: 'food', note: 'פאד תאי' })
  add(-9, { ...BKK, amount: 120, payer: 'a', cat: 'transport', note: 'מונית משדה התעופה' })
  add(-8, { ...BKK, amount: 450, payer: 'b', cat: 'food', note: 'ארוחת ערב' })
  add(-8, { ...BKK, amount: 300, payer: 'a', cat: 'activities', note: 'כניסה למקדש' })
  add(-8, { ...BKK, amount: 90, payer: 'b', cat: 'personal', split: only('b'), note: 'תספורת' })
  add(-7, { ...BKK, amount: 650, payer: 'a', cat: 'groceries', note: 'סופר' })
  add(-7, { ...BKK, amount: 1200, payer: 'b', cat: 'shopping', split: only('b'), note: 'בגדים' })
  add(-6, { ...CM, amount: 1800, payer: 'a', cat: 'transport', note: 'רכבת ללילה' })
  add(-6, { ...CM, amount: 90, payer: 'a', cat: 'food', note: 'קפה', split: only('a') })
  add(-5, { ...CM, amount: 3200, payer: 'b', cat: 'lodging', note: 'צימר 4 לילות', split: { mode: 'percent', a: 60, b: 40 } })
  add(-5, { ...CM, amount: 350, payer: 'a', cat: 'food', note: 'ארוחת ערב, היא אכלה פי 2', split: { mode: 'shares', a: 1, b: 2 } })
  add(-4, { ...CM, amount: 1500, payer: 'a', cat: 'activities', note: 'סיור פילים' })
  add(-4, { ...CM, amount: 60, payer: 'b', cat: 'food', note: 'גלידה' })
  add(-3, { ...CM, amount: 400, payer: 'b', cat: 'comms', note: 'כרטיס סים' })
  add(-3, { ...CM, amount: 220, payer: 'a', cat: 'food', note: 'בירות' })
  add(-2, { ...JP, amount: 8000, payer: 'a', cat: 'transport', note: 'רכבת מהשדה' })
  add(-2, { ...JP, amount: 12000, payer: 'b', cat: 'lodging', note: 'הוסטל לילה' })
  add(-1, { ...JP, amount: 3200, payer: 'a', cat: 'food', note: 'ראמן' })
  add(-1, { ...JP, amount: 1500, payer: 'b', cat: 'food', note: 'קפה ומאפה' })
  add(-1, { ...JP, amount: 2500, payer: 'a', cat: 'activities', note: 'מוזיאון' })
  add(0, { ...JP, amount: 900, payer: 'a', cat: 'transport', note: 'מטרו' })
  add(0, { ...JP, amount: 4800, payer: 'b', cat: 'food', note: 'סושי' })
  add(-3, { cur: 'ILS', rate: 1, country: 'תאילנד', city: 'צ׳יאנג מאי', amount: 150, payer: 'b', cat: 'settle', split: only('a'), note: 'התחשבנות', kind: 'payment' })
  // A personal coffee habit for the partner (1-2 a day) + a few personal items for demoing the habits view
  for (let day = -13; day <= 0; day++) {
    const place = day < -2 ? { ...TH, city: day < -5 ? 'בנגקוק' : 'צ׳יאנג מאי' } : { ...JP }
    const price = place.cur === 'THB' ? 65 + (day % 3) * 5 : 480
    add(day, { ...place, amount: price, payer: 'b', cat: 'food', split: only('b'), note: 'קפה' })
    if (day % 2 === 0) add(day, { ...place, amount: price + 10, payer: 'b', cat: 'food', split: only('b'), note: 'קפה אחר הצהריים' })
  }
  for (const day of [-12, -9, -6, -3, -1]) add(day, { ...BKK, amount: 120, payer: 'a', cat: 'food', split: only('a'), note: 'בירה' })
  add(-4, { ...CM, amount: 250, payer: 'b', cat: 'activities', split: only('b'), note: 'עיסוי' })
  return {
    meta: { names: { a: 'דני', b: 'נועה' }, home: 'ILS', favorites: ['THB', 'JPY', 'USD', 'EUR'], catDefaults: defaultCatDefaults(), dailyBudgetMinor: 35000, recurring: [], updatedAt: stamp },
    records: recs,
    device: {
      me: 'a', setupDone: true, country: 'יפן', city: 'טוקיו', lastCurrency: 'JPY', lastPayer: 'a',
      rates: { THB: { rate: 0.105, at: Date.now() }, JPY: { rate: 0.024, at: Date.now() }, USD: { rate: 3.6, at: Date.now() } },
      countryCurrency: { 'תאילנד': 'THB', 'יפן': 'JPY' }, theme: 'auto', sync: { secret: '', rev: 0, lastAt: 0 }, dirty: [], metaDirty: false,
    },
  }
}
