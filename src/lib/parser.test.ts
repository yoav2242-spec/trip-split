import { describe, expect, it } from 'vitest'
import { parseText, type ParseCtx } from './parser'

// I am "יואב" (a), partner is "מיכל" (b)
const ctx: ParseCtx = { names: { a: 'יואב', b: 'מיכל' }, me: 'a', defaultCurrency: 'THB', catDefaults: { personal: 'payer', settle: 'other' }, today: '2026-03-10' }
const ctxB: ParseCtx = { ...ctx, me: 'b' }
const one = (t: string, c = ctx) => parseText(t, c)[0]

describe('amounts and currencies', () => {
  const cases: Array<[string, number, string]> = [
    ['שילמתי 120 על ארוחת ערב, חלקנו שווה', 12000, 'THB'],
    ['היא שילמה 45 דולר על מונית, אני חייב לה הכול', 4500, 'USD'],
    ['50 יורו קפה רק אני', 5000, 'EUR'],
    ['מלון 800 באט, 60/40', 80000, 'THB'],
    ['I paid 30 USD for dinner', 3000, 'USD'],
    ['coffee 4.5 EUR', 450, 'EUR'],
    ['taxi $12', 1200, 'USD'],
    ['120$ pizza', 12000, 'USD'],
    ['€25 museum tickets', 2500, 'EUR'],
    ['לאנץ׳ 90 שקל', 9000, 'ILS'],
    ['סופר 35 ש"ח', 3500, 'ILS'],
    ['מונית 1,200 ין', 120000, 'JPY'],
    ['ramen 1500 yen', 150000, 'JPY'],
    ['בירה 80 באט', 8000, 'THB'],
    ['50₪ גלידה', 5000, 'ILS'],
    ['ארוחה 12.5 דולר', 1250, 'USD'],
    ['ארוחה 12,5 יורו', 1250, 'EUR'],
    ['2k דונג אוכל', 200000, 'VND'],
    ['hotel 2500 thb', 250000, 'THB'],
    ['טוק טוק 100', 10000, 'THB'],
    ['מתנות 40 פאונד', 4000, 'GBP'],
    ['taxi 15 CHF', 1500, 'CHF'],
    ['שילמתי 300 רופי על קפה', 30000, 'INR'],
    ['דלק 200 וון', 20000, 'KRW'],
  ]
  for (const [text, amount, cur] of cases) {
    it(text, () => {
      const p = one(text)
      expect(p.amountMinor).toBe(amount)
      expect(p.currency).toBe(cur)
    })
  }
})

