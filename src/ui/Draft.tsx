import { useMemo, useState } from 'react'
import type { Device, Meta, PID, Rec, Split } from '../lib/types'
import type { Parsed, Unclear } from '../lib/parser'
import { resolveDefault } from '../lib/parser'
import { PICKABLE, catOf } from '../lib/categories'
import { CURRENCY_CODES, CURRENCY_NAMES, COUNTRY_CURRENCY } from '../lib/currencies'
import { describeSplit, fmt, homeMinor, other, sharesOf, sym, toMinor, todayStr } from '../lib/money'
import { defaultRate, rateLabel, type RateSource } from '../lib/rates'
import { newId, updateMeta } from '../lib/store'
import { PayerToggle, Sheet, nameOf } from './common'

export interface Draft {
  id: string
  kind: 'expense' | 'payment'
  amount: string
  currency: string
  rate: string
  rateSource: RateSource
  payer: PID
  category: string
  split: Split
  splitExplicit: boolean
  note: string
  date: string
  country: string
  city: string
  unclear: Unclear[]
  question?: string
  createdBy?: PID
}

export function currencyForCountry(country: string, device: Device): string | undefined {
  return device.countryCurrency[country] ?? COUNTRY_CURRENCY[country.replace(/[׳'"״]/g, '')]
}

export function draftNew(meta: Meta, device: Device): Draft {
  const currency = (device.country && currencyForCountry(device.country, device)) || device.lastCurrency
  const r = defaultRate(currency)
  return {
    id: newId(), kind: 'expense', amount: '', currency, rate: r.rate ? String(rateLabel(r.rate)) : '', rateSource: r.source,
    payer: device.lastPayer, category: '', split: { mode: 'equal' }, splitExplicit: false, note: '', date: todayStr(),
    country: device.country, city: device.city, unclear: [], createdBy: device.me,
  }
}

export function draftFromParsed(p: Parsed, meta: Meta, device: Device): Draft {
  const r = defaultRate(p.currency)
  return {
    id: newId(), kind: 'expense', amount: p.amountMinor !== undefined ? String(p.amountMinor / 100) : '', currency: p.currency,
    rate: r.rate ? String(rateLabel(r.rate)) : '', rateSource: r.source, payer: p.payer, category: p.category, split: p.split,
    splitExplicit: p.splitExplicit, note: p.note, date: p.date ?? todayStr(), country: device.country, city: device.city,
    unclear: p.unclear, question: p.question, createdBy: device.me,
  }
}

export function draftFromRec(r: Rec): Draft {
  return {
    id: r.id, kind: r.kind, amount: String(r.amountMinor / 100), currency: r.currency, rate: String(r.rate), rateSource: 'manual', payer: r.payer,
    category: r.category, split: r.split, splitExplicit: true, note: r.note, date: r.date, country: r.country, city: r.city, unclear: [], createdBy: r.createdBy,
  }
}

export const amountNum = (d: Draft) => parseFloat(d.amount.replace(',', '.'))
export function draftValid(d: Draft, meta: Meta): string | null {
  const a = amountNum(d)
  if (!(a > 0)) return 'amount'
  if (d.currency !== meta.home && !(parseFloat(d.rate) > 0)) return 'rate'
  return null
}
export function draftToRec(d: Draft, meta: Meta): Omit<Rec, 'updatedAt'> {
  const amountMinor = toMinor(amountNum(d))
  let split = d.split
  if (split.mode === 'exact') split = { mode: 'exact', a: split.a ?? 0, b: Math.max(0, amountMinor - (split.a ?? 0)) }
  return {
    id: d.id, kind: d.kind, amountMinor, currency: d.currency, rate: d.currency === meta.home ? 1 : parseFloat(d.rate), payer: d.payer,
    category: d.category || 'other', split, note: d.note.trim(), date: d.date, country: d.country.trim(), city: d.city.trim(), createdBy: d.createdBy,
  }
}

/** Patch helper: keeps the default split in step with category/payer until the user picks a split. */
export function patchDraft(d: Draft, patch: Partial<Draft>, meta: Meta): Draft {
  const n = { ...d, ...patch }
  if (!n.splitExplicit && ('category' in patch || 'payer' in patch)) n.split = resolveDefault(meta.catDefaults[n.category || 'other'] ?? 'equal', n.payer)
  if ('currency' in patch && patch.currency !== d.currency) {
    const r = defaultRate(n.currency)
    n.rate = r.rate ? String(rateLabel(r.rate)) : ''
    n.rateSource = r.source
  }
  if ('category' in patch) n.unclear = n.unclear.filter((u) => u !== 'category')
  if ('amount' in patch) n.unclear = n.unclear.filter((u) => u !== 'amount')
  if ('payer' in patch) n.unclear = n.unclear.filter((u) => u !== 'payer')
  return n
}

// ---------------- editor ----------------
export function DraftEditor({
  d, set, meta, autoFocusAmount, onCategoryTap, onEnter, amountRef, compact,
}: {
  compact?: boolean
  d: Draft
  set: (p: Partial<Draft>) => void
  meta: Meta
  autoFocusAmount?: boolean
  onCategoryTap?: (cat: string) => void
  onEnter?: () => void
  amountRef?: React.Ref<HTMLInputElement>
}) {
  const [curSheet, setCurSheet] = useState(false)
  const [splitSheet, setSplitSheet] = useState(false)
  const [more, setMore] = useState(false)
  const [showCats, setShowCats] = useState(!compact)
  const a = amountNum(d)
  const foreign = d.currency !== meta.home
  const rate = foreign ? parseFloat(d.rate) || 0 : 1
  const homeVal = a > 0 ? homeMinor({ amountMinor: toMinor(a), rate }) : 0
  const sh = a > 0 ? sharesOf({ amountMinor: toMinor(a), rate, split: d.split }) : null
  const needAmount = d.unclear.includes('amount')
  const rateBad = foreign && !(rate > 0)

  return (
    <div className="editor">
      <div className={'amount-row' + (needAmount ? ' flag' : '')}>
        <input
          ref={amountRef}
          className="amount-input"
          inputMode="decimal"
          autoFocus={autoFocusAmount}
          placeholder="0"
          aria-label="סכום"
          value={d.amount}
          onChange={(e) => set({ amount: e.target.value.replace(/[^\d.,]/g, '') })}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter?.() } }}
        />
        <button className="cur-btn" onClick={() => setCurSheet(true)} aria-label="מטבע">{sym(d.currency)} <small>{d.currency}</small> ▾</button>
      </div>
      {foreign && a > 0 && rate > 0 && <div className="home-eq">≈ {fmt(homeVal)} {sym(meta.home)}</div>}
      {foreign && (
        <label className={'rate-row' + (rateBad ? ' flag' : '')}>
          <span>1 {d.currency} =</span>
          <input id="rate-input" inputMode="decimal" aria-label="שער" value={d.rate} placeholder="שער" onChange={(e) => set({ rate: e.target.value.replace(/[^\d.,]/g, '').replace(',', '.'), rateSource: 'manual' })} />
          <span>{sym(meta.home)}</span>
          <small>{d.rateSource === 'auto' ? 'הצעה אוטומטית' : d.rateSource === 'manual' ? 'שער ידני' : d.rateSource === 'last' ? 'שער משוער/אחרון – בדקו'  : 'הקלידו שער'}</small>
        </label>
      )}
      {d.question && needAmount && <div className="question">{d.question}</div>}

      <PayerToggle meta={meta} value={d.payer} onChange={(p) => set({ payer: p })} />

      {compact && !showCats && !d.unclear.includes('category') ? (
        <button className="split-row" onClick={() => setShowCats(true)}><span>קטגוריה</span><b>{catOf(d.category).emoji} {catOf(d.category).label}</b><span>◂</span></button>
      ) : (
      <div className={'cat-grid' + (d.unclear.includes('category') ? ' flag' : '')} role="radiogroup" aria-label="קטגוריה">
        {PICKABLE.map((c) => (
          <button key={c.id} role="radio" aria-checked={d.category === c.id} className={'cat' + (d.category === c.id ? ' on' : '')} onClick={() => { set({ category: c.id }); onCategoryTap?.(c.id) }}>
            <span className="e">{c.emoji}</span>
            <span>{c.label}</span>
          </button>
        ))}
      </div>
      )}

      <button className="split-row" onClick={() => setSplitSheet(true)}>
        <span>חלוקה</span>
        <b>{describeSplit(d.split, meta.names)}</b>
        {sh && a > 0 && <small>{nameOf(meta, 'a')} {fmt(sh.a)} · {nameOf(meta, 'b')} {fmt(sh.b)} {sym(meta.home)}</small>}
        <span>◂</span>
      </button>

      <button className="link-btn" onClick={() => setMore(!more)}>{more ? 'פחות פרטים ▴' : `תאריך, מקום והערה ▾  (${d.date}${d.country ? ' · ' + d.country : ''})`}</button>
      {more && (
        <div className="more">
          <label>תאריך<input type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} /></label>
          <label>מדינה<input list="countries" value={d.country} onChange={(e) => set({ country: e.target.value })} /></label>
          <label>עיר<input value={d.city} onChange={(e) => set({ city: e.target.value })} /></label>
          <label>הערה<input value={d.note} onChange={(e) => set({ note: e.target.value })} /></label>
        </div>
      )}
      {curSheet && <CurrencySheet meta={meta} value={d.currency} onPick={(c) => { set({ currency: c }); setCurSheet(false) }} onClose={() => setCurSheet(false)} />}
      {splitSheet && <SplitSheet d={d} meta={meta} onPick={(s) => { set({ split: s, splitExplicit: true }); setSplitSheet(false) }} onClose={() => setSplitSheet(false)} />}
    </div>
  )
}

