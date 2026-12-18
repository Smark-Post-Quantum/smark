#!/usr/bin/env bash
# Deploy SMARK to smarkprotocol.xyz. Builds here, ships to the VPS, restarts. The server never builds.
#   platform/deploy/deploy.sh            # deploy web (Next standalone) + API engine (src/)
#   platform/deploy/deploy.sh --setup    # first time: env file, smark user, services, Caddy block
#   platform/deploy/deploy.sh --env      # only send platform/.env.production.local and restart web (new admin password, NVIDIA_API_KEY)
# HOST defaults to ubuntu@54.66.155.56 with ~/.ssh/smark_signet; the login user needs passwordless sudo. Set SSH_KEY to pick a key file.
# The VPS also runs other sites: this script only touches /opt/smark, smark-web, smark-api and the smarkprotocol.xyz Caddy block.
set -euo pipefail
cd "$(dirname "$0")/.."                 # platform/
REPO=..                                  # SMARK repo root (src/, data/, package.json)
HOST="${HOST:-ubuntu@54.66.155.56}"
[ -z "${SSH_KEY:-}" ] && [ -f "$HOME/.ssh/smark_signet" ] && SSH_KEY="$HOME/.ssh/smark_signet"
ENV_FILE="${ENV_FILE:-.env.production.local}"
SSH_OPTS=(-o BatchMode=yes); [ -n "${SSH_KEY:-}" ] && SSH_OPTS+=(-i "$SSH_KEY" -o IdentitiesOnly=yes)
ssh_() { ssh "${SSH_OPTS[@]}" "$HOST" "$@"; }


[ -f "$ENV_FILE" ] || { echo "$ENV_FILE is missing: copy .env.example, set SESSION_SECRET, then npm run admin-password with ENV_FILE=$ENV_FILE" >&2; exit 1; }
grep -q '^ADMIN_PASSWORD_HASH=scrypt:' "$ENV_FILE" || { echo "$ENV_FILE has no ADMIN_PASSWORD_HASH" >&2; exit 1; }
grep -q '^SESSION_SECRET=.\{32,\}' "$ENV_FILE" || { echo "$ENV_FILE needs a SESSION_SECRET of 32+ characters" >&2; exit 1; }
grep -q '^NVIDIA_BASE_URL=' "$ENV_FILE" && { echo "$ENV_FILE sets NVIDIA_BASE_URL (local tests only): remove it" >&2; exit 1; }
grep -q '^NVIDIA_API_KEY=.\+' "$ENV_FILE" || echo "note: NVIDIA_API_KEY is empty in $ENV_FILE, so /chat will say it is not switched on yet" >&2

send_env() {
  ssh_ 'rm -rf /tmp/smark-deploy && mkdir -p /tmp/smark-deploy && chmod 700 /tmp/smark-deploy'
  scp "${SSH_OPTS[@]}" -q "$ENV_FILE" "$HOST:/tmp/smark-deploy/env"
  ssh_ 'sudo mkdir -p /opt/smark && sudo install -m 600 /tmp/smark-deploy/env /opt/smark/web.env && rm /tmp/smark-deploy/env && (id smark >/dev/null 2>&1 && sudo chown smark:smark /opt/smark/web.env || true)'
}

if [ "${1:-}" = "--env" ]; then
  send_env
  ssh_ 'sudo systemctl restart smark-web && sleep 3 && systemctl is-active smark-web'
  exit 0
fi

# build: the env file's values that are read at build time (SMARK_API_URL, NEXT_PUBLIC_*) are baked in
set -a; . "./$ENV_FILE"; set +a
npm run build
S=.next/standalone
rm -rf "$S/.next/static" "$S/public" "$S/data"
cp -R .next/static "$S/.next/static"
cp -R public "$S/public"

if [ "${1:-}" = "--setup" ]; then
  send_env
  scp "${SSH_OPTS[@]}" -q deploy/Caddyfile deploy/smark-web.service deploy/smark-api.service deploy/setup.sh "$HOST:/tmp/smark-deploy/"
  ssh_ 'sudo bash /tmp/smark-deploy/setup.sh'
fi

# Files go over ssh as tar streams (works from Windows Git Bash, which has no rsync).
# web: unpacked into web.new, linked to the data dir that deploys never touch, then swapped in (the previous build stays as web.old)
tar -C "$S" --exclude=./data --exclude='./.env*' -czf - . | ssh_ 'set -e; sudo rm -rf /opt/smark/web.new; sudo mkdir -p /opt/smark/web.new; sudo tar -xzf - -C /opt/smark/web.new
  sudo ln -sfn /opt/smark/web-data /opt/smark/web.new/data
  sudo rm -rf /opt/smark/web.old; [ -d /opt/smark/web ] && sudo mv /opt/smark/web /opt/smark/web.old; sudo mv /opt/smark/web.new /opt/smark/web'
# API engine: code + public data files; data/pq (receipts, seals, signing key) stays on the server
API_DATA=(); for f in backtest.json sessions.json deploy-mainnet.json; do [ -f "$REPO/data/$f" ] && API_DATA+=("data/$f"); done
tar -C "$REPO" -czf - src package.json package-lock.json "${API_DATA[@]}" | ssh_ 'set -e; sudo mkdir -p /opt/smark/api/data; sudo rm -rf /opt/smark/api/src; sudo tar -xzf - -C /opt/smark/api'
ssh_ 'cd /opt/smark/api && sudo npm ci --omit=dev --silent --no-audit --no-fund \
  && sudo chown -R smark:smark /opt/smark/api /opt/smark/web \
  && sudo systemctl restart smark-api && sudo systemctl restart smark-web \
  && for i in $(seq 1 30); do curl -fsS -o /dev/null http://127.0.0.1:3830/api/health && break; sleep 1; done; \
  systemctl is-active smark-api smark-web; curl -sS -o /dev/null -w "web %{http_code}\n" http://127.0.0.1:3830/; curl -sS -o /dev/null -w "api via web %{http_code}\n" http://127.0.0.1:3830/api/live; curl -sS -w "\n" http://127.0.0.1:3830/api/chat/models | head -c 60; echo'
echo "Deployed. https://smarkprotocol.xyz"
