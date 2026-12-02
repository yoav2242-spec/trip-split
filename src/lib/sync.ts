import type { Meta, PID, Rec } from './types'
import { clearDirty, getState, isWorkspace, joinSetup, markAllDirty, mergeIncoming, setOnChange, setSync } from './store'
import { generateSecret, isValidSecret, normalizeSecret, prettySecret } from './crypto'
import { compactRoom, createRoom, deleteRoom, pushPull, type Batch, type Fetcher } from './sync-core'

export const SYNC_URL: string = ((import.meta.env.VITE_SYNC_URL as string | undefined) ?? '').replace(/\/+$/, '')
export const syncAvailable = () => !!SYNC_URL && !isWorkspace()
export { prettySecret, isValidSecret, normalizeSecret }

/** The link puts the secret after the "#", which browsers never send to any server. */
export const joinLink = (secret: string) => `${location.origin}${location.pathname}#/join/${normalizeSecret(secret)}`

const fetcher: Fetcher = async (url, init) => {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 20000)
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, cache: 'no-store', referrerPolicy: 'no-referrer' })
  } finally { clearTimeout(t) }
}

const CHUNK = 60
function batches(records: Rec[], meta?: Meta): Batch[] {
  const out: Batch[] = []
  for (let i = 0; i < records.length; i += CHUNK) out.push({ records: records.slice(i, i + CHUNK) })
  if (meta) (out[0] ?? (out[0] = { records: [] })).meta = meta
  return out
}

export async function createTrip(): Promise<string> {
  const secret = generateSecret()
  await createRoom(fetcher, SYNC_URL, secret)
  setSync({ secret, rev: 0, lastAt: 0, error: undefined, lost: false })
  markAllDirty()
  await syncNow()
  return secret
}

/** Read a trip's names (and data) with the secret, before joining. */
export async function peekTrip(secretRaw: string): Promise<{ meta: Meta; records: Rec[]; rev: number }> {
  const secret = normalizeSecret(secretRaw)
  const r = await pushPull(fetcher, SYNC_URL, secret, 0)
  if (r === 'not-found') throw new Error('not-found')
  if (!r.meta) throw new Error(r.bad ? 'wrong-key' : 'not-found')
  return { meta: r.meta, records: r.records, rev: r.rev }
}

export async function joinTrip(secretRaw: string, me: PID, peek: { meta: Meta; records: Rec[]; rev: number }) {
  const secret = normalizeSecret(secretRaw)
  joinSetup(peek.meta, me, secret)
  mergeIncoming(peek.records, undefined, { silent: true })
  setSync({ rev: peek.rev, lastAt: Date.now(), error: undefined, lost: false })
}

/** Re-pair this phone using a new secret (after the other phone rotated the key). Keeps local data. */
export async function rejoinWithSecret(secretRaw: string): Promise<boolean> {
  const secret = normalizeSecret(secretRaw)
  const r = await pushPull(fetcher, SYNC_URL, secret, 0)
  if (r === 'not-found') return false
  setSync({ secret, rev: 0, lastAt: 0, error: undefined, lost: false })
  markAllDirty()
  await syncNow()
  return true
}

/** Cut off a lost phone: new secret, new room, re-upload everything, delete the old room. Returns the new secret. */
export async function rotateKey(): Promise<string> {
  const old = getState().device.sync.secret
  const secret = generateSecret()
  await createRoom(fetcher, SYNC_URL, secret)
  setSync({ secret, rev: 0, lastAt: 0, error: undefined, lost: false })
  markAllDirty()
  await syncNow()
  if (old) await deleteRoom(fetcher, SYNC_URL, old).catch(() => undefined)
  return secret
}

export function leaveTrip() {
  setSync({ secret: '', rev: 0, lastAt: 0, error: undefined, lost: false })
}

let running = false
let again = false
export async function syncNow(): Promise<boolean> {
  if (!syncAvailable()) return false
  const secret = getState().device.sync.secret
  if (!secret) return false
  if (running) { again = true; return false }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
  running = true
  try {
    for (let round = 0; round < 20; round++) {
      const s = getState()
      const sent: Record<string, number> = {}
      const recs: Rec[] = []
      for (const id of s.device.dirty) {
        const r = s.records[id]
        if (r) { recs.push(r); sent[id] = r.updatedAt }
      }
      const take = recs.slice(0, CHUNK * 10)
      const takeSent: Record<string, number> = {}
      for (const r of take) takeSent[r.id] = sent[r.id]
      const metaSent = s.device.metaDirty
      const res = await pushPull(fetcher, SYNC_URL, secret, s.device.sync.rev, batches(take, metaSent ? s.meta : undefined))
      if (res === 'not-found') { setSync({ error: 'השרת לא מכיר את המפתח הזה. ייתכן שהחיבור הוחלף.', lost: true }); return false }
      clearDirty(takeSent, metaSent)
      mergeIncoming(res.records, res.meta, { silent: true })
      setSync({ rev: res.rev, lastAt: Date.now(), error: res.bad ? 'חלק מהנתונים בשרת לא עברו אימות והתעלמנו מהם' : undefined, lost: false })
      if (res.count > 150 && getState().device.dirty.length === 0) {
        const st = getState()
        void compactRoom(fetcher, SYNC_URL, secret, res.rev, { records: Object.values(st.records), meta: st.meta })
      }
      if (take.length >= recs.length) break
    }
    return true
  } catch {
    setSync({ error: 'אין חיבור – נסנכרן כשיחזור' })
    return false
  } finally {
    running = false
    if (again) { again = false; setTimeout(syncNow, 300) }
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
export function startAutoSync() {
  if (!syncAvailable()) return
  setOnChange(() => {
    clearTimeout(timer)
    timer = setTimeout(syncNow, 800)
  })
  const kick = () => { if (document.visibilityState === 'visible') void syncNow() }
  document.addEventListener('visibilitychange', kick)
  window.addEventListener('focus', kick)
  window.addEventListener('online', kick)
  setInterval(kick, 20000)
  kick()
}