describe('payer and split', () => {
  it('paid and split equal', () => {
    const p = one('שילמתי 120 על ארוחת ערב, חלקנו שווה')
    expect(p.payer).toBe('a')
    expect(p.split.mode).toBe('equal')
    expect(p.category).toBe('food')
    expect(p.unclear).toEqual([])
  })
  it('she paid, I owe her everything', () => {
    const p = one('היא שילמה 45 דולר על מונית, אני חייב לה הכול')
    expect(p.payer).toBe('b')
    expect(p.split).toEqual({ mode: 'only', who: 'a' })
    expect(p.category).toBe('transport')
    expect(p.currency).toBe('USD')
  })
  it('only me', () => {
    const p = one('50 יורו קפה רק אני')
    expect(p.payer).toBe('a')
    expect(p.split).toEqual({ mode: 'only', who: 'a' })
    expect(p.category).toBe('food')
  })
  it('60/40 with payer first', () => {
    const p = one('מלון 800 באט, 60/40')
    expect(p.split).toEqual({ mode: 'percent', a: 60, b: 40 })
    expect(p.category).toBe('lodging')
  })
  it('60/40 when partner paid', () => {
    const p = one('היא שילמה מלון 800 באט 60/40')
    expect(p.payer).toBe('b')
    expect(p.split).toEqual({ mode: 'percent', a: 40, b: 60 })
  })
  it('percent with names', () => {
    const p = one('מלון 1000 אני 70% והיא 30%')
    expect(p.split).toEqual({ mode: 'percent', a: 70, b: 30 })
    expect(p.amountMinor).toBe(100000)
  })
  it('percent by name', () => {
    const p = one('hotel 500 usd michal 25%', { ...ctx, names: { a: 'yoav', b: 'michal' } })
    expect(p.split).toEqual({ mode: 'percent', a: 75, b: 25 })
  })
  it('english: she paid, I owe her everything', () => {
    const p = one('she paid 45 dollars for a taxi, I owe her everything')
    expect(p.payer).toBe('b')
    expect(p.split).toEqual({ mode: 'only', who: 'a' })
    expect(p.category).toBe('transport')
  })
  it('english: I paid for her', () => {
    const p = one('I paid 20 euro for her coffee')
    expect(p.payer).toBe('a')
    expect(p.split).toEqual({ mode: 'only', who: 'b' })
  })
  it('hebrew: paid for her', () => {
    const p = one('שילמתי עליה 60 שקל על קפה')
    expect(p.payer).toBe('a')
    expect(p.split).toEqual({ mode: 'only', who: 'b' })
  })
  it('hebrew: she owes me everything', () => {
    const p = one('שילמתי 90 על ספא, היא חייבת לי הכל')
    expect(p.payer).toBe('a')
    expect(p.split).toEqual({ mode: 'only', who: 'b' })
  })
  it('shares: she ate x2', () => {
    const p = one('ארוחה 300 באט, היא אכלה פי 2')
    expect(p.split).toEqual({ mode: 'shares', a: 1, b: 2 })
    expect(p.amountMinor).toBe(30000)
  })
  it('shares: english', () => {
    const p = one('dinner 90 usd, she ate x2')
    expect(p.split).toEqual({ mode: 'shares', a: 1, b: 2 })
    expect(p.amountMinor).toBe(9000)
  })
  it('shares ratio', () => {
    const p = one('pizza 60 eur 1:2')
    expect(p.split).toEqual({ mode: 'shares', a: 1, b: 2 })
  })
  it('exact amounts', () => {
    const p = one('ארוחה אני 30 והיא 20 דולר')
    expect(p.split).toEqual({ mode: 'exact', a: 3000, b: 2000 })
    expect(p.amountMinor).toBe(5000)
    expect(p.currency).toBe('USD')
  })
  it('she owes N', () => {
    const p = one('שילמתי 100 על ארוחה, היא חייבת לי 30')
    expect(p.amountMinor).toBe(10000)
    expect(p.split).toEqual({ mode: 'exact', a: 7000, b: 3000 })
    expect(p.payer).toBe('a')
  })
  it('personal word', () => {
    const p = one('קניות אישיות 200 שקל')
    expect(p.split).toEqual({ mode: 'only', who: 'a' })
    expect(p.category).toBe('shopping')
  })
  it('only her', () => {
    const p = one('only her 30 usd massage')
    expect(p.split).toEqual({ mode: 'only', who: 'b' })
    expect(p.category).toBe('activities')
  })
  it('equal english', () => {
    const p = one('lunch 15 euro split equally')
    expect(p.split.mode).toBe('equal')
  })
  it('half half', () => {
    const p = one('חצי חצי 70 באט פיצה')
    expect(p.split.mode).toBe('equal')
    expect(p.category).toBe('food')
  })
  it('50/50', () => {
    const p = one('מונית 40 דולר 50/50')
    expect(p.split.mode).toBe('equal')
    expect(p.amountMinor).toBe(4000)
  })
  it('payer by name', () => {
    const p = one('מיכל שילמה 70 יורו על סיור')
    expect(p.payer).toBe('b')
    expect(p.category).toBe('activities')
  })
  it('my own name as payer', () => {
    const p = one('יואב שילם 70 יורו על סיור')
    expect(p.payer).toBe('a')
  })
  it('perspective of partner phone', () => {
    const p = one('שילמתי 120 על ארוחת ערב', ctxB)
    expect(p.payer).toBe('b')
  })
  it('perspective: I owe her (partner phone)', () => {
    const p = one('היא שילמה 45 דולר על מונית, אני חייב לה הכול', ctxB)
    expect(p.payer).toBe('a')
    expect(p.split).toEqual({ mode: 'only', who: 'b' })
  })
  it('we paid is unclear payer', () => {
    const p = one('שילמנו 100 על ארוחה')
    expect(p.unclear).toContain('payer')
  })
  it('default payer is me when unstated', () => {
    expect(one('קפה 20').payer).toBe('a')
  })
})

describe('categories', () => {
  const cases: Array<[string, string]> = [
    ['מונית 50', 'transport'], ['uber 12 usd', 'transport'], ['אוטובוס 20', 'transport'], ['טיסה 400 דולר', 'transport'],
    ['מלון 100', 'lodging'], ['hostel 20 eur', 'lodging'], ['airbnb 300', 'lodging'], ['לינה בהוסטל 80', 'lodging'],
    ['סופר 100', 'groceries'], ['קניות בסופר 120', 'groceries'], ['groceries 40 eur', 'groceries'],
    ['ארוחת צהריים 70', 'food'], ['קפה 30', 'food'], ['dinner 40', 'food'], ['בירה 25', 'food'], ['pizza 10 eur', 'food'], ['במסעדה 200', 'food'],
    ['כרטיסים למוזיאון 60', 'activities'], ['סיור 100', 'activities'], ['tour 30 usd', 'activities'], ['צלילה 500', 'activities'], ['massage 20', 'activities'],
    ['חולצה 80', 'shopping'], ['gift 20 eur', 'shopping'], ['souvenirs 15', 'shopping'], ['shopping 100', 'shopping'],
    ['בית מרקחת 40', 'health'], ['pharmacy 15', 'health'],
    ['סים 50', 'comms'], ['wifi 10', 'comms'],
    ['ויזה 100 דולר', 'fees'], ['atm fee 5', 'fees'],
    ['תספורת 60', 'personal'],
    ['בלה בלה 99', 'other'],
  ]
  for (const [t, c] of cases) it(`${t} -> ${c}`, () => expect(one(t).category).toBe(c))

  it('unknown category is flagged', () => {
    expect(one('משהו 99').unclear).toContain('category')
  })
  it('personal category defaults to payer', () => {
    expect(one('תספורת 60').split).toEqual({ mode: 'only', who: 'a' })
  })
})

