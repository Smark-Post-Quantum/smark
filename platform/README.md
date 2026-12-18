# SMARK platform

The SMARK web app (Next.js 16). One Next app serves:

| Path | What |
|---|---|
| `/` | the SMARK site, copied from `../frontend` into `public/site` on every dev/build (edit the site in `frontend/`) |
| `/admin` | owner panel: password sign-in (scrypt hash in `ADMIN_PASSWORD_HASH`, httpOnly session cookie, 5 wrong tries per 15 min), sets the token CA, ticker and buy link |
| `/api/contract`, `/api/token` | public CA (the site's `ca.js` reads `/api/token`) |
| `/api/auth/nonce`, `/api/auth/verify`, `/api/auth/logout`, `/api/me` | wallet sign-in (SIWE, EIP-4361); `signIn()` in `lib/client.ts`. No page uses it yet |
| `/chat`, `/api/chat`, `/api/chat/models`, `/api/trial` | free AI chat (free models only): NVIDIA's free catalog under `NVIDIA_API_KEY`, `TRIAL_PROMPTS` (30) per browser cookie plus a shared `TRIAL_DAILY` pool; a prompt the host fails on is given back. History only in the browser (IndexedDB); the host gets no IP, user agent, cookie or wallet, and the server keeps no prompt. No key = the page says chat is not switched on |
| `/api/live`, `/api/chain`, `/api/backtest`, `/api/markets`, `/api/sessions`, `/api/health`, `/api/pq/*` | proxied to the SMARK API engine (`../src/server.mjs` run with `SERVE_WEB=0`), see `next.config.ts` |

Data (CA, admin and wallet sessions) is SQLite through `node:sqlite` in `data/smark.db`.
Not included: paid models, balances, console, API keys, deposits, the deposit mnemonic, holder credit, image/video/music.

## Run locally

```
# terminal 1: API engine
cd ..  &&  SERVE_WEB=0 HOST=127.0.0.1 PORT=5951 node src/server.mjs
# terminal 2: web
cp .env.example .env.local      # set SESSION_SECRET
npm install
npm run admin-password          # stores only the hash in .env.local
npm run dev                     # http://localhost:3200
```

## Deploy (smarkprotocol.xyz)

VPS `54.66.155.56` (shared with other sites; none of them is touched). Caddy in front, `smark-web` (Next, 127.0.0.1:3830) and `smark-api` (engine, 127.0.0.1:5951) as systemd services under `/opt/smark`.

1. DNS: A records for `smarkprotocol.xyz` and `www` → `54.66.155.56` (Caddy gets the certificate by itself).
2. `.env.production.local` has a fresh `SESSION_SECRET`; set the admin password: `ENV_FILE=.env.production.local npm run admin-password`.
3. First time: `deploy/deploy.sh --setup` (env file, user `smark`, both services, Caddy block, after `caddy validate`).
4. Later: `deploy/deploy.sh`. Password change only: `deploy/deploy.sh --env`.

`HOST` defaults to `signet-deploy@54.66.155.56` (needs passwordless sudo); `SSH_KEY=~/.ssh/<file>` picks the key.
Live data stays on the server: `/opt/smark/web-data` (DB) and `/opt/smark/api/data/pq` (receipts, seals, signing key). Back them up.
