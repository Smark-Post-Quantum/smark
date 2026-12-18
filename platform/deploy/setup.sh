#!/usr/bin/env bash
# One-time server setup for smarkprotocol.xyz. Runs on the VPS under sudo (deploy/deploy.sh --setup does it over ssh).
# Needs Node >= 24 (node:sqlite) and Caddy already installed on the server. Idempotent.
# It only ADDS: a smark user, /opt/smark, two services and one Caddy site block. Other sites and services are not touched.
set -euo pipefail
T=/tmp/smark-deploy

node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' || { echo "Node 24+ is required on the server" >&2; exit 1; }
command -v caddy >/dev/null || { echo "Caddy is required on the server" >&2; exit 1; }
for p in 3830 5951; do
  if ss -ltn "sport = :$p" | grep -q LISTEN && ! systemctl is-active --quiet smark-web smark-api; then echo "port $p is already in use on this server" >&2; exit 1; fi
done

id smark >/dev/null 2>&1 || useradd --system --home /opt/smark --shell /usr/sbin/nologin smark
mkdir -p /opt/smark/web /opt/smark/web-data /opt/smark/api/data
# the web app writes ./data; point it at the data dir that survives deploys
[ -L /opt/smark/web/data ] || { rm -rf /opt/smark/web/data; ln -s /opt/smark/web-data /opt/smark/web/data; }
[ -f /opt/smark/web.env ] || { echo "Missing /opt/smark/web.env (deploy.sh --setup installs it)" >&2; exit 1; }
[ -f /opt/smark/api.env ] || : > /opt/smark/api.env
chown -R smark:smark /opt/smark
chmod 600 /opt/smark/web.env /opt/smark/api.env

install -m 644 $T/smark-web.service /etc/systemd/system/smark-web.service
install -m 644 $T/smark-api.service /etc/systemd/system/smark-api.service
systemctl daemon-reload
systemctl enable smark-api smark-web

# add the site block to Caddy once, check the whole file, then reload (a failed check leaves Caddy as it was)
CF=/etc/caddy/Caddyfile
if ! grep -q "smarkprotocol.xyz" "$CF"; then
  cp "$CF" "$CF.bak-smark-$(date +%s)"
  printf '\n' >> "$CF"; cat $T/Caddyfile >> "$CF"
fi
caddy validate --config "$CF" --adapter caddyfile
systemctl reload caddy
echo "setup done"
