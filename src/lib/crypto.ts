// End-to-end encryption helpers (WebCrypto). The pairing secret never leaves the two phones.
const subtle = globalThis.crypto.subtle
const enc = new TextEncoder()
const dec = new TextDecoder()

// Crockford base32 (no I, L, O, U) - easy to read out loud / retype
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function generateSecret(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(20)) // 160 bits
  let bits = 0
  let value = 0
  let out = ''
  for (const b of bytes) {
    value = (value << 8) | b
    bits += 8
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5 }
  }
  return out // 32 characters
}
export const normalizeSecret = (s: string) => s.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '')
export const isValidSecret = (s: string) => normalizeSecret(s).length === 32
export const prettySecret = (s: string) => normalizeSecret(s).match(/.{1,4}/g)?.join('-') ?? s

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('')
export function b64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

export interface Keys { key: CryptoKey; room: string; token: string }

/** From one secret derive three independent things: the encryption key, the room id and the write token. */
export async function deriveKeys(secretRaw: string): Promise<Keys> {
  const secret = normalizeSecret(secretRaw)
  const ikm = await subtle.importKey('raw', enc.encode(secret), 'HKDF', false, ['deriveBits', 'deriveKey'])
  const salt = enc.encode('half-half/v1')
  const info = (s: string) => ({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(s) }) as HkdfParams
  const key = await subtle.deriveKey(info('enc'), ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const room = hex(await subtle.deriveBits(info('room'), ikm, 256))
  const token = hex(await subtle.deriveBits(info('write-token'), ikm, 256))
  return { key, room, token }
}

/** Encrypts any JSON value. Fresh random 96-bit IV every time; output = base64(iv || ciphertext+tag). */
export async function encryptJson(key: CryptoKey, value: unknown): Promise<string> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(value))))
  const out = new Uint8Array(iv.length + ct.length)
  out.set(iv)
  out.set(ct, iv.length)
  return b64(out)
}
/** Throws if the data was modified or the key is wrong (AES-GCM authentication). */
export async function decryptJson<T = unknown>(key: CryptoKey, data: string): Promise<T> {
  const raw = unb64(data)
  if (raw.length < 29) throw new Error('bad ciphertext')
  const pt = await subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12))
  return JSON.parse(dec.decode(pt)) as T
}

// ---------- passphrase-protected backup ----------
async function passKey(pass: string, salt: Uint8Array, usage: KeyUsage[]) {
  const base = await subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey'])
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: 250_000 }, base, { name: 'AES-GCM', length: 256 }, false, usage)
}
export async function encryptWithPassphrase(pass: string, value: unknown): Promise<string> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16))
  const key = await passKey(pass, salt, ['encrypt'])
  return JSON.stringify({ app: 'half-half', v: 2, enc: true, salt: b64(salt), data: await encryptJson(key, value) })
}
export async function decryptWithPassphrase<T = unknown>(pass: string, fileText: string): Promise<T> {
  const f = JSON.parse(fileText) as { salt: string; data: string }
  const key = await passKey(pass, unb64(f.salt), ['decrypt'])
  return decryptJson<T>(key, f.data)
}
