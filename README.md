# חצי-חצי (trip-split)

Offline-first PWA for two travellers to split trip expenses. Hebrew, RTL, free-text entry, end-to-end encrypted sync.

- `npm run dev` - dev server. `npm test` - unit tests. `npm run build` - production build.
- `npm run deploy` - tests + build + publish to GitHub Pages (gh-pages branch).
- Test workspace with pretend data: open `#/workspace` in the app.

## Encrypted sync server (Cloudflare Worker + KV, free tier)
The server stores only opaque ciphertext (see the in-app privacy screen). One-time setup:

1. `cd worker && npx wrangler login`
2. `npx wrangler kv namespace create TRIPS` and paste the printed `id` into `worker/wrangler.toml`
3. `npx wrangler deploy` and copy the printed `https://...workers.dev` address
4. Put it in `.env.production` as `VITE_SYNC_URL=https://...workers.dev` (not a secret), then `npm run deploy`

Local testing: `npm run mock` and `VITE_SYNC_URL=http://localhost:8787 npm run dev`, then `node scripts/e2e.mjs`.
