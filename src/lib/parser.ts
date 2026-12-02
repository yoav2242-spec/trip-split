// Rule-based parser for free-text expenses (Hebrew + English). Works fully offline, no AI.
import type { CatDefault, PID, Split } from './types'
import { addDays, other as otherOf, toMinor, todayStr } from './money'
import { CURRENCY_CODES } from './currencies'

export interface ParseCtx {
  names: { a: string; b: string }
  me: PID
  defaultCurrency: string
  catDefaults: Record<string, CatDefault>
  today?: string
}

export type Unclear = 'amount' | 'category' | 'payer' | 'split'

export interface Parsed {
  amountMinor?: number
  currency: string
  currencyExplicit: boolean
  payer: PID
  payerExplicit: boolean
  category: string
  categoryFound: boolean
  split: Split
  splitExplicit: boolean
  note: string
  date?: string
  unclear: Unclear[]
  question?: string
}

// ---------- helpers ----------
const L = '\\p{L}\\p{N}'
const wrap = (src: string, flags = 'iu') => new RegExp(`(?<![${L}])(?:${src})(?![${L}])`, flags)
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const SELF = ['אני', 'אותי', 'שלי', 'עליי', 'עלי', 'לי', 'בשבילי', 'i', 'me', 'my', 'myself', 'mine']
const OTHER = ['היא', 'הוא', 'אותה', 'אותו', 'שלה', 'שלו', 'לה', 'לו', 'עליה', 'עליו', 'בשבילה', 'בשבילו', 'she', 'he', 'her', 'him', 'his', 'hers']

