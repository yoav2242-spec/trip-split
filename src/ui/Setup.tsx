import { useEffect, useState } from 'react'
import type { Meta, PID, Rec } from '../lib/types'
import { CURRENCY_CODES, CURRENCY_NAMES } from '../lib/currencies'
import { finishSetup, useStore } from '../lib/store'
import { isValidSecret, joinTrip, normalizeSecret, peekTrip, syncAvailable } from '../lib/sync'
import { go } from './common'

export default function Setup({ joinSecret }: { joinSecret?: string }) {
  useStore()
  const [mode, setMode] = useState<'new' | 'join'>(joinSecret ? 'join' : 'new')
  useEffect(() => { if (joinSecret) setMode('join') }, [joinSecret])
  return (
    <div className="page setup">
      <h1>חצי-חצי</h1>
      <p className="lead">חלוקת הוצאות בטיול – בלי ריבים ובלי אקסל.</p>
      <div className="seg">
        <button className={mode === 'new' ? 'on' : ''} onClick={() => setMode('new')}>טיול חדש</button>
        <button className={mode === 'join' ? 'on' : ''} onClick={() => setMode('join')}>להצטרף למפתח של בן/בת הזוג</button>
      </div>
      {mode === 'new' ? <NewTrip /> : <JoinTrip key={joinSecret} initial={joinSecret} />}
      <p className="hint"><a href="#/privacy">איך הפרטיות שלכם נשמרת</a></p>
    </div>
  )
}

function NewTrip() {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [home, setHome] = useState('ILS')
  const [me, setMe] = useState<PID>('a')
  const ok = a.trim() && b.trim() && a.trim() !== b.trim()
  return (
    <div className="form">
      <label>השם שלי<input value={a} onChange={(e) => setA(e.target.value)} placeholder="למשל: יואב" autoFocus /></label>
      <label>שם בן/בת הזוג<input value={b} onChange={(e) => setB(e.target.value)} placeholder="למשל: מיכל" /></label>
      <label>מטבע הבית
        <select value={home} onChange={(e) => setHome(e.target.value)}>{CURRENCY_CODES.map((c) => <option key={c} value={c}>{c} · {CURRENCY_NAMES[c]}</option>)}</select>
      </label>
      <div className="field">מי אני בטלפון הזה?
        <div className="seg">
          <button className={me === 'a' ? 'on' : ''} onClick={() => setMe('a')}>{a.trim() || 'השם הראשון'}</button>
          <button className={me === 'b' ? 'on' : ''} onClick={() => setMe('b')}>{b.trim() || 'השם השני'}</button>
        </div>
      </div>
      <button className="big-btn primary" disabled={!ok} onClick={() => { finishSetup({ a: a.trim(), b: b.trim() }, home, me); go('') }}>מתחילים</button>
      <p className="hint">אחר כך, בהגדרות, אפשר לחבר את הטלפון של בן/בת הזוג.</p>
    </div>
  )
}

function JoinTrip({ initial }: { initial?: string }) {
  const [code, setCode] = useState(initial ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [peek, setPeek] = useState<{ meta: Meta; records: Rec[]; rev: number } | null>(null)
  const available = syncAvailable()

  const look = async (c = code) => {
    setErr('')
    if (!isValidSecret(c)) { setErr('המפתח לא נראה תקין (32 תווים).'); return }
    setBusy(true)
    try { setPeek(await peekTrip(c)) } catch (e) {
      setErr((e as Error).message === 'not-found' ? 'לא מצאנו טיול עם המפתח הזה. בדקו שהעתקתם הכול.' : 'אין חיבור לשרת. נסו שוב.')
    } finally { setBusy(false) }
  }
  useEffect(() => { if (initial && available) void look(initial) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (!available) return <p className="error">הסנכרון עדיין לא הופעל בגרסה הזו, אז אי אפשר להצטרף. אפשר להתחיל טיול חדש ולחבר אחר כך.</p>
  if (peek) {
    const choose = async (me: PID) => { await joinTrip(code, me, peek); go('') }
    return (
      <div className="form">
        <p>מצאנו את הטיול של <b>{peek.meta.names.a}</b> ו<b>{peek.meta.names.b}</b> ({peek.records.length} רשומות). מי אתם?</p>
        <button className="big-btn primary" onClick={() => choose('a')}>אני {peek.meta.names.a}</button>
        <button className="big-btn primary" onClick={() => choose('b')}>אני {peek.meta.names.b}</button>
      </div>
    )
  }
  return (
    <div className="form">
      <label>המפתח (מהקישור או מה-QR של הטלפון השני)
        <textarea rows={2} dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" />
      </label>
      {err && <div className="error">{err}</div>}
      <button className="big-btn primary" disabled={busy || !code.trim()} onClick={() => look()}>{busy ? 'בודק…' : 'הצטרפות'}</button>
      <p className="hint">הדרך הקלה: פתחו את הקישור ששלחו לכם, או סרקו את ה-QR במצלמה.</p>
    </div>
  )
}

export { normalizeSecret }
