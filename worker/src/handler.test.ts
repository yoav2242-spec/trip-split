import { beforeEach, describe, expect, it } from 'vitest'
import { _resetLimits, handle, type KV, type Opts } from './handler.ts'
import { decryptJson, deriveKeys, encryptJson, generateSecret, isValidSecret, normalizeSecret, decryptWithPassphrase, encryptWithPassphrase } from '../../src/lib/crypto.ts'
import { compactRoom, createRoom, pushPull, type Fetcher } from '../../src/lib/sync-core.ts'
import type { Rec } from '../../src/lib/types.ts'

const mem = () => {
  const m = new Map<string, string>()
  const kv: KV = { get: async (k) => m.get(k) ?? null, put: async (k, v) => void m.set(k, v), delete: async (k) => void m.delete(k) }
  return { kv, m }
}
const baseOpts: Opts = { allowedOrigins: ['https://app.example'], requireHttps: true, ip: '1.1.1.1' }

/** A fetch that goes straight into the handler, recording every request body the server would see. */
function wire(kv: KV, opts: Partial<Opts> = {}) {
  const seen: string[] = []
  const f: Fetcher = async (url, init) => {
    seen.push(init.body, url, JSON.stringify(init.headers))
    const res = await handle(new Request(url, { method: init.method, headers: { origin: 'https://app.example', ...init.headers }, body: init.body }), kv, { ...baseOpts, ...opts })
    return { status: res.status, ok: res.ok, json: () => res.json() }
  }
  return { f, seen }
}
const BASE = 'https://sync.example'
const rec = (id: string, updatedAt: number, extra: Partial<Rec> = {}): Rec => ({
  id, kind: 'expense', amountMinor: 123456, currency: 'THB', rate: 0.1, payer: 'a', category: 'food', split: { mode: 'equal' }, note: 'סודי-ארוחה-מיוחדת', date: '2026-03-10', country: 'תאילנד', city: 'פוקט', updatedAt, ...extra,
})

beforeEach(() => _resetLimits())

describe('crypto', () => {
  it('secret is 160 bits, derived keys differ, round-trip works', async () => {
    const s = generateSecret()
    expect(s).toHaveLength(32)
    expect(isValidSecret(s)).toBe(true)
    expect(normalizeSecret(s.toLowerCase().replace(/(.{4})/g, '$1-'))).toBe(s)
    const k = await deriveKeys(s)
    expect(k.room).toMatch(/^[a-f0-9]{64}$/)
    expect(k.token).not.toBe(k.room)
    const c1 = await encryptJson(k.key, { hello: 'עולם', n: 5 })
    const c2 = await encryptJson(k.key, { hello: 'עולם', n: 5 })
    expect(c1).not.toBe(c2) // fresh IV each time
    expect(await decryptJson(k.key, c1)).toEqual({ hello: 'עולם', n: 5 })
  })
  it('detects tampering and wrong keys', async () => {
    const k = await deriveKeys(generateSecret())
    const other = await deriveKeys(generateSecret())
    const c = await encryptJson(k.key, { a: 1 })
    const bytes = atob(c).split('')
    bytes[20] = String.fromCharCode(bytes[20].charCodeAt(0) ^ 1)
    await expect(decryptJson(k.key, btoa(bytes.join('')))).rejects.toThrow()
    await expect(decryptJson(other.key, c)).rejects.toThrow()
  })
  it('passphrase backup round-trip and wrong passphrase', async () => {
    const file = await encryptWithPassphrase('correct horse', { records: [1, 2, 3] })
    expect(file).not.toContain('records')
    expect(await decryptWithPassphrase('correct horse', file)).toEqual({ records: [1, 2, 3] })
    await expect(decryptWithPassphrase('wrong', file)).rejects.toThrow()
  })
})

