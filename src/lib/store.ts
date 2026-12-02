import { useSyncExternalStore } from 'react'
import type { CatDefault, Device, Meta, PID, Rec, Recurring, State } from './types'
import { CATEGORIES } from './categories'
import { addDays, daysBetween, other, todayStr } from './money'
import { seedWorkspace } from './seed'
import { decryptWithPassphrase, encryptWithPassphrase } from './crypto'

// ---------- workspace (pretend-data) mode ----------
const MODE_KEY = 'ts_mode'
export function isWorkspace(): boolean {
  try { return localStorage.getItem(MODE_KEY) === 'ws' } catch { return false }
}
export function setWorkspaceMode(on: boolean) {
  try { on ? localStorage.setItem(MODE_KEY, 'ws') : localStorage.removeItem(MODE_KEY) } catch { /* ignore */ }
}
// fixed for the lifetime of the page: switching modes always reloads, so one mode can never write into the other's storage
const PFX = isWorkspace() ? 'tsws_' : 'ts_'
const prefix = () => PFX

// ---------- defaults ----------
export function defaultCatDefaults(): Record<string, CatDefault> {
  return Object.fromEntries(CATEGORIES.map((c) => [c.id, c.def]))
}
export function defaultMeta(): Meta {
  return { names: { a: '', b: '' }, home: 'ILS', favorites: ['USD', 'EUR'], catDefaults: defaultCatDefaults(), recurring: [], updatedAt: 0 }
}
export function defaultDevice(): Device {
  return {
    me: 'a', setupDone: false, country: '', city: '', lastCurrency: 'USD', lastPayer: 'a', rates: {}, countryCurrency: {},
    theme: 'auto', sync: { secret: '', rev: 0, lastAt: 0 }, dirty: [], metaDirty: false,
  }
}
export function defaultState(): State {
  return { meta: defaultMeta(), records: {}, device: defaultDevice() }
}

// ---------- persistence ----------
let state: State = load()
const listeners = new Set<() => void>()
let saveTimer: ReturnType<typeof setTimeout> | undefined

function load(): State {
  try {
    const raw = localStorage.getItem(prefix() + 'state')
    if (raw) {
      const s = JSON.parse(raw) as State
      const d = defaultState()
      return { meta: { ...d.meta, ...s.meta, catDefaults: { ...d.meta.catDefaults, ...s.meta?.catDefaults } }, records: s.records ?? {}, device: { ...d.device, ...s.device, sync: { ...d.device.sync, ...s.device?.sync } } }
    }
  } catch { /* ignore */ }
  if (isWorkspace()) return seedWorkspace()
  return defaultState()
}

function persistNow() {
  try { localStorage.setItem(prefix() + 'state', JSON.stringify(state)) } catch { /* storage full or blocked */ }
}
function commit(next: State, notify = true) {
  state = next
  clearTimeout(saveTimer)
  saveTimer = setTimeout(persistNow, 150)
  listeners.forEach((l) => l())
  if (notify) onChange?.()
}
let onChange: (() => void) | undefined
export function setOnChange(fn: () => void) { onChange = fn }

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => { clearTimeout(saveTimer); persistNow() })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { clearTimeout(saveTimer); persistNow() } })
}

export const getState = () => state
export const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l) }
export function useStore(): State { return useSyncExternalStore(subscribe, getState) }

/** Reload the state from storage (after switching real/workspace mode). */
export function reloadState() { clearTimeout(saveTimer); state = load(); listeners.forEach((l) => l()) }
export function resetWorkspace() {
  state = seedWorkspace()
  persistNow()
  listeners.forEach((l) => l())
}

// ---------- mutations ----------
let lastStamp = 0
const stamp = () => (lastStamp = Math.max(Date.now(), lastStamp + 1))
export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))

export function saveRec(r: Omit<Rec, 'updatedAt'> & { updatedAt?: number }): Rec {
  const rec: Rec = { ...r, updatedAt: stamp() }
  const dirty = state.device.dirty.includes(rec.id) ? state.device.dirty : [...state.device.dirty, rec.id]
  commit({ ...state, records: { ...state.records, [rec.id]: rec }, device: { ...state.device, dirty } })
  return rec
}
export function deleteRec(id: string) {
  const cur = state.records[id]
  if (!cur) return
  saveRec({ ...cur, deleted: true })
}
export function restoreRec(id: string) {
  const cur = state.records[id]
  if (!cur) return
  saveRec({ ...cur, deleted: false })
}
export function updateMeta(patch: Partial<Meta>) {
  commit({ ...state, meta: { ...state.meta, ...patch, updatedAt: stamp() }, device: { ...state.device, metaDirty: true } })
}
export function updateDevice(patch: Partial<Device>) {
  commit({ ...state, device: { ...state.device, ...patch } })
}

/** Merge records/meta coming from the server or a backup file; last write wins per record. */
export function mergeIncoming(records: Rec[], meta?: Meta, opts: { markDirty?: boolean; silent?: boolean } = {}): number {
  let n = 0
  const recs = { ...state.records }
  const dirty = new Set(state.device.dirty)
  for (const r of records) {
    const cur = recs[r.id]
    if (!cur || r.updatedAt > cur.updatedAt) {
      recs[r.id] = r
      n++
      if (opts.markDirty) dirty.add(r.id)
    }
  }
  let newMeta = state.meta
  let metaDirty = state.device.metaDirty
  if (meta && meta.updatedAt > state.meta.updatedAt) {
    const d = defaultMeta()
    newMeta = { ...d, ...meta, catDefaults: { ...d.catDefaults, ...meta.catDefaults }, recurring: meta.recurring ?? [] }
    if (opts.markDirty) metaDirty = true
  }
  if (n || newMeta !== state.meta) commit({ ...state, records: recs, meta: newMeta, device: { ...state.device, dirty: [...dirty], metaDirty } }, !opts.silent)
  return n
}

