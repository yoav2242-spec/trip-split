import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Meta, PID } from '../lib/types'
import { PREF_LABEL, nextPref } from '../lib/theme'
import { updateDevice, useStore } from '../lib/store'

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

// ---------- icons (simple outline, inherit text colour) ----------
const PATHS: Record<string, string> = {
  home: 'M4 11.5 12 5l8 6.5M6.5 10v9h11v-9',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  chart: 'M5 19v-8M12 19V5M19 19v-5',
  swap: 'M5 9h13l-3-3M19 15H6l3 3',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 13a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.800 2.800l-.1-.1a1.700 1.700 0 0 0-1.900-.3 1.700 1.700 0 0 0-1 1.500V19a2 2 0 1 1-4 0v-.1a1.700 1.700 0 0 0-1.100-1.500 1.700 1.700 0 0 0-1.900.3l-.1.1a2 2 0 1 1-2.800-2.800l.1-.1a1.700 1.700 0 0 0 .3-1.900 1.700 1.700 0 0 0-1.500-1H5a2 2 0 1 1 0-4h.1a1.700 1.700 0 0 0 1.500-1.100 1.700 1.700 0 0 0-.3-1.900l-.1-.1a2 2 0 1 1 2.800-2.800l.1.100a1.700 1.700 0 0 0 1.900.3H11a1.700 1.700 0 0 0 1-1.500V5a2 2 0 1 1 4 0v.1a1.700 1.700 0 0 0 1 1.500 1.700 1.700 0 0 0 1.900-.3l.1-.1a2 2 0 1 1 2.800 2.800l-.1.100a1.700 1.700 0 0 0-.3 1.900V11a1.700 1.700 0 0 0 1.500 1H21a2 2 0 1 1 0 4h-.1a1.700 1.700 0 0 0-1.500 1Z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400',
  moon: 'M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500Z',
  mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3ZM6 11.500a6 6 0 0 0 12 0M12 17.500V21',
  send: 'M5 12h14M13 6l6 6-6 6',
  auto: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 3a9 9 0 0 1 0 18Z',
}
export function Icon({ name, size = 24 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  )
}

// ---------- quick theme toggle: follow system -> light -> dark ----------
export function ThemeToggle() {
  const { device } = useStore()
  const pref = device.theme
  const nxt = nextPref(pref)
  return (
    <button className="theme-btn" onClick={() => updateDevice({ theme: nxt })} aria-label={`מראה: ${PREF_LABEL[pref]}. לחצו למעבר ל${PREF_LABEL[nxt]}`} title={`מראה: ${PREF_LABEL[pref]}`}>
      <Icon name={pref === 'auto' ? 'auto' : pref === 'light' ? 'sun' : 'moon'} size={22} />
    </button>
  )
}
