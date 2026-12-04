#!/usr/bin/env bash
# Obtiene el primer certificado HTTPS (Let's Encrypt). Ejecutar ANTES de levantar Nginx y con el puerto 80 abierto.
set -euo pipefail
cd "$(dirname "$0")/.."; set -a; source .env; set +a
sudo docker run --rm -p 80:80 -v /etc/letsencrypt:/etc/letsencrypt certbot/certbot certonly --standalone \
  -d "$DOMAIN" -m "$EMAIL_TLS" --agree-tos --no-eff-email -n
echo "Certificado emitido para $DOMAIN"