export function clearDirty(sent: Record<string, number>, metaSent: boolean) {
  const dirty = state.device.dirty.filter((id) => !(id in sent) || (state.records[id]?.updatedAt ?? 0) > sent[id])
  state = { ...state, device: { ...state.device, dirty, metaDirty: metaSent ? false : state.device.metaDirty } }
  clearTimeout(saveTimer)
  saveTimer = setTimeout(persistNow, 150)
}

export function markAllDirty() {
  commit({ ...state, device: { ...state.device, dirty: Object.keys(state.records), metaDirty: true } }, false)
}

export function setSync(patch: Partial<Device['sync']>) {
  state = { ...state, device: { ...state.device, sync: { ...state.device.sync, ...patch } } }
  clearTimeout(saveTimer)
  saveTimer = setTimeout(persistNow, 150)
  listeners.forEach((l) => l())
}

// ---------- setup ----------
export function finishSetup(names: { a: string; b: string }, home: string, me: PID) {
  commit({
    ...state,
    meta: { ...state.meta, names, home, updatedAt: stamp() },
    device: { ...state.device, me, setupDone: true, metaDirty: true, lastPayer: me, lastCurrency: home === 'ILS' ? 'USD' : 'ILS' },
  })
}
export function joinSetup(meta: Meta, me: PID, secret: string) {
  commit({ ...state, meta, device: { ...state.device, me, setupDone: true, lastPayer: me, sync: { secret, rev: 0, lastAt: 0 } } })
}

// ---------- derived helpers ----------
export const liveRecords = (s: State = state) => Object.values(s.records).filter((r) => !r.deleted)
export function persistentStorage() {
  try { void navigator.storage?.persist?.() } catch { /* ignore */ }
}

// ---------- recurring expenses ----------
export function generateRecurring() {
  const today = todayStr()
  const out: Rec[] = []
  for (const t of state.meta.recurring) {
    const days = Math.min(daysBetween(t.start, today), 900)
    for (let i = 0; i <= days; i++) {
      const date = addDays(t.start, i)
      const d = new Date(date + 'T12:00:00')
      const due = t.every === 'month' ? d.getDate() === Math.min(t.day, 28) : d.getDay() === t.day
      if (!due) continue
      const id = `rec-${t.id}-${date}`
      if (state.records[id]) continue
      out.push(recFromTemplate(t, id, date))
    }
  }
  if (out.length) for (const r of out) saveRec(r)
}
function recFromTemplate(t: Recurring, id: string, date: string): Rec {
  return {
    id, kind: 'expense', amountMinor: t.amountMinor, currency: t.currency, rate: t.rate, payer: t.payer, category: t.category,
    split: t.split, note: t.title, date, country: t.country, city: t.city, updatedAt: 0,
  }
}

// ---------- backup ----------
export async function exportBackup(pass?: string): Promise<string> {
  const payload = { app: 'half-half', version: 1, exportedAt: new Date().toISOString(), meta: state.meta, records: Object.values(state.records) }
  if (pass) return encryptWithPassphrase(pass, payload)
  return JSON.stringify(payload, null, 1)
}
export const isEncryptedBackup = (text: string) => { try { return JSON.parse(text)?.enc === true } catch { return false } }
export async function importBackup(text: string, pass?: string): Promise<number> {
  let data: any = JSON.parse(text)
  if (data?.enc) {
    if (!pass) throw new Error('need-pass')
    try { data = await decryptWithPassphrase(pass, text) } catch { throw new Error('wrong-pass') }
  }
  if (data?.app !== 'half-half' || !Array.isArray(data.records)) throw new Error('bad file')
  return mergeIncoming(data.records as Rec[], data.meta as Meta, { markDirty: true })
}
export function exportCsv(): string {
  const { meta } = state
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
  const rows = [['תאריך', 'סוג', 'קטגוריה', 'תיאור', 'סכום', 'מטבע', 'שער', `סכום ב-${meta.home}`, 'שילם/ה', 'חלוקה', 'מדינה', 'עיר'].map(esc).join(',')]
  const recs = liveRecords().sort((x, y) => x.date.localeCompare(y.date) || x.updatedAt - y.updatedAt)
  for (const r of recs) {
    const catLabel = CATEGORIES.find((c) => c.id === r.category)?.label ?? r.category
    const sp = r.split.mode === 'only' ? `רק ${meta.names[r.split.who ?? 'a']}` : r.split.mode === 'equal' ? 'שווה' : r.split.mode === 'percent' ? `${r.split.a}%/${r.split.b}%` : r.split.mode === 'shares' ? `${r.split.a}:${r.split.b}` : `${(r.split.a ?? 0) / 100}/${(r.split.b ?? 0) / 100}`
    rows.push([r.date, r.kind === 'payment' ? 'התחשבנות' : 'הוצאה', catLabel, r.note, (r.amountMinor / 100).toFixed(2), r.currency, r.rate, ((r.amountMinor * r.rate) / 100).toFixed(2), meta.names[r.payer], sp, r.country, r.city].map(esc).join(','))
  }
  return '﻿' + rows.join('\r\n')
}

export const otherPid = other
