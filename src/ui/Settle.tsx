import { useState } from 'react'
import { balance, fmt, other, sym, toMinor, todayStr, describeSplit } from '../lib/money'
import { liveRecords, newId, saveRec, deleteRec, useStore } from '../lib/store'
import { go, nameOf, showToast } from './common'

export default function Settle() {
  const s = useStore()
  const { meta, device } = s
  const recs = liveRecords(s)
  const net = balance(recs)
  const debtor = net > 0 ? 'b' : 'a'
  const creditor = other(debtor)
  const [amt, setAmt] = useState(String(Math.abs(net) / 100))
  const payments = recs.filter((r) => r.kind === 'payment').sort((x, y) => y.date.localeCompare(x.date) || y.updatedAt - x.updatedAt)

  const record = () => {
    const v = parseFloat(amt.replace(',', '.'))
    if (!(v > 0)) return
    const rec = saveRec({
      id: newId(), kind: 'payment', amountMinor: toMinor(v), currency: meta.home, rate: 1, payer: debtor, category: 'settle',
      split: { mode: 'only', who: creditor }, note: 'התחשבנות', date: todayStr(), country: device.country, city: device.city, createdBy: device.me,
    })
    showToast('התשלום נרשם', () => deleteRec(rec.id))
    go('')
  }

  return (
    <div className="page">
      <h1>סגירת חשבון</h1>
      {net === 0 ? (
        <div className="big-state ok">הכול מסודר ✓<small>אין חוב בין שניכם</small></div>
      ) : (
        <>
          <div className="big-state">{nameOf(meta, debtor)} חייב/ת ל{nameOf(meta, creditor)}<b>{fmt(Math.abs(net))} {sym(meta.home)}</b></div>
          <label className="field">כמה {nameOf(meta, debtor)} מעביר/ה עכשיו?
            <div className="amount-row"><input className="amount-input" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.,]/g, ''))} /><span className="cur-btn">{sym(meta.home)}</span></div>
          </label>
          <p className="hint">אפשר גם סכום חלקי. אחרי הרישום החוב יקטן בהתאם (במלואו – יתאפס).</p>
          <button className="big-btn primary" onClick={record}>✓ רשום שהעברה בוצעה</button>
        </>
      )}
      {payments.length > 0 && (
        <>
          <h2>תשלומים קודמים</h2>
          {payments.map((p) => (
            <button key={p.id} className="item" onClick={() => go('edit/' + p.id)}>
              <span className="e">🤝</span>
              <span className="mid"><b>{nameOf(meta, p.payer)} → {nameOf(meta, other(p.payer))}</b><small>{p.date} · {describeSplit(p.split, meta.names)}</small></span>
              <span className="amt"><b>{fmt(p.amountMinor)} {sym(p.currency)}</b></span>
            </button>
          ))}
        </>
      )}
    </div>
  )
}
