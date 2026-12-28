#!/usr/bin/env bash
# Restaura o backup mais recente em um banco temporário e mostra a contagem.
set -euo pipefail
ARQUIVO="$(ls -1t /var/backups/farmacia/farmacia-*.sql.gz.gpg | head -1)"
mariadb -e "DROP DATABASE IF EXISTS farmacia_teste; CREATE DATABASE farmacia_teste;"
gpg --batch --quiet --pinentry-mode loopback --passphrase-file /etc/farmacia/backup.senha -d "$ARQUIVO" \
  | gunzip | mariadb farmacia_teste
echo "Backup testado: $ARQUIVO"
mariadb farmacia_teste -e "SELECT COUNT(*) AS clientes FROM clientes;"
mariadb -e "DROP DATABASE farmacia_teste;"
