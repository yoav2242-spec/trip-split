import { useMemo, useRef, useState } from 'react'
import qrcode from 'qrcode-generator'
import { PICKABLE } from '../lib/categories'
import { CURRENCY_CODES } from '../lib/currencies'
import { toMinor, todayStr, fmt, sym } from '../lib/money'
import { defaultRate } from '../lib/rates'
import { exportBackup, exportCsv, importBackup, isEncryptedBackup, isWorkspace, liveRecords, newId, setWorkspaceMode, updateDevice, updateMeta, useStore } from '../lib/store'
import { joinLink, leaveTrip, prettySecret, createTrip, rejoinWithSecret, rotateKey, syncAvailable, syncNow, isValidSecret } from '../lib/sync'
import type { CatDefault, PID, Recurring } from '../lib/types'
import { CurrencySheet } from './Draft'
import { go, nameOf, showToast } from './common'
import { PayerToggle } from './common'

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); showToast('הועתק') } catch { showToast('לא הצלחתי להעתיק – סמנו והעתיקו ידנית') } }

export default function Settings() {
  const s = useStore()
  const { meta, device } = s
  const all = useMemo(() => liveRecords(s), [s.records])
  const countries = useMemo(() => [...new Set(all.map((r) => r.country).filter(Boolean))], [all])
  const [msg, setMsg] = useState('')
  const [pass, setPass] = useState('')
  const [busy, setBusy] = useState(false)
  const [curSheet, setCurSheet] = useState(false)
  const [newKey, setNewKey] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const secret = device.sync.secret
  const link = secret ? joinLink(secret) : ''
  const qrSvg = useMemo(() => {
    if (!link) return ''
    const q = qrcode(0, 'M')
    q.addData(link)
    q.make()
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true })
  }, [link])

  const doImport = async (file: File) => {
    const text = await file.text()
    try {
      let p: string | undefined
      if (isEncryptedBackup(text)) p = prompt('סיסמת הגיבוי:') ?? undefined
      const n = await importBackup(text, p)
      setMsg(`יובאו ${n} רשומות חדשות/מעודכנות.`)
    } catch (e) {
      const m = (e as Error).message
      setMsg(m === 'wrong-pass' ? 'סיסמה שגויה.' : m === 'need-pass' ? 'צריך סיסמה.' : 'הקובץ לא תקין.')
    }
  }

  const share = async () => {
    try { await navigator.share({ title: 'חצי-חצי', text: 'הצטרפו לטיול שלנו באפליקציה (הקישור פרטי, שלחו רק לבן/בת הזוג):', url: link }) } catch { void copy(link) }
  }

  return (
    <div className="page settings">
      <h1>הגדרות</h1>
      {isWorkspace() && <div className="banner">מצב ניסיון – נתוני דמה בלבד. לא נוגע בנתונים האמיתיים.</div>}

      <section className="card">
        <h3>אנחנו</h3>
        <label>שם ראשון<input value={meta.names.a} onChange={(e) => updateMeta({ names: { ...meta.names, a: e.target.value } })} /></label>
        <label>שם שני<input value={meta.names.b} onChange={(e) => updateMeta({ names: { ...meta.names, b: e.target.value } })} /></label>
        <div className="field">מי אני בטלפון הזה?
          <div className="seg">{(['a', 'b'] as PID[]).map((p) => <button key={p} className={device.me === p ? 'on' : ''} onClick={() => updateDevice({ me: p, lastPayer: p })}>{nameOf(meta, p)}</button>)}</div>
        </div>
      </section>

      <section className="card">
        <h3>סנכרון בין הטלפונים (מוצפן)</h3>
        {isWorkspace() ? <p className="hint">בחשבון הניסיון אין סנכרון.</p> : !syncAvailable() ? (
          <p className="hint">שרת הסנכרון עדיין לא הופעל בגרסה הזו, אז כל טלפון שומר את הנתונים אצלו בלבד. אפשר להעביר נתונים בגיבוי (למטה).</p>
        ) : !secret ? (
          <>
            <p className="hint">ייווצר מפתח סודי ארוך. הוא ישמש להצפנה, והשרת לא יוכל לקרוא שום דבר. אחר כך תשלחו לבן/בת הזוג קישור או QR.</p>
            <button className="big-btn primary" disabled={busy} onClick={async () => { setBusy(true); try { await createTrip() } catch { setMsg('לא הצלחתי להתחבר לשרת. בדקו אינטרנט ונסו שוב.') } setBusy(false) }}>{busy ? 'יוצר…' : 'יצירת חיבור לטלפון של בן/בת הזוג'}</button>
            <JoinExisting />
          </>
        ) : (
          <>
            {device.sync.error && <div className={device.sync.lost ? 'error' : 'warn'}>{device.sync.error}</div>}
            <p className="hint">{device.sync.lastAt ? 'סונכרן לאחרונה ' + new Date(device.sync.lastAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : 'עדיין לא סונכרן'}</p>
            <div className="qr" dangerouslySetInnerHTML={{ __html: qrSvg }} aria-label="קוד QR להצטרפות" />
            <p className="hint">בן/בת הזוג סורקים את הקוד במצלמה (או פותחים את הקישור). הקישור סודי – שלחו אותו רק להם.</p>
            <div className="row2"><button className="big-btn" onClick={share}>📤 שליחת קישור</button><button className="big-btn" onClick={() => copy(link)}>העתקת קישור</button></div>
            <details><summary>המפתח בכתב (אם אי אפשר לסרוק)</summary><code className="secret" dir="ltr">{prettySecret(secret)}</code><button className="link-btn" onClick={() => copy(prettySecret(secret))}>העתקה</button></details>
            <button className="big-btn" onClick={() => syncNow()}>🔄 סנכרן עכשיו</button>
            {device.sync.lost && (
              <div className="field">הוזן מפתח חדש מהטלפון השני?
                <textarea rows={2} dir="ltr" value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="הדביקו מפתח או קישור" />
                <button className="big-btn primary" onClick={async () => { const k = newKey.split('/').pop() ?? newKey; if (!isValidSecret(k)) { setMsg('המפתח לא תקין'); return } setMsg((await rejoinWithSecret(k)) ? 'חובר מחדש ✓' : 'המפתח לא נמצא בשרת'); setNewKey('') }}>חיבור מחדש</button>
              </div>
            )}
            <button className="big-btn danger" onClick={async () => { if (!confirm('ייווצר מפתח חדש והמפתח הישן יפסיק לעבוד (למשל אם טלפון אבד). בן/בת הזוג יצטרכו להצטרף שוב עם הקישור החדש. להמשיך?')) return; setBusy(true); try { await rotateKey(); setMsg('המפתח הוחלף. שלחו עכשיו את הקישור החדש.') } catch { setMsg('ההחלפה נכשלה (אין חיבור?)') } setBusy(false) }}>🔑 החלפת מפתח (אם טלפון אבד)</button>
            <button className="link-btn" onClick={() => { if (confirm('לנתק את הטלפון הזה מהסנכרון? הנתונים יישארו בטלפון.')) leaveTrip() }}>ניתוק מהסנכרון</button>
          </>
        )}
        <p className="hint"><a href="#/privacy">איך הפרטיות נשמרת – הסבר פשוט</a></p>
      </section>

      <section className="card">
        <h3>חלוקה אוטומטית לפי קטגוריה</h3>
        <p className="hint">כשלא אומרים אחרת, ההוצאה תחולק כך.</p>
        {PICKABLE.map((c) => (
          <label key={c.id} className="cat-def">{c.emoji} {c.label}
            <select value={meta.catDefaults[c.id] ?? 'equal'} onChange={(e) => updateMeta({ catDefaults: { ...meta.catDefaults, [c.id]: e.target.value as CatDefault } })}>
              <option value="equal">חצי-חצי</option><option value="payer">אישי למי ששילם</option><option value="other">השני חייב הכול</option>
            </select>
          </label>
        ))}
      </section>

      <section className="card">
        <h3>תקציב</h3>
        <label>תקציב יומי ({sym(meta.home)})<input inputMode="decimal" value={meta.dailyBudgetMinor ? meta.dailyBudgetMinor / 100 : ''} placeholder="ללא" onChange={(e) => updateMeta({ dailyBudgetMinor: toMinor(parseFloat(e.target.value) || 0) || undefined })} /></label>
        <label>או: תקציב כולל לטיול ({sym(meta.home)})<input inputMode="decimal" value={meta.tripBudgetMinor ? meta.tripBudgetMinor / 100 : ''} placeholder="ללא" onChange={(e) => updateMeta({ tripBudgetMinor: toMinor(parseFloat(e.target.value) || 0) || undefined })} /></label>
        <label>תאריך סיום הטיול (כדי לחשב "נשאר להיום")<input type="date" value={meta.tripEnd ?? ''} onChange={(e) => updateMeta({ tripEnd: e.target.value || undefined })} /></label>
        {countries.length > 0 && <p className="hint">תקציב יומי לפי מדינה:</p>}
        {countries.map((c) => (
          <label key={c}>{c}<input inputMode="decimal" placeholder="ללא" value={meta.countryBudgets?.[c] ? meta.countryBudgets[c] / 100 : ''} onChange={(e) => { const v = toMinor(parseFloat(e.target.value) || 0); const cb = { ...(meta.countryBudgets ?? {}) }; if (v) cb[c] = v; else delete cb[c]; updateMeta({ countryBudgets: cb }) }} /></label>
        ))}
      </section>

      <section className="card">
        <h3>מטבעות מועדפים</h3>
        <div className="chips">{meta.favorites.map((c) => <button key={c} className="chip on" onClick={() => updateMeta({ favorites: meta.favorites.filter((f) => f !== c) })}>{c} ✕</button>)}<button className="chip" onClick={() => setCurSheet(true)}>＋ הוספה</button></div>
        {curSheet && <CurrencySheet meta={meta} value="" onClose={() => setCurSheet(false)} onPick={(c) => { if (!meta.favorites.includes(c)) updateMeta({ favorites: [...meta.favorites, c] }); setCurSheet(false) }} />}
      </section>

      <RecurringSection />

      <section className="card">
        <h3>גיבוי וייצוא</h3>
        <label>סיסמה לגיבוי (לא חובה – מצפינה את הקובץ)<input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" /></label>
        <div className="row2">
          <button className="big-btn" onClick={async () => download(`half-half-backup-${todayStr()}.json`, await exportBackup(pass || undefined), 'application/json')}>💾 גיבוי{pass ? ' מוצפן' : ''}</button>
          <button className="big-btn" onClick={() => download(`half-half-${todayStr()}.csv`, exportCsv(), 'text/csv;charset=utf-8')}>📊 אקסל (CSV)</button>
        </div>
        <button className="big-btn" onClick={() => fileRef.current?.click()}>📂 שחזור מקובץ גיבוי</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void doImport(f); e.target.value = '' }} />
        {msg && <div className="warn">{msg}</div>}
      </section>

      <section className="card">
        <h3>מראה</h3>
        <div className="seg">{([['auto', 'לפי המכשיר'], ['light', 'בהיר'], ['dark', 'כהה']] as const).map(([k, l]) => <button key={k} className={device.theme === k ? 'on' : ''} onClick={() => updateDevice({ theme: k })}>{l}</button>)}</div>
      </section>

      <section className="card">
        <h3>עוד</h3>
        <button className="big-btn" onClick={() => go('privacy')}>🔒 פרטיות</button>
        {isWorkspace() ? (
          <>
            <button className="big-btn" onClick={() => { if (confirm('לאפס את נתוני הדמה?')) { import('../lib/store').then((m) => m.resetWorkspace()) } }}>איפוס נתוני דמה</button>
            <button className="big-btn primary" onClick={() => { setWorkspaceMode(false); location.hash = '#/'; location.reload() }}>יציאה ממצב ניסיון</button>
          </>
        ) : (
          <button className="big-btn" onClick={() => go('workspace')}>🧪 מצב ניסיון (נתוני דמה)</button>
        )}
        <p className="hint">גרסה: {(window as unknown as { __built?: string }).__built?.slice(0, 16)} · שער נוכחי לדוגמה: 1 USD = {fmt(Math.round(defaultRate('USD').rate * 100))} {sym(meta.home)}</p>
      </section>
    </div>
  )
}

