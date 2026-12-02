import { useMemo, useState } from 'react'
import { catOf } from '../lib/categories'
import { addDays, fmt, homeMinor, sym, todayStr } from '../lib/money'
import { budgetStatus, filterScope, habits, summarize, type Bucket, type Habit, type PersonSel, type Scope } from '../lib/stats'
import { liveRecords, useStore } from '../lib/store'
import type { Rec } from '../lib/types'
import { Avatar, Sheet, go, nameOf } from './common'
import { ScopeBar } from './ScopeBar'

function Bars({ items, label, sub, unit }: { items: Bucket[]; label: (b: Bucket) => string; sub?: (b: Bucket) => string; unit: string }) {
  const max = Math.max(1, ...items.map((i) => i.total))
  return (
    <div className="bars">
      {items.map((b) => (
        <div key={b.key} className="bar-row">
          <div className="bar-head"><span>{label(b)}</span><b>{fmt(b.total)} {unit}</b></div>
          <div className="bar"><i style={{ width: `${(b.total / max) * 100}%` }} /></div>
          {sub && <small>{sub(b)}</small>}
        </div>
      ))}
    </div>
  )
}

const weekStart = (d: string) => { const x = new Date(d + 'T12:00:00'); return addDays(d, -x.getDay()) }

export default function Summary({ tab }: { tab: 'summary' | 'habits' }) {
  const s = useStore()
  const { meta } = s
  const [scope, setScope] = useState<Scope>('all')
  const [person, setPerson] = useState<PersonSel>('both')
  const [range, setRange] = useState('all')
  const [gran, setGran] = useState<'day' | 'week' | 'month'>('day')
  const all = useMemo(() => liveRecords(s), [s.records])
  const months = useMemo(() => [...new Set(all.map((r) => r.date.slice(0, 7)))].sort().reverse(), [all])
  const today = todayStr()

  const inRange = (recs: Rec[]) => range === 'all' ? recs : range === '7' ? recs.filter((r) => r.date > addDays(today, -7)) : range === '30' ? recs.filter((r) => r.date > addDays(today, -30)) : recs.filter((r) => r.date.startsWith(range))

  const scoped = useMemo(() => inRange(filterScope(all, scope, person)), [all, scope, person, range]) // eslint-disable-line react-hooks/exhaustive-deps
  const sum = useMemo(() => summarize(scoped), [scoped])
  const buckets = useMemo(() => {
    const m = new Map<string, Bucket>()
    for (const r of scoped) {
      const k = gran === 'day' ? r.date : gran === 'week' ? weekStart(r.date) : r.date.slice(0, 7)
      const b = m.get(k) ?? { key: k, total: 0, count: 0, days: 0 }
      b.total += homeMinor(r); b.count++
      m.set(k, b)
    }
    return [...m.values()].sort((x, y) => y.key.localeCompare(x.key)).slice(0, 14)
  }, [scoped, gran])
  const budget = budgetStatus(meta, all, today)
  const unit = sym(meta.home)
  const top = sum.byCategory[0]

  const rangeSel = (
    <select value={range} onChange={(e) => setRange(e.target.value)} aria-label="תקופה">
      <option value="all">כל הטיול</option><option value="7">7 ימים אחרונים</option><option value="30">30 ימים אחרונים</option>
      {months.map((m) => <option key={m} value={m}>{m}</option>)}
    </select>
  )

  return (
    <div className="page">
      <div className="seg tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'summary'} className={tab === 'summary' ? 'on' : ''} onClick={() => go('summary')}>סיכום</button>
        <button role="tab" aria-selected={tab === 'habits'} className={tab === 'habits' ? 'on' : ''} onClick={() => go('habits')}>הרגלים</button>
      </div>

      {tab === 'summary' ? (
        <>
          <ScopeBar scope={scope} person={person} setScope={setScope} setPerson={setPerson} meta={meta} />
          <div className="filters">{rangeSel}</div>

          <div className="stat-grid">
            <div className="stat big"><small>סה״כ</small><b>{fmt(sum.total)} {unit}</b></div>
            <div className="stat"><small>ממוצע ליום</small><b>{fmt(sum.perDayAvg)} {unit}</b></div>
            <div className="stat"><small>הוצאות</small><b>{sum.count}</b></div>
          </div>

          {scope === 'all' && sum.total > 0 && (
            <div className="card">
              <h3>מי שילם ומי צרך</h3>
              {(['a', 'b'] as const).map((p) => (
                <div key={p} className="who"><Avatar meta={meta} p={p} size={32} /><span>{nameOf(meta, p)}: שילם/ה <b>{fmt(sum.paid[p])}</b> · חלק/ה בהוצאות <b>{fmt(sum.share[p])}</b> {unit}</span></div>
              ))}
            </div>
          )}

          {budget && (
            <div className="card">
              <h3>תקציב יומי {budget.mode === 'trip' ? `(מחושב לפי תקציב הטיול, ${budget.daysLeft} ימים נותרו)` : ''}</h3>
              <div className={'left-big' + (budget.left < 0 ? ' over' : '')}>{budget.left >= 0 ? 'נשאר להיום' : 'חריגה היום'}: <b>{fmt(Math.abs(budget.left))} {unit}</b></div>
              <small>מתוך {fmt(budget.dailyMinor)} {unit} ליום · היום הוצאתם {fmt(budget.spentToday)} {unit}</small>
            </div>
          )}

          {top && sum.total > 0 && (
            <p className="insight">הדבר שהכי מוציא כסף: {catOf(top.key).emoji} <b>{catOf(top.key).label}</b> – {Math.round((top.total / sum.total) * 100)}% מהסכום.</p>
          )}

          <div className="card">
            <div className="card-head"><h3>לפי זמן</h3>
              <div className="seg small">{(['day', 'week', 'month'] as const).map((g) => <button key={g} className={gran === g ? 'on' : ''} onClick={() => setGran(g)}>{g === 'day' ? 'יום' : g === 'week' ? 'שבוע' : 'חודש'}</button>)}</div>
            </div>
            <Bars items={buckets} unit={unit} label={(b) => gran === 'week' ? 'שבוע מ-' + b.key.slice(5) : b.key} />
          </div>
          <div className="card"><h3>לפי קטגוריה</h3><Bars items={sum.byCategory} unit={unit} label={(b) => `${catOf(b.key).emoji} ${catOf(b.key).label}`} sub={(b) => `${Math.round((b.total / Math.max(1, sum.total)) * 100)}% · ${b.count} הוצאות`} /></div>
          <div className="card"><h3>לפי מדינה</h3>
            <Bars items={sum.byCountry} unit={unit} label={(b) => b.key} sub={(b) => {
              const per = b.days ? Math.round(b.total / b.days) : 0
              const bud = meta.countryBudgets?.[b.key]
              return `${b.days} ימים · ממוצע ליום ${fmt(per)} ${unit}${bud ? ` · תקציב ${fmt(bud)} (${per > bud ? 'חריגה' : 'בתוך התקציב'})` : ''}`
            }} />
          </div>
          {sum.byCity.length > 1 && <div className="card"><h3>לפי עיר</h3><Bars items={sum.byCity.slice(0, 8)} unit={unit} label={(b) => b.key} sub={(b) => `${b.days} ימים`} /></div>}
          {sum.count === 0 && <p className="empty">אין עדיין נתונים להצגה.</p>}
        </>
      ) : (
        <Habits all={all} person={person} setPerson={setPerson} />
      )}
    </div>
  )
}

