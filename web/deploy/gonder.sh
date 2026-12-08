#!/bin/sh
# Bilgisayardan sunucuya gönder: gerekli dosyaları kopyalar, ilk seferde kur.sh'ı çalıştırır, servisi yeniden başlatır.
#   web/deploy/gonder.sh root@193.164.6.174 193-164-6-174.sslip.io
#   web/deploy/gonder.sh root@193.164.6.174 allwrap.duckdns.org,193-164-6-174.sslip.io   (birden çok adres)
# SSH anahtarı: ~/.ssh/allwrap_vds (yoksa varsayılan anahtarın kullanılır)
set -eu
HOST="${1:?ör. root@193.164.6.174}"; ALAN="${2:?ör. 193-164-6-174.sslip.io}"
cd "$(dirname "$0")/../.."
KEY=""; [ -f "$HOME/.ssh/allwrap_vds" ] && KEY="-i $HOME/.ssh/allwrap_vds"
SSH="ssh $KEY -o StrictHostKeyChecking=accept-new"
# sadece sitenin ve servisin ihtiyacı olanlar — kişisel veri (data/, cache/, .env, app/data.js) GİTMEZ
rsync -az -e "$SSH" --exclude data.js --exclude data-ver.json --exclude __pycache__ \
  app core web requirements.txt "$HOST:/opt/allwrap/" --rsync-path="mkdir -p /opt/allwrap && rsync"
$SSH "$HOST" "sh /opt/allwrap/web/deploy/kur.sh '$ALAN'"