// ---------------- currency ----------------
export function CurrencySheet({ meta, value, onPick, onClose }: { meta: Meta; value: string; onPick: (c: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const all = useMemo(() => CURRENCY_CODES.filter((c) => !q || c.toLowerCase().includes(q.toLowerCase()) || CURRENCY_NAMES[c].includes(q)), [q])
  const custom = /^[a-zA-Z]{3}$/.test(q) && !CURRENCY_CODES.includes(q.toUpperCase()) ? q.toUpperCase() : null
  const favs = [meta.home, ...meta.favorites.filter((f) => f !== meta.home)]
  const toggleFav = (c: string) => updateMeta({ favorites: meta.favorites.includes(c) ? meta.favorites.filter((f) => f !== c) : [...meta.favorites, c] })
  return (
    <Sheet title="מטבע" onClose={onClose}>
      <div className="chips">
        {favs.map((c) => <button key={c} className={'chip' + (c === value ? ' on' : '')} onClick={() => onPick(c)}>{sym(c)} {c}</button>)}
      </div>
      <input className="search" placeholder="חיפוש או קוד של 3 אותיות (למשל THB)" value={q} onChange={(e) => setQ(e.target.value)} />
      {custom && <button className="row-btn" onClick={() => onPick(custom)}>השתמש בקוד {custom}</button>}
      <div className="list">
        {all.map((c) => (
          <div key={c} className="row-btn">
            <button className="grow" onClick={() => onPick(c)}>{c} · {CURRENCY_NAMES[c]}</button>
            <button className="star" aria-label="מועדף" onClick={() => toggleFav(c)}>{meta.favorites.includes(c) ? '★' : '☆'}</button>
          </div>
        ))}
      </div>
    </Sheet>
  )
}

// ---------------- split ----------------
export function SplitSheet({ d, meta, onPick, onClose }: { d: Draft; meta: Meta; onPick: (s: Split) => void; onClose: () => void }) {
  const amountMinor = toMinor(amountNum(d) || 0)
  const [mode, setMode] = useState<Split['mode']>(d.split.mode === 'only' ? 'equal' : d.split.mode)
  const [pa, setPa] = useState(String(d.split.mode === 'percent' ? d.split.a : 50))
  const [ea, setEa] = useState(String(d.split.mode === 'exact' ? (d.split.a ?? 0) / 100 : amountMinor / 200))
  const [sa, setSa] = useState(d.split.mode === 'shares' ? d.split.a ?? 1 : 1)
  const [sb, setSb] = useState(d.split.mode === 'shares' ? d.split.b ?? 1 : 1)
  const n = meta.names
  const o = other(d.payer)
  const paNum = Math.min(100, Math.max(0, parseFloat(pa) || 0))
  const eaNum = Math.min(amountMinor, Math.max(0, toMinor(parseFloat(ea.replace(',', '.')) || 0)))
  return (
    <Sheet title="איך מחלקים?" onClose={onClose}>
      <div className="presets">
        <button className="preset" onClick={() => onPick({ mode: 'equal' })}>⚖️ חצי-חצי</button>
        <button className="preset" onClick={() => onPick({ mode: 'only', who: d.payer })}>🙋 רק {nameOf(meta, d.payer)} (אישי)</button>
        <button className="preset" onClick={() => onPick({ mode: 'only', who: o })}>🎁 {nameOf(meta, d.payer)} שילם/ה עבור {nameOf(meta, o)} (חייב/ת הכול)</button>
      </div>
      <h4>או חלוקה מותאמת</h4>
      <div className="chips">
        {(['percent', 'exact', 'shares'] as const).map((m) => (
          <button key={m} className={'chip' + (mode === m ? ' on' : '')} onClick={() => setMode(m)}>{m === 'percent' ? 'אחוזים' : m === 'exact' ? 'סכומים' : 'חלקים (פי…)'}</button>
        ))}
      </div>
      {mode === 'percent' && (
        <div className="split-inputs">
          <label>{n.a}<input inputMode="decimal" value={pa} onChange={(e) => setPa(e.target.value)} />%</label>
          <label>{n.b}<input readOnly value={String(Math.round((100 - paNum) * 100) / 100)} />%</label>
          <button className="big-btn" onClick={() => onPick({ mode: 'percent', a: paNum, b: 100 - paNum })}>אישור</button>
        </div>
      )}
      {mode === 'exact' && (
        <div className="split-inputs">
          <label>{n.a}<input inputMode="decimal" value={ea} onChange={(e) => setEa(e.target.value)} />{sym(d.currency)}</label>
          <label>{n.b}<input readOnly value={String((amountMinor - eaNum) / 100)} />{sym(d.currency)}</label>
          <button className="big-btn" onClick={() => onPick({ mode: 'exact', a: eaNum, b: amountMinor - eaNum })}>אישור</button>
        </div>
      )}
      {mode === 'shares' && (
        <div className="split-inputs">
          <div className="stepper"><span>{n.a}</span><button onClick={() => setSa(Math.max(0, sa - 1))}>−</button><b>{sa}</b><button onClick={() => setSa(sa + 1)}>+</button></div>
          <div className="stepper"><span>{n.b}</span><button onClick={() => setSb(Math.max(0, sb - 1))}>−</button><b>{sb}</b><button onClick={() => setSb(sb + 1)}>+</button></div>
          <p className="hint">למשל: אם {n.b} אכלה פי 2 – {n.a} 1 ו-{n.b} 2.</p>
          <button className="big-btn" disabled={sa + sb === 0} onClick={() => onPick({ mode: 'shares', a: sa, b: sb })}>אישור</button>
        </div>
      )}
    </Sheet>
  )
}

export { catOf }
