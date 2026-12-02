// Local stand-in for the Cloudflare Worker, for testing sync. Run: npm run mock  (http://localhost:8787)
import { createServer } from 'node:http'
import { handle } from '../worker/src/handler.ts'

const store = new Map<string, string>()
const kv = {
  get: async (k: string) => store.get(k) ?? null,
  put: async (k: string, v: string) => void store.set(k, v),
  delete: async (k: string) => void store.delete(k),
}
const port = Number(process.env.PORT ?? 8787)

createServer(async (req, res) => {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const body = chunks.length ? Buffer.concat(chunks) : undefined
  const r = new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body })
  const out = await handle(r, kv, { allowedOrigins: '*', requireHttps: false, ip: req.socket.remoteAddress ?? 'local' })
  res.writeHead(out.status, Object.fromEntries(out.headers))
  res.end(Buffer.from(await out.arrayBuffer()))
}).listen(port, () => console.log(`mock sync server on http://localhost:${port} (stores only ciphertext)`))