function normalize(t: string): string {
  return t
    .replace(/[֑-ׇ]/g, '')
    .replace(/[״”“]/g, '"')
    .replace(/[׳’‘`]/g, "'")
    .replace(/‏|‎/g, '')
    .toLowerCase()
}

const NUMW: Record<string, number> = {
  אחד: 1, אחת: 1, שניים: 2, שתיים: 2, שנים: 2, שתים: 2, שלוש: 3, שלושה: 3, ארבע: 4, ארבעה: 4, חמש: 5, חמישה: 5, שש: 6, שישה: 6,
  שבע: 7, שבעה: 7, שמונה: 8, תשע: 9, תשעה: 9, עשר: 10, עשרה: 10, עשרים: 20, שלושים: 30, ארבעים: 40, חמישים: 50, שישים: 60,
  שבעים: 70, שמונים: 80, תשעים: 90, מאה: 100, מאתיים: 200, אלף: 1000, אלפיים: 2000,
}

// ---------- currencies ----------
const CUR_ALIASES: Array<[string, string]> = [
  ['דולר אוסטרלי|aud|australian dollars?', 'AUD'],
  ['דולר קנדי|cad|canadian dollars?', 'CAD'],
  ['דולר סינגפורי|sgd', 'SGD'],
  ['לירה שטרלינג|פאונד|פאונדים|£|gbp|pounds?|quid', 'GBP'],
  ['דולר|דולרים|דולארים|\\$|usd|dollars?|bucks?', 'USD'],
  ['יורו|אירו|€|eur|euros?', 'EUR'],
  ['שקל|שקלים|שקלים חדשים|ש"ח|שח|₪|ils|nis|shekels?|sheqels?', 'ILS'],
  ['באט|בהט|בהאט|฿|thb|baht', 'THB'],
  ['ין|ינים|¥|jpy|yen', 'JPY'],
  ['וון|krw|won|₩', 'KRW'],
  ['דונג|vnd|dong|₫', 'VND'],
  ['רופי|רופי הודית|רופי הודי|inr|rupees?|rs|₹', 'INR'],
  ['רופיה|idr|rupiah', 'IDR'],
  ['רינגיט|myr|ringgit', 'MYR'],
  ['פזו|פסו|mxn|pesos?', 'MXN'],
  ['פרנק|פרנקים|chf|francs?', 'CHF'],
  ['לירה|לירות|try|lira', 'TRY'],
  ['דירהאם|דירהם|aed|dirhams?', 'AED'],
  ['זלוטי|pln|zloty', 'PLN'],
  ['פורינט|huf|forint', 'HUF'],
  ['יואן|cny|yuan|rmb', 'CNY'],
  ['כתר|כתרים|sek|nok|dkk|czk|krona|kronor|crowns?', 'SEK'],
  ['קיפ|lak|kip', 'LAK'],
  ['ריאל|brl|reais|real', 'BRL'],
  ['ראנד|zar|rand', 'ZAR'],
  ['לארי|gel|lari', 'GEL'],
  ['דינר|jod|dinar', 'JOD'],
]
const LOWER_CODES = new Set(['usd', 'eur', 'gbp', 'thb', 'jpy', 'ils', 'nis', 'krw', 'inr', 'vnd', 'aud', 'cad', 'chf', 'idr', 'myr', 'sgd', 'cny'])
const CUR_RE = CUR_ALIASES.map(([src, code]) => ({ re: new RegExp(`(?<![${L}])${code === 'JPY' ? '' : '[בולהו]?-?'}(?:${src})(?![${L}])`, 'iu'), code }))
// symbols are matched without word boundaries
const SYMBOLS: Array<[RegExp, string]> = [
  [/\$/, 'USD'], [/€/, 'EUR'], [/£/, 'GBP'], [/₪/, 'ILS'], [/฿/, 'THB'], [/¥/, 'JPY'], [/₩/, 'KRW'], [/₹/, 'INR'], [/₫/, 'VND'],
]

// ---------- categories ----------
const KEYWORDS: Record<string, Array<[string, number]>> = {
  food: words('אוכל ארוחה ארוחת ארוחות מסעדה מסעדת קפה קפוצינו אספרסו לאטה בירה יין שתיה שתייה משקה משקאות פיצה המבורגר סושי נודלס פאד גלידה קינוח בראנץ בראנץ\' פלאפל שווארמה חומוס מאפה מאפים לחם? קוקטייל קוקטיילים ברים בר פאב תה מיץ סמולי טעימות צהריים בוקר food dinner lunch breakfast brunch restaurant coffee cafe café beer wine drinks drink pizza burger sushi snack snacks ice dessert pub noodles meal tea juice smoothie cocktail cocktails street', 1),
  groceries: words('סופר סופרמרקט מכולת ירקות פירות מצרכים שוק מינימרקט 7eleven 7-eleven סבנאלבן supermarket groceries grocery market minimart mart tesco lotus', 3),
  transport: words('מונית מוניות טקסי גראב grab uber אובר בולט bolt אוטובוס אוטובוסים רכבת מטרו טוק טוקטוק טיסה טיסות מעבורת קטנוע אופנוע השכרת דלק בנזין חניה אגרה נסיעה נסיעות הסעה שאטל אופניים ריקשה אוטו רכב taxi cab bus train metro subway flight flights ferry scooter motorbike gas fuel petrol parking toll ride shuttle tuk tuktuk car bike', 2),
  lodging: words('מלון מלונות הוסטל אכסניה אכסניית צימר דירה אירבנב airbnb בקינג booking לינה בקתה גסטהאוס מגורים שכירות שכ"ד בונגלו וילה hotel hostel guesthouse lodging accommodation apartment villa resort bungalow rent room bnb', 3),
  activities: words('כרטיס כרטיסים סיור סיורים טיול מוזיאון אטרקציה אטרקציות צלילה שנורקל מופע הופעה קולנוע סרט פארק כניסה כניסות מקדש עיסוי מסאז\' ספא סדנה קורס טרק טרקים זיפליין קייאק ticket tickets tour tours museum show concert movie cinema park entrance entry admission temple massage spa diving snorkeling trek hike class workshop activity activities excursion zipline waterpark', 2),
  shopping: words('קניות בגדים חולצה מכנסיים נעליים מתנה מתנות מזכרת מזכרות תיק תכשיט ספר ספרים אלקטרוניקה clothes shirt shoes gift gifts souvenir souvenirs shopping bag book jewelry dress pants mall', 1),
  personal: words('מספרה תספורת קוסמטיקה איפור haircut barber makeup', 2),
  health: words('רופא רופאה תרופה תרופות מרקחת מרפאה חיסון חיסונים ויטמינים שיניים pharmacy medicine doctor hospital clinic vitamins vaccine dentist', 3),
  comms: words('סים esim סלולר אינטרנט גלישה wifi internet sim טלפון חבילה data', 2),
  fees: words('ביטוח ויזה עמלה עמלות משיכה כספומט מס דרכון insurance visa fee fees commission atm tax passport', 2),
}
function words(s: string, weight: number): Array<[string, number]> {
  return s.split(/\s+/).filter(Boolean).map((w) => [w.replace(/\?$/, ''), weight])
}
const KW_MAP = new Map<string, { cat: string; w: number }>()
for (const [cat, list] of Object.entries(KEYWORDS)) for (const [w, wt] of list) KW_MAP.set(normalize(w), { cat, w: wt })

function matchKeyword(tok: string): { cat: string; w: number } | undefined {
  const variants = new Set<string>([tok])
  const addSuffixless = (t: string) => {
    variants.add(t)
    for (const suf of ['ים', 'ות', 'es', 's', 'ה', 'ת']) if (t.endsWith(suf) && t.length > suf.length + 2) variants.add(t.slice(0, -suf.length))
  }
  addSuffixless(tok)
  for (const pre of ['ו', 'ב', 'ל', 'ה', 'מ', 'ש', 'כ', 'וב', 'ול', 'וה', 'וכ', 'שב', 'של']) {
    if (tok.startsWith(pre) && tok.length > pre.length + 2) addSuffixless(tok.slice(pre.length))
  }
  for (const v of variants) {
    const hit = KW_MAP.get(v)
    if (hit) return hit
  }
  return undefined
}

// ---------- main single-clause parser ----------
export function parseOne(raw: string, ctx: ParseCtx): Parsed {
  const today = ctx.today ?? todayStr()
  // mark ISO uppercase codes in the original text before lowercasing
  const marked = raw.replace(/(?<![A-Za-z])[A-Z]{3}(?![A-Za-z])/g, (m) => (CURRENCY_CODES.includes(m) ? ` ‹${m}› ` : m))
  let s = ' ' + normalize(marked) + ' '
  const me = ctx.me
  const them = otherOf(me)

  const nameA = normalize(ctx.names.a).trim()
  const nameB = normalize(ctx.names.b).trim()
  const nameWords = [nameA, nameB].filter((n) => n.length >= 2)
  const SELFS = [...SELF, ...(me === 'a' ? [nameA] : [nameB])].filter((x) => x.length >= 1)
  const OTHERS = [...OTHER, ...(me === 'a' ? [nameB] : [nameA])].filter((x) => x.length >= 1)
  const pidOf = (tok: string): PID | undefined => {
    let t = tok.trim().toLowerCase()
    if (!t) return undefined
    for (const cand of [t, t.startsWith('ו') ? t.slice(1) : '', t.startsWith('ל') || t.startsWith('מ') || t.startsWith('ש') ? t.slice(1) : '']) {
      if (!cand) continue
      if (SELFS.includes(cand)) return me
      if (OTHERS.includes(cand)) return them
      if (nameWords.includes(cand)) return cand === nameA ? 'a' : 'b'
    }
    return undefined
  }
  const WHO = [...SELFS, ...OTHERS].sort((x, y) => y.length - x.length).map(esc).join('|')
  const WHOG = `[ו]?(?:${WHO})`

  const take = (re: RegExp): RegExpMatchArray | null => {
    const m = s.match(re)
    if (m && m.index !== undefined) s = s.slice(0, m.index) + ' ¤ ' + s.slice(m.index + m[0].length)
    return m
  }
  const eat = (re: RegExp): RegExpMatchArray | null => {
    const m = s.match(re)
    if (m && m.index !== undefined) s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)
    return m
  }

  let date: string | undefined
  if (eat(wrap('שלשום|שלשום|the day before yesterday'))) date = addDays(today, -2)
  else if (eat(wrap('אתמול|yesterday'))) date = addDays(today, -1)
  else if (eat(wrap('היום|today'))) date = today

  // ----- currency -----
  let currency = ctx.defaultCurrency
  let currencyExplicit = false
  const codeM = s.match(/‹([A-Z]{3})›/i)
  if (codeM) {
    currency = codeM[1].toUpperCase()
    currencyExplicit = true
    s = s.replace(codeM[0], ' ¢ ')
  } else {
    for (const [re, code] of SYMBOLS) {
      const m = s.match(re)
      if (m && m.index !== undefined) {
        currency = code
        currencyExplicit = true
        s = s.slice(0, m.index) + ' ¢ ' + s.slice(m.index + 1)
        break
      }
    }
    if (!currencyExplicit) {
      // pick the earliest-appearing alias, preferring longer matches at same position
      let best: { idx: number; len: number; code: string } | undefined
      for (const c of CUR_RE) {
        const m = s.match(c.re)
        if (m && m.index !== undefined) {
          const word = m[0].trim().toLowerCase()
          if (CURRENCY_CODES.includes(word.toUpperCase()) && !LOWER_CODES.has(word)) continue
          if (!best || m.index < best.idx || (m.index === best.idx && m[0].length > best.len)) best = { idx: m.index, len: m[0].length, code: c.code }
        }
      }
      if (best) {
        currency = best.code
        currencyExplicit = true
        s = s.slice(0, best.idx) + ' ¢ ' + s.slice(best.idx + best.len)
      }
    }
  }
  // bare "kr / crowns" ambiguity: ignore. Re-collapse
  // ----- split -----
  let split: Split | undefined
  let splitWho: PID | undefined
  let payerFromSplit: PID | undefined
  let splitUnclear = false
  let pendingExact: { a: number; b: number } | undefined

  // percentages with names
  {
    const pcts: Partial<Record<PID, number>> = {}
    const reA = new RegExp(`(?<![${L}])(${WHOG})\\s*[:=-]?\\s*(\\d{1,3}(?:\\.\\d+)?)\\s*(?:%|אחוז|percent)`, 'giu')
    const reB = new RegExp(`(\\d{1,3}(?:\\.\\d+)?)\\s*(?:%|אחוז|percent)\\s*(?:ל|על|מ|to |for )?(${WHOG})(?![${L}])`, 'giu')
    let found = false
    s = s.replace(reA, (_m, who, n) => { const p = pidOf(who); if (p) { pcts[p] = Number(n); found = true; return ' ¤ ' } return _m })
    s = s.replace(reB, (_m, n, who) => { const p = pidOf(who); if (p) { pcts[p] = Number(n); found = true; return ' ¤ ' } return _m })
    if (found) {
      const pa = pcts.a ?? (pcts.b !== undefined ? 100 - pcts.b : undefined)
      if (pa !== undefined) split = { mode: 'percent', a: pa, b: 100 - pa }
    }
  }
  if (!split) {
    const m = take(/(\d{1,3}(?:\.\d+)?)\s*(?:%|אחוז)(?!\d)/i)
    if (m) {
      const p = Number(m[1])
      pendingExact = undefined
      split = { mode: 'percent', a: p, b: 100 - p } // first = payer, fixed up below
      splitWho = undefined
      ;(split as Split & { _payerFirst?: boolean })._payerFirst = true
    }
  }
  if (!split) {
    const m = take(/(?<![\d.,])(\d{1,3})\s*([/:])\s*(\d{1,3})(?![\d.,])/)
    if (m) {
      const x = Number(m[1])
      const y = Number(m[3])
      if (x + y === 100 || (m[2] === '/' && x + y === 100)) {
        split = x === 50 ? { mode: 'equal' } : { mode: 'percent', a: x, b: y }
        if (split.mode === 'percent') (split as Split & { _payerFirst?: boolean })._payerFirst = true
      } else if (m[2] === ':') {
        split = { mode: 'shares', a: x, b: y }
        ;(split as Split & { _payerFirst?: boolean })._payerFirst = true
      } else {
        s = s.replace(' ¤ ', ` ${m[1]}/${m[3]} `) // not a split; restore
      }
    }
  }
  // exact amounts: "I 30 and she 20"
  if (!split) {
    const re = new RegExp(`(?<![${L}])(${WHOG})\\s*[:=-]?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:¢)?\\s*(?:,|ו|and|&)?\\s*(${WHOG})\\s*[:=-]?\\s*(\\d+(?:\\.\\d+)?)`, 'iu')
    const m = s.match(re)
    if (m && m.index !== undefined) {
      const p1 = pidOf(m[1])
      const p2 = pidOf(m[3])
      if (p1 && p2 && p1 !== p2) {
        const amt: Record<PID, number> = { a: 0, b: 0 }
        amt[p1] = toMinor(Number(m[2]))
        amt[p2] = toMinor(Number(m[4]))
        pendingExact = amt
        split = { mode: 'exact', a: amt.a, b: amt.b }
        s = s.slice(0, m.index) + ' ¤ ' + s.slice(m.index + m[0].length)
      }
    }
  }
  // "she owes N" / "I owe her N"
  if (!split) {
    const re = new RegExp(`(?<![${L}])(${WHOG})\\s+(?:חייב|חייבת|owes?|owed)\\s+(?:(?:${WHO})\\s+)?(?:לי|לה|לו|me|him|her)?\\s*(\\d+(?:\\.\\d+)?)(?![\\d])`, 'iu')
    const m = s.match(re)
    if (m && m.index !== undefined) {
      const debtor = pidOf(m[1])
      if (debtor) {
        const amt: Record<PID, number> = { a: 0, b: 0 }
        amt[debtor] = toMinor(Number(m[2]))
        pendingExact = amt
        split = { mode: 'exact', a: amt.a, b: amt.b }
        payerFromSplit = otherOf(debtor)
        s = s.slice(0, m.index) + ' ¤ ' + s.slice(m.index + m[0].length)
      }
    }
  }
  // owes everything
  if (!split) {
    const m = s.match(new RegExp(`(?<![${L}])(${WHOG})\\s+(?:חייב|חייבת|owes?|owed)\\s+(?:(?:${WHO})\\s+)?(?:את\\s+)?(?:הכל|הכול|כולו|everything|it all|all of it|the whole thing|all)(?![${L}])`, 'iu'))
    if (m && m.index !== undefined) {
      const debtor = pidOf(m[1])
      if (debtor) {
        split = { mode: 'only', who: debtor }
        payerFromSplit = otherOf(debtor)
        s = s.slice(0, m.index) + ' ¤ ' + s.slice(m.index + m[0].length)
      }
    }
  }
  if (!split) {
    const m = s.match(new RegExp(`(?<![${L}])(?:i owe (?:her|him|them|you)|owe (?:her|him) (?:everything|all)|(?:אני )?חייב (?:לה|לו) (?:את )?(?:הכל|הכול))(?![${L}])`, 'iu'))
    if (m && m.index !== undefined) {
      split = { mode: 'only', who: me }
      payerFromSplit = them
      s = s.slice(0, m.index) + ' ¤ ' + s.slice(m.index + m[0].length)
    }
  }
  // paid for her / for me
  if (!split) {
    const m = s.match(new RegExp(`(?<![${L}])(?:(${WHOG})\\s+)?(?:שילמ(?:תי|ה|ת)?|שלמ(?:תי|ה)?|paid)\\s+(?:(?:עבור|על|בשביל|for|on behalf of)\\s+|(?=עליה|עליו|עליי|עלי|בשבילה|בשבילו|בשבילי))(${WHOG})(?![${L}])`, 'iu'))
    if (m && m.index !== undefined) {
      const beneficiary = pidOf(m[2])
      let payer: PID | undefined = m[1] ? pidOf(m[1]) : undefined
      const verb = m[0].match(/שילמתי|שלמתי|paid/i)?.[0] ?? ''
      if (!payer) payer = /תי$/.test(verb) ? me : /^paid$/i.test(verb) ? me : them
      if (beneficiary && beneficiary !== payer) {
        split = { mode: 'only', who: beneficiary }
        payerFromSplit = payer
        s = s.slice(0, m.index) + ' ¤ ' + s.slice(m.index + m[0].length)
      }
    }
  }
  // shares: x2 / פי 2 / double
  if (!split) {
    const m = s.match(new RegExp(`(?:פי|x|×|\\*)\\s*(\\d+|${Object.keys(NUMW).join('|')})(?![${L}])|(?<![${L}])(כפול|כפליים|double|twice)(?![${L}])`, 'iu'))
    if (m && m.index !== undefined) {
      const n = m[2] ? 2 : /^\d+$/.test(m[1]) ? Number(m[1]) : NUMW[m[1]] ?? 2
      const before = s.slice(Math.max(0, m.index - 24), m.index)
      const after = s.slice(m.index + m[0].length, m.index + m[0].length + 24)
      const reWho = new RegExp(`(?<![${L}])(${WHOG})(?![${L}])`, 'giu')
      const cand = [...before.matchAll(reWho)].pop() ?? [...after.matchAll(reWho)][0]
      const who = cand ? pidOf(cand[1]) : undefined
      let w: PID | undefined = who
      if (!w) { splitUnclear = true; w = them }
      split = { mode: 'shares', [w]: n, [otherOf(w)]: 1 } as Split
      s = s.slice(0, m.index) + ' ¤ ' + s.slice(m.index + m[0].length)
      if (cand && cand.index !== undefined && !splitUnclear) {
        const re2 = new RegExp(`(?<![${L}])${WHOG}(?![${L}])\\s*(?:אכל[הת]?|שתת?ה?|לקח[ה]?|ate|had|took)?`, 'iu')
        s = s.replace(re2, ' ')
      }
    }
  }
  // for myself / for herself
  if (!split) {
    const m = s.match(wrap('לעצמי|for myself|לעצמה|לעצמו|for herself|for himself|על עצמי|על עצמה'))
    if (m && m.index !== undefined) {
      const who: PID = /לעצמי|myself|עצמי/.test(m[0]) ? me : them
      split = { mode: 'only', who }
      payerFromSplit = who
      s = s.slice(0, m.index) + ' ¤ ' + s.slice(m.index + m[0].length)
    }
  }
  // "for <name>" / "ל<name>" with a known name
  if (!split && nameWords.length) {
    const m = s.match(new RegExp(`(?<![${L}])(?:ל|בשביל\\s+|for\\s+)(${nameWords.map(esc).join('|')})(?![${L}])`, 'iu'))
    if (m && m.index !== undefined) {
      const who = pidOf(m[1])
      if (who) {
        split = { mode: 'only', who }
        s = s.slice(0, m.index) + ' ¤ ' + s.slice(m.index + m[0].length)
      }
    }
  }
  // personal / only
  if (!split) {
    const m = s.match(new RegExp(`(?<![${L}])(?:רק|only|just|for)\\s+(${WHOG})(?:\\s+(?:בלבד|only))?(?![${L}])|(?<![${L}])(${WHOG})\\s+(?:בלבד|only)(?![${L}])`, 'iu'))
    if (m && m.index !== undefined) {
      const w = pidOf(m[1] ?? m[2])
      if (w) {
        splitWho = w
        split = { mode: 'only', who: w }
        s = s.slice(0, m.index) + ' ¤ ' + s.slice(m.index + m[0].length)
      }
    }
  }
  if (!split && take(wrap('אישי|אישית|אישיים|אישיות|personal|private|פרטי'))) splitWho = undefined, (split = { mode: 'only', who: undefined })
  if (!split) {
    if (take(wrap('חלקנו|שווה בשווה|שווה|חצי חצי|חצי-חצי|חצי|בחצי|50-50|fifty fifty|fifty-fifty|equal|equally|evenly|split|half|halves|שנינו|ביחד|together'))) split = { mode: 'equal' }
  }

  // ----- payer -----
  let payer: PID | undefined
  let payerExplicit = false
  let both = false
  {
    const nameRe = nameWords.length ? `|${nameWords.map(esc).join('|')}` : ''
    if (eat(wrap('שילמנו|שלמנו|הוצאנו|קנינו|we paid|we bought|we spent'))) both = true
    const mm = s.match(new RegExp(`(?<![${L}])(${WHOG})\\s+(?:שילמ[הת]?|שילם|שלמה|שילמתי|קנת[הת]|קנה|הוציאה|הוציא|paid|bought|spent|covered|פרע|שילמה)(?![${L}])`, 'iu'))
    if (mm && mm.index !== undefined) {
      payer = pidOf(mm[1])
      s = s.slice(0, mm.index) + ' ' + s.slice(mm.index + mm[0].length)
    }
    if (!payer) {
      const m2 = s.match(new RegExp(`(?:paid by|שולם על ידי|שולם ע"י|על ידי|בכרטיס של|on (?:her|his) card)\\s+(${WHOG})(?![${L}])`, 'iu'))
      if (m2 && m2.index !== undefined) {
        payer = pidOf(m2[1])
        s = s.slice(0, m2.index) + ' ' + s.slice(m2.index + m2[0].length)
      }
    }
    if (!payer) {
      const m3 = eat(wrap('שילמתי|שלמתי|הוצאתי|קניתי|העברתי|i paid|i bought|i spent|paid by me|על חשבוני|i covered|שילמתי'))
      if (m3) payer = me
    }
    if (!payer) {
      const m4 = eat(wrap('שילמה|שילם|שלמה|קנתה|קנה|הוציאה|הוציא|paid|bought|spent'))
      if (m4) payer = /paid|bought|spent/.test(m4[0]) ? me : them
    }
    void nameRe
    if (payer) payerExplicit = true
  }
  s = s.replace(/\s+/g, ' ')

  // ----- amount -----
  let amountMinor: number | undefined
  const numRe = /(?<![\d.,])(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d{1,2})?|\d+)(?:\s*(k|אלף|אלפים))?(?![\d])/gi
  const nums: Array<{ idx: number; len: number; val: number }> = []
  for (const m of s.matchAll(numRe)) {
    let t = m[1]
    if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.')
    else t = t.replace(/,/g, '')
    let v = Number(t)
    if (m[2]) v *= 1000
    if (isFinite(v)) nums.push({ idx: m.index!, len: m[0].length, val: v })
  }
  let chosen: { idx: number; len: number; val: number } | undefined
  for (const n of nums) {
    const near = s.slice(Math.max(0, n.idx - 3), n.idx) + s.slice(n.idx + n.len, n.idx + n.len + 4)
    if (near.includes('¢')) { chosen = n; break }
  }
  if (!chosen) chosen = nums[0]
  if (chosen) {
    amountMinor = toMinor(chosen.val)
    s = s.slice(0, chosen.idx) + ' ¤ ' + s.slice(chosen.idx + chosen.len)
  } else {
    const toks = s.split(/[\s,]+/)
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i].replace(/^ו/, '')
      const base = NUMW[toks[i]] ?? NUMW[t]
      if (base !== undefined && base >= 10) {
        let v = base
        if (toks[i + 1] === 'אלף') v *= 1000
        amountMinor = toMinor(v)
        s = s.replace(toks[i], ' ¤ ')
        break
      }
    }
  }
  if (pendingExact && amountMinor === undefined) amountMinor = pendingExact.a + pendingExact.b

  // ----- category -----
  let category = ''
  let bestW = 0
  const tokens = s.split(/[^\p{L}\p{N}'"-]+/u).filter(Boolean)
  for (const tok of tokens) {
    const k = matchKeyword(tok)
    if (k && k.w > bestW) { category = k.cat; bestW = k.w }
  }
  // two-word hints
  if (/טוק טוק|tuk tuk/.test(s)) { category = 'transport' }
  const categoryFound = !!category
  if (!category) category = 'other'

  // ----- resolve payer / split -----
  if (payerFromSplit) {
    if (!payer) payer = payerFromSplit
    payerExplicit = payerExplicit || true
  }
  if (!payer) payer = me
  let splitExplicit = !!split
  let finalSplit: Split
  if (split) {
    const pf = (split as Split & { _payerFirst?: boolean })._payerFirst
    finalSplit = { mode: split.mode }
    if (split.who !== undefined) finalSplit.who = split.who
    if (split.a !== undefined) finalSplit.a = split.a
    if (split.b !== undefined) finalSplit.b = split.b
    if (finalSplit.mode === 'only' && finalSplit.who === undefined) finalSplit.who = payer // "personal" = payer bears
    if (pf && (finalSplit.mode === 'percent' || finalSplit.mode === 'shares')) {
      const first = finalSplit.a!
      const second = finalSplit.b!
      finalSplit.a = payer === 'a' ? first : second
      finalSplit.b = payer === 'a' ? second : first
    }
    if (finalSplit.mode === 'exact' && pendingExact) {
      // exact amounts given for a known debtor only: the other bears the rest
      if (amountMinor !== undefined) {
        const given = pendingExact.a > 0 && pendingExact.b > 0
        if (!given) {
          if (pendingExact.a > 0) finalSplit.b = Math.max(0, amountMinor - pendingExact.a)
          else finalSplit.a = Math.max(0, amountMinor - pendingExact.b)
        }
      }
    }
  } else {
    finalSplit = resolveDefault(ctx.catDefaults[category] ?? 'equal', payer)
  }
  void splitWho

  const unclear: Unclear[] = []
  let question: string | undefined
  if (amountMinor === undefined) { unclear.push('amount'); question = 'כמה זה עלה?' }
  if (!categoryFound) unclear.push('category')
  if (both && !payerExplicit) { unclear.push('payer'); question ??= 'מי שילם?' }
  if (splitUnclear) { unclear.push('split'); question ??= 'על מי להכפיל?' }

  // ----- note -----
  const STOP = new Set(['על', 'את', 'של', 'עם', 'עבור', 'ב', 'ל', 'ו', 'for', 'on', 'the', 'a', 'an', 'at', 'to', 'and', 'of', 'in', 'so', 'כי', 'זה', 'היה', 'was', 'it', 'is', 'כל', 'ה'])
  const note = s
    .replace(/[¤¢‹›]/g, ' ')
    .split(/[\s,.;]+/)
    .filter((t) => t && !STOP.has(t) && !/^\d+$/.test(t))
    .join(' ')
    .trim()

  return { amountMinor, currency, currencyExplicit, payer, payerExplicit, category, categoryFound, split: finalSplit, splitExplicit, note, date, unclear, question }
}

export function resolveDefault(def: CatDefault, payer: PID): Split {
  if (def === 'payer') return { mode: 'only', who: payer }
  if (def === 'other') return { mode: 'only', who: otherOf(payer) }
  return { mode: 'equal' }
}

// ---------- multiple expenses in one sentence ----------
export function parseText(text: string, ctx: ParseCtx): Parsed[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  const sepRe = new RegExp(
    '\\s*(?:;|\\+|\\s&\\s|\\s+and\\s+(?!she\\b|he\\b|i\\b|her\\b|him\\b|me\\b)|\\s+ואז\\s+|\\s+וגם\\s+)\\s*|\\s+(?=ו\\d)|\\s+(?=ו(?!היא|הוא|אני|אנחנו|לה|לו|לי)[\\u05d0-\\u05ea])|,\\s+',
    'iu',
  )
  const parts = trimmed.split(sepRe).filter((p) => p && p.trim())
  const out: Array<{ text: string; parsed: Parsed }> = []
  for (const part of parts) {
    const parsed = parseOne(part, ctx)
    const modifierOnly = parsed.amountMinor !== undefined && parsed.splitExplicit && !parsed.categoryFound && !parsed.note && !parsed.currencyExplicit
    if ((parsed.amountMinor === undefined || modifierOnly) && out.length) {
      const last = out[out.length - 1]
      last.text += ' ' + part
      last.parsed = parseOne(last.text, ctx)
    } else out.push({ text: part, parsed })
  }
  // if first chunk has no amount but a later one does, parse the whole sentence as one
  if (out.length > 1 && out[0].parsed.amountMinor === undefined) {
    return [parseOne(trimmed, ctx)]
  }
  const res = out.map((o) => o.parsed)
  for (let i = 1; i < res.length; i++) {
    if (!res[i].currencyExplicit) res[i].currency = res[i - 1].currency
    if (!res[i].payerExplicit) {
      res[i].payer = res[i - 1].payer
      if (!res[i].splitExplicit) res[i].split = resolveDefault(ctx.catDefaults[res[i].category] ?? 'equal', res[i].payer)
    }
  }
  if (res.length === 0) return [parseOne(trimmed, ctx)]
  return res
}