function JoinExisting() {
  const [v, setV] = useState('')
  const [m, setM] = useState('')
  return (
    <details>
      <summary>או: להצטרף למפתח שקיבלתי</summary>
      <textarea rows={2} dir="ltr" value={v} onChange={(e) => setV(e.target.value)} placeholder="הדביקו מפתח או קישור" />
      <button className="big-btn" onClick={async () => { const k = v.split('/').pop() ?? v; if (!isValidSecret(k)) { setM('המפתח לא תקין'); return } setM((await rejoinWithSecret(k)) ? 'חובר ✓' : 'לא נמצא בשרת') }}>חיבור</button>
      {m && <div className="warn">{m}</div>}
    </details>
  )
}

function RecurringSection() {
  const { meta, device } = useStore()
  const [open, setOpen] = useState(false)
  const [t, setT] = useState({ title: '', amount: '', currency: meta.home, every: 'month' as 'month' | 'week', day: 1, payer: device.me as PID, category: 'lodging' })
  const [curSheet, setCurSheet] = useState(false)
  const add = () => {
    const amountMinor = toMinor(parseFloat(t.amount.replace(',', '.')) || 0)
    if (!amountMinor || !t.title.trim()) return
    const rate = defaultRate(t.currency).rate || 1
    const rec: Recurring = {
      id: newId(), title: t.title.trim(), amountMinor, currency: t.currency, rate, payer: t.payer, category: t.category, split: { mode: 'equal' },
      every: t.every, day: t.day, start: todayStr(), country: device.country, city: device.city,
    }
    updateMeta({ recurring: [...meta.recurring, rec] })
    setOpen(false)
    setT({ ...t, title: '', amount: '' })
    import('../lib/store').then((m) => m.generateRecurring())
  }
  return (
    <section className="card">
      <h3>הוצאות קבועות (שכירות, סים, ביטוח)</h3>
      {meta.recurring.map((r) => (
        <div key={r.id} className="row-btn"><span className="grow">{r.title} · {fmt(r.amountMinor)} {sym(r.currency)} · {r.every === 'month' ? `כל חודש ב-${r.day}` : 'כל שבוע'}</span><button className="star" onClick={() => updateMeta({ recurring: meta.recurring.filter((x) => x.id !== r.id) })} aria-label="הסר">✕</button></div>
      ))}
      {!open ? <button className="big-btn" onClick={() => setOpen(true)}>＋ הוצאה קבועה</button> : (
        <div className="form">
          <label>שם<input value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} placeholder="שכר דירה" /></label>
          <label>סכום<input inputMode="decimal" value={t.amount} onChange={(e) => setT({ ...t, amount: e.target.value })} /></label>
          <button className="chip" onClick={() => setCurSheet(true)}>{t.currency} ▾</button>
          <div className="seg"><button className={t.every === 'month' ? 'on' : ''} onClick={() => setT({ ...t, every: 'month', day: 1 })}>כל חודש</button><button className={t.every === 'week' ? 'on' : ''} onClick={() => setT({ ...t, every: 'week', day: 0 })}>כל שבוע</button></div>
          {t.every === 'month' ? <label>ביום בחודש<input type="number" min={1} max={28} value={t.day} onChange={(e) => setT({ ...t, day: Math.min(28, Math.max(1, +e.target.value || 1)) })} /></label>
            : <label>ביום<select value={t.day} onChange={(e) => setT({ ...t, day: +e.target.value })}>{['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'].map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>}
          <label>קטגוריה<select value={t.category} onChange={(e) => setT({ ...t, category: e.target.value })}>{PICKABLE.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.label}</option>)}</select></label>
          <PayerToggle meta={meta} value={t.payer} onChange={(p) => setT({ ...t, payer: p })} />
          <button className="big-btn primary" onClick={add}>הוסף</button>
          {curSheet && <CurrencySheet meta={meta} value={t.currency} onClose={() => setCurSheet(false)} onPick={(c) => { setT({ ...t, currency: c }); setCurSheet(false) }} />}
        </div>
      )}
      <p className="hint">ההוצאה נרשמת אוטומטית בכל תאריך מתאים, וחולקת חצי-חצי.</p>
    </section>
  )
}

export { CURRENCY_CODES }
