#!/usr/bin/env bash
# Cópia criptografada do banco. Roda todo dia às 22:30.
set -euo pipefail
PASTA=/var/backups/farmacia
ARQUIVO="$PASTA/farmacia-$(date +%F_%H%M).sql.gz.gpg"
umask 077

mariadb-dump --single-transaction farmacia_couto | gzip \
  | gpg --batch --yes --pinentry-mode loopback --passphrase-file /etc/farmacia/backup.senha \
        --symmetric -o "$ARQUIVO.parcial"
mv "$ARQUIVO.parcial" "$ARQUIVO"
find "$PASTA" -name 'farmacia-*.sql.gz.gpg' -mtime +30 -delete
echo "$(date '+%F %T') backup local: $ARQUIVO"

# Cópia para fora da máquina, depois de configurar o rclone com o nome "drive"
if command -v rclone >/dev/null && rclone listremotes | grep -qx 'drive:'; then
  rclone copy "$ARQUIVO" drive:backup-farmacia
  echo "$(date '+%F %T') copiado para o Google Drive"
else
  echo "$(date '+%F %T') AVISO: o backup ficou só nesta máquina (rclone não configurado)"
fi
