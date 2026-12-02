import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Meta, PID } from '../lib/types'

// ---------- hash router ----------
export function useHash(): string {
  const [h, setH] = useState(() => location.hash.replace(/^#\/?/, ''))
  useEffect(() => {
    const f = () => setH(location.hash.replace(/^#\/?/, ''))
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return h
}
export const go = (path: string) => { location.hash = '#/' + path }

// ---------- toast with undo ----------
interface Toast { id: number; msg: string; undo?: () => void }
let toast: Toast | null = null
const tl = new Set<() => void>()
let tid = 0
let ttimer: ReturnType<typeof setTimeout> | undefined
export function showToast(msg: string, undo?: () => void) {
  toast = { id: ++tid, msg, undo }
  tl.forEach((l) => l())
  clearTimeout(ttimer)
  ttimer = setTimeout(() => { toast = null; tl.forEach((l) => l()) }, 7000)
}
export function ToastBar() {
  const t = useSyncExternalStore((l) => { tl.add(l); return () => tl.delete(l) }, () => toast)
  if (!t) return null
  return (
    <div className="toast" role="status">
      <span>{t.msg}</span>
      {t.undo && <button onClick={() => { t.undo!(); toast = null; tl.forEach((l) => l()) }}>בטל</button>}
    </div>
  )
}

// ---------- bottom sheet ----------
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [onClose])
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head"><h3>{title}</h3><button className="x" onClick={onClose} aria-label="סגור">✕</button></div>
        {children}
      </div>
    </div>
  )
}

// ---------- people ----------
export const nameOf = (meta: Meta, p: PID) => meta.names[p] || (p === 'a' ? 'א' : 'ב')
export function Avatar({ meta, p, size = 40 }: { meta: Meta; p: PID; size?: number }) {
  return <span className={'avatar av-' + p} style={{ width: size, height: size, fontSize: size * 0.45 }}>{nameOf(meta, p).trim().charAt(0)}</span>
}
export function PayerToggle({ meta, value, onChange }: { meta: Meta; value: PID; onChange: (p: PID) => void }) {
  return (
    <div className="payer" role="radiogroup" aria-label="מי שילם">
      {(['a', 'b'] as PID[]).map((p) => (
        <button key={p} role="radio" aria-checked={value === p} className={'payer-btn' + (value === p ? ' on' : '')} onClick={() => onChange(p)}>
          <Avatar meta={meta} p={p} size={44} />
          <span>{nameOf(meta, p)}</span>
          <small>שילם/ה</small>
        </button>
      ))}
    </div>
  )
}

export function useAutoFocus<T extends HTMLElement>(on = true) {
  const ref = useRef<T>(null)
  useEffect(() => { if (on) ref.current?.focus() }, [on])
  return ref
}
