#!/usr/bin/env bash
# Instala o sistema da Farmácia Couto em uma máquina Ubuntu 24.04.
# Uso: sudo bash deploy/instalar.sh   (pode rodar de novo; não apaga o banco)
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "Rode com sudo: sudo bash deploy/instalar.sh"; exit 1; }
APP="$(cd "$(dirname "$0")/.." && pwd)"
BANCO=farmacia_couto

echo "==> 1/6 Programas"
apt-get update -q
apt-get install -y -q mariadb-server nginx python3-venv nodejs npm gnupg openssl cron

echo "==> 2/6 Usuário do sistema"
id farmacia >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin farmacia

echo "==> 3/6 Banco de dados e configuração"
systemctl enable --now mariadb
if [ ! -f "$APP/backend/.env" ]; then
  SENHA_BANCO="$(openssl rand -hex 24)"
  mariadb <<SQL
CREATE DATABASE IF NOT EXISTS $BANCO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'farmacia'@'localhost' IDENTIFIED BY '$SENHA_BANCO';
ALTER USER 'farmacia'@'localhost' IDENTIFIED BY '$SENHA_BANCO';
GRANT ALL PRIVILEGES ON $BANCO.* TO 'farmacia'@'localhost';
SQL
  cat > "$APP/backend/.env" <<CONF
DB_TYPE=mysql
DB_HOST=localhost
DB_NAME=$BANCO
DB_USER=farmacia
DB_PASSWORD=$SENHA_BANCO
JWT_SECRET_KEY=$(openssl rand -hex 32)
FLASK_ENV=production
TRUST_PROXY=1
CONF
fi
chown root:farmacia "$APP/backend/.env"
chmod 640 "$APP/backend/.env"

echo "==> 4/6 Sistema (API)"
python3 -m venv "$APP/backend/.venv"
"$APP/backend/.venv/bin/pip" install -q -r "$APP/backend/requirements.txt" gunicorn

echo "==> 5/6 Site (telas)"
(cd "$APP/frontend" && npm ci --no-audit --no-fund && VITE_API_URL=/api npm run build)

echo "==> 6/6 Serviços e backup"
sed "s#__APP__#$APP#g" "$APP/deploy/farmacia.service" > /etc/systemd/system/farmacia.service
sed "s#__APP__#$APP#g" "$APP/deploy/nginx.conf" > /etc/nginx/sites-available/farmacia
ln -sf /etc/nginx/sites-available/farmacia /etc/nginx/sites-enabled/farmacia
rm -f /etc/nginx/sites-enabled/default

mkdir -p /etc/farmacia /var/backups/farmacia
chmod 700 /etc/farmacia /var/backups/farmacia
[ -f /etc/farmacia/backup.senha ] || (umask 077; openssl rand -hex 24 > /etc/farmacia/backup.senha)
echo "30 22 * * * root bash $APP/deploy/backup.sh >> /var/log/farmacia-backup.log 2>&1" > /etc/cron.d/farmacia-backup

nginx -t
systemctl daemon-reload
systemctl enable farmacia nginx cron
systemctl restart farmacia nginx cron

echo
echo "Pronto. Teste: curl -I http://127.0.0.1:8080/login.html"
echo "Guarde FORA desta máquina a senha do backup:  sudo cat /etc/farmacia/backup.senha"
