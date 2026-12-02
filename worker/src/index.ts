import { handle } from './handler.ts'

interface Env {
  TRIPS: { get(k: string): Promise<string | null>; put(k: string, v: string, o?: { expirationTtl?: number }): Promise<void>; delete(k: string): Promise<void> }
  /** Comma-separated list of origins allowed to call this server, e.g. https://yoav2242-spec.github.io */
  ALLOWED_ORIGIN: string
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    return handle(
      req,
      { get: (k) => env.TRIPS.get(k), put: (k, v, o) => env.TRIPS.put(k, v, o), delete: (k) => env.TRIPS.delete(k) },
      {
        allowedOrigins: (env.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean),
        requireHttps: true,
        ip: req.headers.get('cf-connecting-ip') ?? 'unknown',
      },
    )
  },
}
