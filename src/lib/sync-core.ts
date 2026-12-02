// Network + crypto part of sync, with no dependency on the app store (so it can be unit-tested).
import type { Meta, Rec } from './types'
import { decryptJson, deriveKeys, encryptJson, type Keys } from './crypto'

export type Fetcher = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; ok: boolean; json(): Promise<any> }>

export interface Batch { records: Rec[]; meta?: Meta }
export interface PullResult { rev: number; count: number; records: Rec[]; meta?: Meta; bad: number }

const keyCache = new Map<string, Promise<Keys>>()
export const keysFor = (secret: string) => {
  let p = keyCache.get(secret)
  if (!p) { p = deriveKeys(secret); keyCache.set(secret, p) }
  return p
}

async function call(f: Fetcher, base: string, k: Keys, path: string, body: unknown) {
  return f(`${base}/r/${k.room}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': k.token }, body: JSON.stringify(body) })
}

export async function createRoom(f: Fetcher, base: string, secret: string): Promise<void> {
  const k = await keysFor(secret)
  const res = await f(`${base}/r/${k.room}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: k.token }) })
  if (!res.ok) throw new Error('create failed ' + res.status)
}
export async function deleteRoom(f: Fetcher, base: string, secret: string): Promise<void> {
  const k = await keysFor(secret)
  await call(f, base, k, '/delete', {})
}

async function open(k: Keys, blobs: Array<{ seq: number; d: string }>): Promise<{ records: Rec[]; meta?: Meta; bad: number }> {
  const records: Rec[] = []
  let meta: Meta | undefined
  let bad = 0
  for (const b of blobs) {
    try {
      const batch = await decryptJson<Batch>(k.key, b.d)
      records.push(...batch.records)
      if (batch.meta && (!meta || batch.meta.updatedAt > meta.updatedAt)) meta = batch.meta
    } catch { bad++ } // tampered or from another key: ignored
  }
  return { records, meta, bad }
}

/** One round trip: push our batch (if any), pull everything newer than `since`, optionally compact. */
export async function pushPull(
  f: Fetcher, base: string, secret: string, since: number, push: Batch[] = [],
): Promise<PullResult | 'not-found'> {
  const k = await keysFor(secret)
  const blobs = await Promise.all(push.filter((b) => b.records.length || b.meta).map((b) => encryptJson(k.key, b)))
  const res = await call(f, base, k, '/sync', { since, blobs })
  if (res.status === 404) return 'not-found'
  if (!res.ok) throw new Error('http ' + res.status)
  const data = (await res.json()) as { rev: number; count: number; blobs: Array<{ seq: number; d: string }> }
  const opened = await open(k, data.blobs)
  const out: PullResult = { rev: data.rev, count: data.count, ...opened }
  return out
}

/** Keep the server log short: replace old blobs with one encrypted snapshot of everything this device holds (call after merging everything up to rev). */
export async function compactRoom(f: Fetcher, base: string, secret: string, rev: number, snapshot: Batch): Promise<void> {
  const k = await keysFor(secret)
  const blob = await encryptJson(k.key, snapshot)
  if (blob.length > 4_500_000) return // too big to compact safely
  await call(f, base, k, '/sync', { since: rev, blobs: [], compact: { upTo: rev, blob } }).catch(() => undefined)
}
