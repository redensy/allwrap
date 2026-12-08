#!/bin/sh
# Sunucu kurulumu (Ubuntu, root olarak; gonder.sh ilk seferde çalıştırır, tekrar çalıştırmak zararsız).
# allwrap kullanıcısı + /opt/allwrap + Python ortamı + systemd servisi + Caddy (otomatik HTTPS).
set -eu
ALAN="${1:?alan adı gerekli, ör. 193-164-6-174.sslip.io (virgülle birden çok: a.duckdns.org,b.sslip.io)}"
SITE=$(echo "$ALAN" | sed 's/,/, /g')
export DEBIAN_FRONTEND=noninteractive

# 80/443'ü başka bir şey kullanıyorsa dur: mevcut siteyi bozma
if ss -ltnp | grep -E ':(80|443) ' | grep -vq caddy; then
  echo "! 80/443 portunu başka bir program kullanıyor:"; ss -ltnp | grep -E ':(80|443) '
  echo "  Caddy kurulmadı. Ne yapılacağına birlikte karar verelim."; exit 1
fi

apt-get update -qq
apt-get install -y -qq python3 python3-venv curl debian-keyring debian-archive-keyring apt-transport-https gnupg >/dev/null
if ! command -v caddy >/dev/null; then
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -qq && apt-get install -y -qq caddy >/dev/null
fi

id allwrap >/dev/null 2>&1 || useradd --system --home /opt/allwrap --shell /usr/sbin/nologin allwrap
mkdir -p /opt/allwrap/data
[ -x /opt/allwrap/.venv/bin/python ] || python3 -m venv /opt/allwrap/.venv
/opt/allwrap/.venv/bin/pip install -q -r /opt/allwrap/requirements.txt
touch /opt/allwrap/servis.env && chmod 600 /opt/allwrap/servis.env
chown -R allwrap:allwrap /opt/allwrap
# geri bildirim takibi: allwrap-feedback (liste / goster N / cozuldu N / ac N / hepsi)
printf '#!/bin/sh\nexec /opt/allwrap/.venv/bin/python /opt/allwrap/web/feedback.py "$@"\n' > /usr/local/bin/allwrap-feedback
chmod 755 /usr/local/bin/allwrap-feedback

cat > /etc/systemd/system/allwrap.service <<UNIT
[Unit]
Description=allwrap bilgi servisi
After=network-online.target

[Service]
User=allwrap
WorkingDirectory=/opt/allwrap
EnvironmentFile=/opt/allwrap/servis.env
ExecStart=/opt/allwrap/.venv/bin/python web/server.py --host 127.0.0.1 --port 8800 --db /opt/allwrap/data/cache.sqlite3
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/opt/allwrap/data /opt/allwrap/web
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT

cat > /etc/caddy/Caddyfile <<CADDY
$SITE {
	encode zstd gzip
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options nosniff
		Referrer-Policy strict-origin-when-cross-origin
		-Server
	}
	reverse_proxy 127.0.0.1:8800
	log {
		output discard
	}
}
CADDY

if command -v ufw >/dev/null && ufw status | grep -q active; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; fi
systemctl daemon-reload
systemctl enable --now allwrap >/dev/null 2>&1; systemctl restart allwrap
systemctl enable caddy >/dev/null 2>&1; systemctl reload caddy 2>/dev/null || systemctl restart caddy
sleep 2
systemctl is-active allwrap caddy
echo "Hazır: https://$(echo "$ALAN" | sed 's|,| https://|g')"
