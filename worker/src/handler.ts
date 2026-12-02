// Sync server logic, shared by the Cloudflare Worker and the local mock server.
//
// PRIVACY MODEL: the server only ever stores opaque, end-to-end encrypted blobs (it never sees
// amounts, names, categories or notes). A room is addressed by an unguessable 256-bit id derived
// from the pairing secret; there is no endpoint that lists rooms. Writes need a token that is also
// derived from the secret (only its hash is stored). Request bodies are never logged.

export interface KV {
  get(key: string): Promise<string | null>
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
}

export interface Opts {
  /** Exact origins allowed to call the API (e.g. "https://user.github.io"), or '*' for the local mock. */
  allowedOrigins: string[] | '*'
  requireHttps: boolean
  ip: string
  now?: number
}

interface Doc { t: string; seq: number; blobs: Array<{ seq: number; d: string }>; touched: number }

const ROOM_RE = /^[a-f0-9]{64}$/
const B64_RE = /^[A-Za-z0-9+/_=-]+$/
export const LIMITS = {
  maxBody: 6_000_000, // chars per request (a compaction snapshot can be large)
  maxBlob: 120_000, // chars per blob
  maxBlobsPerPush: 20,
  maxRoomChars: 8_000_000,
  ttlSeconds: 400 * 24 * 3600, // auto-expiry only after >13 months of no activity
  touchEveryMs: 7 * 24 * 3600 * 1000,
  syncPerMinute: 240,
  createPerHour: 10,
}

const hits = new Map<string, number[]>()
function limited(key: string, max: number, windowMs: number, now: number): boolean {
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  if (arr.length >= max) { hits.set(key, arr); return true }
  arr.push(now)
  hits.set(key, arr)
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k)
  return false
}
export const _resetLimits = () => hits.clear()

async function sha256hex(s: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('')
}
function safeEq(a: string, b: string) {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

export async function handle(req: Request, kv: KV, opts: Opts): Promise<Response> {
  const now = opts.now ?? Date.now()
  const origin = req.headers.get('origin')
  const originOk = opts.allowedOrigins === '*' || !origin || opts.allowedOrigins.includes(origin)
  const cors: Record<string, string> = origin && originOk ? {
    'access-control-allow-origin': opts.allowedOrigins === '*' ? '*' : origin,
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type,x-token',
    'access-control-max-age': '86400',
    vary: 'Origin',
  } : {}
  const out = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...cors } })

  const url = new URL(req.url)
  if (opts.requireHttps && url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return out({ error: 'https only' }, 403)
  if (!originOk) return out({ error: 'forbidden' }, 403)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

  const path = url.pathname.replace(/\/+$/, '')
  if (req.method === 'GET' && (path === '' || path === '/health')) return out({ ok: true })
  const m = path.match(/^\/r\/([a-f0-9]{64})(\/sync|\/delete)?$/)
  if (req.method !== 'POST' || !m || !ROOM_RE.test(m[1])) return out({ error: 'not found' }, 404)
  const room = m[1]
  const action = m[2] ?? ''

  const len = Number(req.headers.get('content-length') ?? 0)
  if (len > LIMITS.maxBody) return out({ error: 'too large' }, 413)
  const text = await req.text()
  if (text.length > LIMITS.maxBody) return out({ error: 'too large' }, 413)
  let body: any
  try { body = JSON.parse(text || '{}') } catch { return out({ error: 'bad body' }, 400) }
  if (typeof body !== 'object' || body === null) return out({ error: 'bad body' }, 400)

  if (action === '') {
    // create a room
    if (limited('c:' + opts.ip, LIMITS.createPerHour, 3600_000, now)) return out({ error: 'slow down' }, 429)
    if (typeof body.token !== 'string' || body.token.length < 32 || body.token.length > 200) return out({ error: 'bad token' }, 400)
    if (await kv.get('r:' + room)) return out({ error: 'exists' }, 409)
    const doc: Doc = { t: await sha256hex(body.token), seq: 0, blobs: [], touched: now }
    await kv.put('r:' + room, JSON.stringify(doc), { expirationTtl: LIMITS.ttlSeconds })
    return out({ ok: true })
  }

  if (limited('s:' + opts.ip, LIMITS.syncPerMinute, 60_000, now)) return out({ error: 'slow down' }, 429)
  const token = req.headers.get('x-token') ?? ''
  const raw = await kv.get('r:' + room)
  const doc = raw ? (JSON.parse(raw) as Doc) : null
  // unknown room and wrong token look identical, so rooms cannot be probed
  if (!doc || !token || !safeEq(doc.t, await sha256hex(token))) return out({ error: 'not found' }, 404)

  if (action === '/delete') {
    await kv.delete('r:' + room)
    return out({ ok: true })
  }

  let changed = false
  const since = Math.max(0, Number(body.since) || 0)
  if (body.compact) {
    const c = body.compact as { upTo?: number; blob?: string }
    if (typeof c.upTo !== "number" || typeof c.blob !== 'string' || c.blob.length > LIMITS.maxBlob * 40 || !B64_RE.test(c.blob) || c.upTo > doc.seq || c.upTo < 1) return out({ error: 'bad compact' }, 400)
    const upTo = c.upTo
    doc.blobs = [{ seq: upTo, d: c.blob }, ...doc.blobs.filter((b) => b.seq > upTo)]
    changed = true
  }
  const incoming: unknown = body.blobs ?? []
  if (!Array.isArray(incoming) || incoming.length > LIMITS.maxBlobsPerPush) return out({ error: 'bad blobs' }, 400)
  for (const b of incoming) if (typeof b !== 'string' || b.length > LIMITS.maxBlob || !B64_RE.test(b)) return out({ error: 'bad blob' }, 400)
  if (incoming.length) {
    const size = doc.blobs.reduce((n, b) => n + b.d.length, 0) + (incoming as string[]).reduce((n, b) => n + b.length, 0)
    if (size > LIMITS.maxRoomChars) return out({ error: 'room full' }, 413)
    for (const b of incoming as string[]) doc.blobs.push({ seq: ++doc.seq, d: b })
    changed = true
  }
  if (changed || now - doc.touched > LIMITS.touchEveryMs) {
    doc.touched = now
    await kv.put('r:' + room, JSON.stringify(doc), { expirationTtl: LIMITS.ttlSeconds })
  }
  return out({ rev: doc.seq, count: doc.blobs.length, blobs: doc.blobs.filter((b) => b.seq > since) })
}