describe('encrypted sync through the server', () => {
  it('two devices sync; the server never receives plaintext', async () => {
    const { kv, m } = mem()
    const { f, seen } = wire(kv)
    const secret = generateSecret()
    await createRoom(f, BASE, secret)

    // device 1 pushes a record
    const r1 = await pushPull(f, BASE, secret, 0, [{ records: [rec('e1', 10)], meta: { names: { a: 'יואב-שם-פרטי', b: 'מיכל' }, updatedAt: 1 } as any }])
    expect(r1).not.toBe('not-found')
    // device 2 (same secret) pulls and decrypts
    const r2 = await pushPull(f, BASE, secret, 0)
    if (r2 === 'not-found') throw new Error('nf')
    expect(r2.records[0].note).toBe('סודי-ארוחה-מיוחדת')
    expect(r2.meta?.names.a).toBe('יואב-שם-פרטי')
    // device 2 edits (newer) and deletes another with a tombstone
    await pushPull(f, BASE, secret, r2.rev, [{ records: [rec('e1', 20, { amountMinor: 999 }), rec('e2', 21, { deleted: true })] }])
    const r3 = await pushPull(f, BASE, secret, 0)
    if (r3 === 'not-found') throw new Error('nf')
    const byId = new Map<string, Rec>()
    for (const r of r3.records) { const c = byId.get(r.id); if (!c || r.updatedAt > c.updatedAt) byId.set(r.id, r) } // same LWW as the app
    expect(byId.get('e1')!.amountMinor).toBe(999)
    expect(byId.get('e2')!.deleted).toBe(true)

    // privacy: nothing readable was ever sent or stored
    const everything = seen.join('\n') + [...m.values()].join('\n')
    for (const secretWord of ['סודי-ארוחה-מיוחדת', 'יואב-שם-פרטי', 'מיכל', 'תאילנד', 'פוקט', 'food', '123456', 'THB', secret]) expect(everything).not.toContain(secretWord)
    // the room id is not the secret and the secret is not in any URL
    expect(seen.some((s) => s.includes(secret))).toBe(false)
  })
  it('server cannot be fooled: wrong secret sees nothing, tampered blobs are ignored', async () => {
    const { kv, m } = mem()
    const { f } = wire(kv)
    const secret = generateSecret()
    await createRoom(f, BASE, secret)
    await pushPull(f, BASE, secret, 0, [{ records: [rec('e1', 10)] }])
    expect(await pushPull(f, BASE, generateSecret(), 0)).toBe('not-found')
    // a malicious server flips a byte in the stored ciphertext
    const key = [...m.keys()][0]
    const doc = JSON.parse(m.get(key)!)
    const b = atob(doc.blobs[0].d).split('')
    b[30] = String.fromCharCode(b[30].charCodeAt(0) ^ 4)
    doc.blobs[0].d = btoa(b.join(''))
    m.set(key, JSON.stringify(doc))
    const r = await pushPull(f, BASE, secret, 0)
    if (r === 'not-found') throw new Error('nf')
    expect(r.records).toHaveLength(0)
    expect(r.bad).toBe(1)
  })
  it('compaction replaces old blobs with one snapshot', async () => {
    const { kv } = mem()
    const { f } = wire(kv)
    const secret = generateSecret()
    await createRoom(f, BASE, secret)
    for (let i = 0; i < 5; i++) await pushPull(f, BASE, secret, 0, [{ records: [rec('e' + i, 10 + i)] }])
    const before = await pushPull(f, BASE, secret, 0)
    if (before === 'not-found') throw new Error('nf')
    await compactRoom(f, BASE, secret, before.rev, { records: before.records })
    const after = await pushPull(f, BASE, secret, 0)
    if (after === 'not-found') throw new Error('nf')
    expect(after.count).toBe(1)
    expect(after.records).toHaveLength(5)
  })
})

describe('server hardening', () => {
  const room = 'a'.repeat(64)
  const post = (kv: KV, path: string, body: unknown, headers: Record<string, string> = {}, opts: Partial<Opts> = {}, url = 'https://sync.example') =>
    handle(new Request(url + path, { method: 'POST', headers: { origin: 'https://app.example', ...headers }, body: JSON.stringify(body) }), kv, { ...baseOpts, ...opts })

  it('refuses other origins, http, and unknown paths; has no listing endpoint', async () => {
    const { kv } = mem()
    expect((await post(kv, '/r/' + room, { token: 'x'.repeat(40) }, { origin: 'https://evil.example' })).status).toBe(403)
    expect((await post(kv, '/r/' + room, { token: 'x'.repeat(40) }, {}, {}, 'http://sync.example')).status).toBe(403)
    expect((await handle(new Request('https://sync.example/r', { method: 'GET' }), kv, baseOpts)).status).toBe(404)
    expect((await handle(new Request('https://sync.example/rooms', { method: 'GET' }), kv, baseOpts)).status).toBe(404)
  })
  it('write token is required; wrong token and unknown room look the same', async () => {
    const { kv } = mem()
    expect((await post(kv, '/r/' + room, { token: 't'.repeat(40) })).status).toBe(200)
    expect((await post(kv, '/r/' + room, { token: 't'.repeat(40) })).status).toBe(409) // cannot overwrite
    const bad = await post(kv, `/r/${room}/sync`, { since: 0, blobs: ['AAAA'] }, { 'x-token': 'nope' })
    const unknown = await post(kv, `/r/${'b'.repeat(64)}/sync`, { since: 0 }, { 'x-token': 'nope' })
    expect(bad.status).toBe(404)
    expect(unknown.status).toBe(404)
    expect((await post(kv, `/r/${room}/sync`, { since: 0, blobs: ['AAAA'] }, { 'x-token': 't'.repeat(40) })).status).toBe(200)
  })
  it('limits sizes and rate', async () => {
    const { kv } = mem()
    await post(kv, '/r/' + room, { token: 't'.repeat(40) })
    const h = { 'x-token': 't'.repeat(40) }
    expect((await post(kv, `/r/${room}/sync`, { since: 0, blobs: ['A'.repeat(130_000)] }, h)).status).toBe(400)
    expect((await post(kv, `/r/${room}/sync`, { since: 0, blobs: ['<script>'] }, h)).status).toBe(400)
    let last = 200
    for (let i = 0; i < 260; i++) last = (await post(kv, `/r/${room}/sync`, { since: 0 }, h)).status
    expect(last).toBe(429)
  })
})
