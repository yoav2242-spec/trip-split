import { useDeferredValue, useMemo, useState } from 'react'
import { catOf } from '../lib/categories'
import { fmt, homeMinor, sym, describeSplit } from '../lib/money'
import { filterScope, personalOwner, type PersonSel, type Scope } from '../lib/stats'
import { useStore } from '../lib/store'
import type { Rec } from '../lib/types'
import { go, nameOf } from './common'
import { ScopeBar } from './ScopeBar'

const PAGE = 80

export default function History() {
  const { meta, records } = useStore()
  const [q, setQ] = useState('')
  const [month, setMonth] = useState('')
  const [country, setCountry] = useState('')
  const [by, setBy] = useState<'day' | 'country'>('day')
  const [scope, setScope] = useState<Scope>('all')
  const [person, setPerson] = useState<PersonSel>('both')
  const [limit, setLimit] = useState(PAGE)
  const dq = useDeferredValue(q)

  const all = useMemo(() => Object.values(records).filter((r) => !r.deleted), [records])
  const months = useMemo(() => [...new Set(all.map((r) => r.date.slice(0, 7)))].sort().reverse(), [all])
  const countries = useMemo(() => [...new Set(all.map((r) => r.country).filter(Boolean))].sort(), [all])

  const list = useMemo(() => {
    const payments = scope === 'all' ? all.filter((r) => r.kind === 'payment') : []
    let recs = [...filterScope(all, scope, person), ...payments]
    if (month) recs = recs.filter((r) => r.date.startsWith(month))
    if (country) recs = recs.filter((r) => r.country === country)
    const t = dq.trim().toLowerCase()
    if (t) recs = recs.filter((r) => `${r.note} ${catOf(r.category).label} ${r.city} ${r.country} ${r.currency} ${meta.names[r.payer]}`.toLowerCase().includes(t))
    return recs.sort((x, y) => y.date.localeCompare(x.date) || y.updatedAt - x.updatedAt)
  }, [all, scope, person, month, country, dq, meta.names])

  const shown = list.slice(0, limit)
  const groups = useMemo(() => {
    const m = new Map<string, Rec[]>()
    for (const r of shown) {
      const k = by === 'day' ? r.date : (r.city ? `${r.city} · ${r.country}` : r.country || 'ללא מיקום')
      m.set(k, [...(m.get(k) ?? []), r])
    }
    return [...m.entries()]
  }, [shown, by])

  const dayLabel = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div className="page">
      <h1>היסטוריה</h1>
      <input className="search" type="search" placeholder="חיפוש (תיאור, מקום, קטגוריה…)" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE) }} />
      <ScopeBar scope={scope} person={person} setScope={setScope} setPerson={setPerson} meta={meta} />
      <div className="filters">
        <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="חודש"><option value="">כל החודשים</option>{months.map((m) => <option key={m}>{m}</option>)}</select>
        <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label="מדינה"><option value="">כל המדינות</option>{countries.map((c) => <option key={c}>{c}</option>)}</select>
        <button className="chip" onClick={() => setBy(by === 'day' ? 'country' : 'day')}>{by === 'day' ? 'לפי יום' : 'לפי מדינה/עיר'} ⇄</button>
      </div>
      <p className="hint">{list.length} רשומות</p>
      {groups.map(([k, rs]) => {
        const total = rs.filter((r) => r.kind === 'expense').reduce((n, r) => n + homeMinor(r), 0)
        return (
          <section key={k} className="day">
            <header><b>{by === 'day' ? dayLabel(k) : k}</b><span>{fmt(total)} {sym(meta.home)}</span></header>
            {rs.map((r) => (
              <button key={r.id} className="item" onClick={() => go('edit/' + r.id)}>
                <span className="e">{catOf(r.category).emoji}</span>
                <span className="mid">
                  <b>{r.note || catOf(r.category).label}</b>
                  <small>
                    {r.kind === 'payment' ? `${nameOf(meta, r.payer)} העביר/ה` : nameOf(meta, r.payer) + ' שילם/ה'}
                    {personalOwner(r) ? ` · אישי (${nameOf(meta, personalOwner(r)!)})` : r.kind === 'expense' ? ' · ' + describeSplit(r.split, meta.names) : ''}
                    {by === 'country' ? ' · ' + r.date.slice(5) : r.city ? ' · ' + r.city : ''}
                  </small>
                </span>
                <span className="amt">
                  <b>{fmt(r.amountMinor)} {sym(r.currency)}</b>
                  {r.currency !== meta.home && <small>{fmt(homeMinor(r))} {sym(meta.home)}</small>}
                </span>
              </button>
            ))}
          </section>
        )
      })}
      {list.length > limit && <button className="big-btn ghost" onClick={() => setLimit(limit + PAGE)}>הצג עוד</button>}
      {list.length === 0 && <p className="empty">אין הוצאות להצגה.</p>}
    </div>
  )
}