function Habits({ all, person, setPerson }: { all: Rec[]; person: PersonSel; setPerson: (p: PersonSel) => void }) {
  const { meta } = useStore()
  const [open, setOpen] = useState<Habit | null>(null)
  const list = useMemo(() => habits(all).filter((h) => person === 'both' || h.owner === person), [all, person])
  const top = list.slice(0, 5)
  const unit = sym(meta.home)
  const personalTotal = (p: 'a' | 'b') => filterScope(all, 'personal', p).reduce((n, r) => n + homeMinor(r), 0)
  return (
    <>
      <p className="hint">הוצאות אישיות שחוזרות על עצמן (קפה, חטיפים, בירה…) מזוהות אוטומטית לפי התיאור והקטגוריה. כדי שהן ייספרו כאן, סמנו אותן כ"רק אני" / "רק היא".</p>
      <div className="seg" role="tablist">
        {([['both', 'שניינו'], ['a', nameOf(meta, 'a')], ['b', nameOf(meta, 'b')]] as const).map(([k, l]) => <button key={k} className={person === k ? 'on' : ''} onClick={() => setPerson(k)}>{l}</button>)}
      </div>
      <div className="stat-grid">
        {(['a', 'b'] as const).filter((p) => person === 'both' || person === p).map((p) => <div className="stat" key={p}><small>אישי – {nameOf(meta, p)}</small><b>{fmt(personalTotal(p))} {unit}</b></div>)}
      </div>
      {list.length === 0 && <p className="empty">עדיין אין הרגל שחוזר על עצמו. אחרי כמה הוצאות אישיות דומות הוא יופיע כאן.</p>}
      {top.length > 0 && <h3>5 ההרגלים היקרים ביותר</h3>}
      {top.map((h, i) => <HabitCard key={h.owner + h.key} h={h} rank={i + 1} onOpen={() => setOpen(h)} />)}
      {list.length > 5 && <h3>עוד הרגלים</h3>}
      {list.slice(5).map((h) => <HabitCard key={h.owner + h.key} h={h} onOpen={() => setOpen(h)} />)}
      {open && (
        <Sheet title={`${open.key} – ${nameOf(meta, open.owner)}`} onClose={() => setOpen(null)}>
          <div className="list">
            {open.entries.map((r) => (
              <button key={r.id} className="brk" onClick={() => { setOpen(null); go('edit/' + r.id) }}>
                <span>{r.date} · {r.note || catOf(r.category).label}<small>{r.city ? ' · ' + r.city : ''}</small></span>
                <b>{fmt(homeMinor(r))} {unit}</b>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  )
}

function HabitCard({ h, rank, onOpen }: { h: Habit; rank?: number; onOpen: () => void }) {
  const { meta } = useStore()
  const unit = sym(meta.home)
  return (
    <button className="habit" onClick={onOpen}>
      <div className="habit-head">
        {rank && <span className="rank">{rank}</span>}
        <Avatar meta={meta} p={h.owner} size={30} />
        <b>{h.key}</b>
        <span className="grow" />
        <b>{fmt(h.total)} {unit}</b>
      </div>
      <div className="habit-stats">
        <span>{h.count} פעמים ({h.perWeekCount} בשבוע)</span>
        <span>ממוצע ליום {fmt(h.perDay)} {unit}</span>
        <span>30 ימים אחרונים {fmt(h.last30)} {unit}</span>
        <span className={h.trend === null ? '' : h.trend > 0 ? 'neg' : 'pos'}>{h.trend === null ? 'אין תקופה קודמת להשוואה' : `${h.trend > 0 ? '▲' : h.trend < 0 ? '▼' : '='} ${Math.abs(h.trend)}% לעומת 30 הימים שלפני`}</span>
      </div>
    </button>
  )
}
