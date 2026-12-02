import { useMemo, useState } from 'react'
import { deleteRec, restoreRec, useStore } from '../lib/store'
import { DraftEditor, draftFromRec, draftNew, draftToRec, draftValid, patchDraft, type Draft } from './Draft'
import { saveDrafts } from './save'
import { go, showToast } from './common'

export default function AddPage({ editId }: { editId?: string }) {
  const { meta, device, records } = useStore()
  const initial = useMemo<Draft | null>(() => {
    if (editId) { const r = records[editId]; return r ? draftFromRec(r) : null }
    return draftNew(meta, device)
  }, [editId]) // eslint-disable-line react-hooks/exhaustive-deps
  const [d, setD] = useState<Draft | null>(initial)
  const [err, setErr] = useState<string | null>(null)
  if (!d) return <div className="page"><p>ההוצאה לא נמצאה.</p><button className="big-btn" onClick={() => go('history')}>חזרה</button></div>

  const set = (p: Partial<Draft>) => setD((cur) => (cur ? patchDraft(cur, p, meta) : cur))

  const save = (draft: Draft) => {
    const bad = draftValid(draft, meta)
    if (bad) { setErr(bad); return }
    if (editId) {
      saveDrafts([draft], meta, 'עודכן')
    } else saveDrafts([draft], meta)
    go(editId ? 'history' : '')
  }
  const tapCategory = (cat: string) => {
    if (editId) return
    const next = patchDraft(d, { category: cat }, meta)
    if (!draftValid(next, meta)) save(next) // one tap: amount + category = saved
  }
  const del = () => {
    if (!editId) return
    if (!confirm('למחוק את ההוצאה?')) return
    deleteRec(editId)
    showToast('נמחק', () => restoreRec(editId))
    go('history')
  }
  void draftToRec

  return (
    <div className="page add">
      <h1>{editId ? 'עריכת הוצאה' : 'הוצאה חדשה'}</h1>
      {!editId && <p className="hint">הקלידו סכום, בחרו מי שילם, ולחיצה על קטגוריה שומרת.</p>}
      <DraftEditor d={d} meta={meta} set={set} autoFocusAmount={!editId} onCategoryTap={tapCategory} onEnter={() => save(d)} />
      {err === 'amount' && <div className="error">חסר סכום</div>}
      {err === 'rate' && <div className="error">חסר שער המרה</div>}
      <button className="big-btn primary" onClick={() => save(d)}>{editId ? 'שמירת שינויים' : 'שמור'}</button>
      {editId && <button className="big-btn danger" onClick={del}>🗑️ מחיקה</button>}
      <button className="link-btn" onClick={() => history.back()}>ביטול</button>
    </div>
  )
}
