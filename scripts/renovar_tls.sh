#!/usr/bin/env bash
# Renueva el certificado Let's Encrypt (pausa Nginx unos segundos para liberar el puerto 80).
set -euo pipefail
docker run --rm -p 80:80 -v /etc/letsencrypt:/etc/letsencrypt certbot/certbot renew --standalone \
  --pre-hook "true" --quiet || true
docker exec stylepro-nginx nginx -s reload