describe('missing and dates', () => {
  it('no amount asks a question', () => {
    const p = one('קפה עם מיכל')
    expect(p.amountMinor).toBeUndefined()
    expect(p.unclear).toContain('amount')
    expect(p.question).toBeTruthy()
  })
  it('yesterday', () => {
    expect(one('אתמול 50 דולר מונית').date).toBe('2026-03-09')
    expect(one('taxi 20 yesterday').date).toBe('2026-03-09')
  })
  it('day before yesterday', () => {
    expect(one('שלשום מלון 300').date).toBe('2026-03-08')
  })
  it('note keeps the description', () => {
    expect(one('שילמתי 120 על ארוחת ערב, חלקנו שווה').note).toContain('ארוחת ערב')
  })
})

describe('several expenses in one sentence', () => {
  it('hebrew with ו', () => {
    const r = parseText('מונית 45 וקפה 20', ctx)
    expect(r).toHaveLength(2)
    expect(r[0].amountMinor).toBe(4500)
    expect(r[0].category).toBe('transport')
    expect(r[1].amountMinor).toBe(2000)
    expect(r[1].category).toBe('food')
  })
  it('english with and', () => {
    const r = parseText('taxi 45 and coffee 20', ctx)
    expect(r).toHaveLength(2)
    expect(r[1].category).toBe('food')
  })
  it('comma', () => {
    const r = parseText('מונית 45 דולר, קפה 20', ctx)
    expect(r).toHaveLength(2)
    expect(r[1].currency).toBe('USD') // inherited
  })
  it('payer inherited', () => {
    const r = parseText('היא שילמה על מונית 45 ועל קפה 20', ctx)
    expect(r).toHaveLength(2)
  })
  it('trailing split is not a new expense', () => {
    const r = parseText('מלון 800 באט, 60/40', ctx)
    expect(r).toHaveLength(1)
    const r2 = parseText('שילמתי 120 על ארוחת ערב, חלקנו שווה', ctx)
    expect(r2).toHaveLength(1)
  })
  it('exact pair is not split in two', () => {
    expect(parseText('ארוחה אני 30 והיא 20 דולר', ctx)).toHaveLength(1)
    expect(parseText('dinner I 30 and she 20 usd', ctx)).toHaveLength(1)
  })
})

describe('personal phrasing and names', () => {
  it('only a named partner', () => {
    const p = one('קפה 15 שקל, רק מיכל')
    expect(p.amountMinor).toBe(1500)
    expect(p.split).toEqual({ mode: 'only', who: 'b' })
    expect(p.category).toBe('food')
    expect(parseText('קפה 15 שקל, רק מיכל', ctx)).toHaveLength(1)
  })
  it('only my own name', () => {
    expect(one('קפה 15 רק יואב').split).toEqual({ mode: 'only', who: 'a' })
  })
  it('bought for myself', () => {
    const p = one('קניתי לעצמי חולצה 80 שקל')
    expect(p.payer).toBe('a')
    expect(p.split).toEqual({ mode: 'only', who: 'a' })
    expect(p.category).toBe('shopping')
  })
  it('she bought for herself', () => {
    const p = one('היא קנתה לעצמה גלידה 20 באט')
    expect(p.payer).toBe('b')
    expect(p.split).toEqual({ mode: 'only', who: 'b' })
  })
  it('english for myself / for her name', () => {
    expect(one('bought a shirt for myself 30 eur').split).toEqual({ mode: 'only', who: 'a' })
    expect(one('coffee 3 eur for michal', { ...ctx, names: { a: 'yoav', b: 'michal' } }).split).toEqual({ mode: 'only', who: 'b' })
  })
  it('names as payers', () => {
    const c2 = { ...ctx, names: { a: 'מאיה', b: 'דן' }, me: 'b' as const }
    expect(one('מאיה שילמה 50 דולר על קפה', c2).payer).toBe('a')
    expect(one('דן שילם 50 דולר על קפה', c2).payer).toBe('b')
  })
})
