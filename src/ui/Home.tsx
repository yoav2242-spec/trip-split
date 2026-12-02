import { useEffect, useMemo, useRef, useState } from 'react'
import { balance, effect, fmt, homeMinor, other, sym, todayStr } from '../lib/money'
import { parseText, type ParseCtx } from '../lib/parser'
import { catOf } from '../lib/categories'
import { budgetStatus, frequent } from '../lib/stats'
import { COUNTRY_LIST } from '../lib/currencies'
import { deleteRec, getState, liveRecords, saveRec, updateDevice, useStore, newId } from '../lib/store'
import { Avatar, Icon, Sheet, ThemeToggle, go, nameOf, showToast } from './common'
import { DraftEditor, currencyForCountry, draftFromParsed, patchDraft, type Draft } from './Draft'
import { saveDrafts } from './save'
import { describeSplit } from '../lib/money'
import { syncAvailable } from '../lib/sync'

type SR = { start(): void; stop(): void; lang: string; interimResults: boolean; continuous: boolean; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: (() => void) | null }
const SpeechCtor: (new () => SR) | undefined = typeof window !== 'undefined' ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : undefined

export default function Home() {
  const s = useStore()
  const { meta, device } = s
  const [text, setText] = useState('')
  const [drafts, setDrafts] = useState<Draft[] | null>(null)
  const [parsedText, setParsedText] = useState('')
  const [listening, setListening] = useState(false)
  const [sheet, setSheet] = useState<'balance' | 'place' | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const amountRef = useRef<HTMLInputElement>(null)
  const recRef = useRef<SR | null>(null)

  const recs = useMemo(() => liveRecords(s), [s.records])
  const ctx: ParseCtx = useMemo(() => ({
    names: meta.names, me: device.me, catDefaults: meta.catDefaults,
    defaultCurrency: (device.country && currencyForCountry(device.country, device)) || device.lastCurrency,
  }), [meta, device])

  useEffect(() => { inputRef.current?.focus() }, [])
  useEffect(() => {
    if (!drafts) return
    const t = setTimeout(() => { if (drafts[0].unclear.includes('amount')) amountRef.current?.focus(); else confirmRef.current?.focus() }, 30)
    return () => clearTimeout(t)
  }, [drafts?.length, parsedText]) // eslint-disable-line react-hooks/exhaustive-deps

  const live = useMemo(() => (text.trim() ? parseText(text, ctx) : []), [text, ctx])

  const parseNow = (t = text) => {
    const items = parseText(t, ctx)
    if (!t.trim() || !items.length) return
    setParsedText(t)
    setDrafts(items.map((p) => draftFromParsed(p, meta, getState().device)))
  }
  const confirm = () => {
    if (!drafts) return
    if (!saveDrafts(drafts, meta)) {
      if (drafts.every((d) => parseFloat(d.amount) > 0)) { setTimeout(() => document.getElementById('rate-input')?.focus(), 30); return }
      setDrafts(drafts.map((d) => (d.amount && parseFloat(d.amount) > 0 ? d : { ...d, unclear: [...new Set([...d.unclear, 'amount' as const])], question: 'כמה זה עלה?' })))
      setTimeout(() => amountRef.current?.focus(), 30)
      return
    }
    setDrafts(null)
    setText('')
    setTimeout(() => inputRef.current?.focus(), 30)
  }
  const cancel = () => { setDrafts(null); setTimeout(() => inputRef.current?.focus(), 30) }
  const setDraft = (i: number, p: Partial<Draft>) => setDrafts((ds) => ds && ds.map((d, j) => (j === i ? patchDraft(d, p, meta) : d)))

  const mic = () => {
    if (!SpeechCtor) return
    if (listening) { recRef.current?.stop(); return }
    const r = new SpeechCtor()
    r.lang = 'he-IL'
    r.interimResults = true
    r.continuous = false
    let finalText = ''
    r.onresult = (e: any) => {
      let t = ''
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript
      finalText = t
      setText(t)
    }
    r.onend = () => { setListening(false); if (finalText.trim()) parseNow(finalText) }
    r.onerror = () => setListening(false)
    recRef.current = r
    setListening(true)
    r.start()
  }

  const net = balance(recs)
  const today = todayStr()
  const budget = budgetStatus(meta, recs, today)
  const spentToday = budget ? budget.spentToday : recs.filter((r) => r.date === today && r.kind === 'expense').reduce((n, r) => n + homeMinor(r), 0)
  const freq = useMemo(() => frequent(recs), [recs])
  const first = live[0]
  const debtor = net > 0 ? 'b' : 'a'

  const repeat = (id: string) => {
    const r = recs.find((x) => x.id === id)
    if (!r) return
    const copy = saveRec({ ...r, id: newId(), date: todayStr(), createdBy: device.me })
    updateDevice({ lastCurrency: r.currency, lastPayer: r.payer })
    showToast('נוסף שוב', () => deleteRec(copy.id))
  }

  return (
    <div className="page home">
      <div className="topbar">
        <button className="place-chip" onClick={() => setSheet('place')}>📍 {device.country ? device.country + (device.city ? ' · ' + device.city : '') : 'איפה אנחנו?'}</button>
        <span className="topbar-end">
          {syncAvailable() && device.sync.secret && <span className={'sync-dot' + (device.sync.error ? ' bad' : '')} title={device.sync.error ?? 'מסונכרן'}>{device.sync.error ? '⚠️' : '●'} </span>}
          <ThemeToggle />
        </span>
      </div>

      <form className="composer" onSubmit={(e) => { e.preventDefault(); drafts && text === parsedText ? confirm() : parseNow() }}>
        <input
          ref={inputRef}
          className="free-input"
          value={text}
          autoFocus
          enterKeyHint="send"
          placeholder="כתבו מה קרה, למשל: קפה 20"
          aria-label="כתוב מה קרה"
          onChange={(e) => { setText(e.target.value); if (drafts) setDrafts(null) }}
        />
        {SpeechCtor && <button type="button" className={'mic' + (listening ? ' on' : '')} onClick={mic} aria-label="הקלטה קולית"><Icon name="mic" size={28} /></button>}
        <button type="submit" className="send" aria-label="שלח" disabled={!text.trim()}><Icon name="send" size={28} /></button>
      </form>

      {!drafts && first && (
        <div className="live-chips" aria-live="polite">
          {live.map((p, i) => (
            <div className="chips" key={i}>
              <button className={'chip' + (p.amountMinor === undefined ? ' flag' : '')} onClick={() => parseNow()}>{p.amountMinor !== undefined ? `${fmt(p.amountMinor)} ${sym(p.currency)}` : 'סכום?'}</button>
              <button className="chip" onClick={() => parseNow()}>{nameOf(meta, p.payer)} שילם/ה</button>
              <button className={'chip' + (!p.categoryFound ? ' flag' : '')} onClick={() => parseNow()}>{catOf(p.category).emoji} {catOf(p.category).label}</button>
              <button className="chip" onClick={() => parseNow()}>{describeSplit(p.split, meta.names)}</button>
            </div>
          ))}
        </div>
      )}

      {drafts && (
        <div className="confirm-card">
          <h2>הבנתי כך, נכון?</h2>
          {drafts.map((d, i) => (
            <div key={d.id} className="draft">
              {drafts.length > 1 && <div className="draft-n">הוצאה {i + 1}</div>}
              <DraftEditor compact d={d} meta={meta} set={(p) => setDraft(i, p)} amountRef={i === 0 ? amountRef : undefined} onEnter={confirm} />
            </div>
          ))}
          <button ref={confirmRef} className="big-btn primary confirm" onClick={confirm}>✓ כן, שמור{drafts.length > 1 ? ` (${drafts.length})` : ''}</button>
          <button className="link-btn" onClick={cancel}>ביטול</button>
        </div>
      )}

      {!drafts && (
        <>
          <button className="balance" onClick={() => setSheet('balance')} aria-label="פירוט החוב">
            {net === 0 ? (
              <span className="bal-text ok">הכול מסודר ✓</span>
            ) : (
              <>
                <span className="bal-names"><Avatar meta={meta} p={debtor} size={34} /> {nameOf(meta, debtor)} חייב/ת ל{nameOf(meta, other(debtor))}</span>
                <span className="bal-amt">{fmt(Math.abs(net))} {sym(meta.home)}</span>
              </>
            )}
            <small>לחצו לפירוט ‹</small>
          </button>

          <div className="today-row">
            <span>היום הוצאתם <b>{fmt(spentToday)} {sym(meta.home)}</b></span>
            {budget && <span className={'left' + (budget.left < 0 ? ' over' : '')}>{budget.left >= 0 ? 'נשאר להיום' : 'חריגה היום'} <b>{fmt(Math.abs(budget.left))} {sym(meta.home)}</b></span>}
          </div>

          {freq.length > 0 && (
            <div className="repeat">
              <small>הוסף שוב בלחיצה:</small>
              <div className="chips">
                {freq.map((f) => (
                  <button key={f.key} className="chip" onClick={() => repeat(f.rec.id)}>{catOf(f.rec.category).emoji} {f.rec.note || catOf(f.rec.category).label} {fmt(f.rec.amountMinor)} {sym(f.rec.currency)} ↻</button>
                ))}
              </div>
            </div>
          )}

          <button className="big-btn secondary" onClick={() => go('add')}>＋ הוספה ידנית</button>
          {net !== 0 && <button className="big-btn ghost" onClick={() => go('settle')}>🤝 סגרו חשבון</button>}
          <p className="examples">דוגמאות: "היא שילמה 45 דולר על מונית, אני חייב לה הכול" · "50 יורו קפה רק אני" · "מלון 800 באט, 60/40" · "מונית 45 וקפה 20"</p>
        </>
      )}

      {sheet === 'balance' && (
        <Sheet title="ממה מורכב החוב?" onClose={() => setSheet(null)}>
          <p className="hint">חיובי = {nameOf(meta, 'b')} חייב/ת ל{nameOf(meta, 'a')}. שלילי = להפך.</p>
          <div className="list">
            {recs
              .slice()
              .sort((x, y) => y.date.localeCompare(x.date) || y.updatedAt - x.updatedAt)
              .filter((r) => effect(r) !== 0)
              .slice(0, 150)
              .map((r) => (
                <button key={r.id} className="brk" onClick={() => { setSheet(null); go('edit/' + r.id) }}>
                  <span>{catOf(r.category).emoji} {r.note || catOf(r.category).label}<small> · {r.date.slice(5)} · {nameOf(meta, r.payer)} שילם/ה {fmt(homeMinor(r))}</small></span>
                  <b className={effect(r) > 0 ? 'pos' : 'neg'}>{effect(r) > 0 ? '+' : '−'}{fmt(Math.abs(effect(r)))}</b>
                </button>
              ))}
          </div>
          <div className="brk total"><span>סה״כ</span><b>{net === 0 ? '0' : `${nameOf(meta, net > 0 ? 'b' : 'a')} חייב/ת ${fmt(Math.abs(net))} ${sym(meta.home)}`}</b></div>
        </Sheet>
      )}
      {sheet === 'place' && <PlaceSheet onClose={() => setSheet(null)} />}
    </div>
  )
}

function PlaceSheet({ onClose }: { onClose: () => void }) {
  const { device } = useStore()
  const [country, setCountry] = useState(device.country)
  const [city, setCity] = useState(device.city)
  const save = () => {
    const cur = country ? currencyForCountry(country, device) : undefined
    updateDevice({ country: country.trim(), city: city.trim(), ...(cur ? { lastCurrency: cur } : {}) })
    onClose()
  }
  return (
    <Sheet title="איפה אנחנו עכשיו?" onClose={onClose}>
      <p className="hint">המדינה והעיר יתמלאו אוטומטית בכל הוצאה, והמטבע יתאים למדינה.</p>
      <div className="more">
        <label>מדינה<input list="countries" value={country} onChange={(e) => setCountry(e.target.value)} autoFocus /></label>
        <label>עיר<input value={city} onChange={(e) => setCity(e.target.value)} /></label>
      </div>
      <button className="big-btn primary" onClick={save}>שמירה</button>
    </Sheet>
  )
}

export function CountryList() {
  return <datalist id="countries">{COUNTRY_LIST.map((c) => <option key={c} value={c} />)}</datalist>
}
