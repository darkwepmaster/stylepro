#!/usr/bin/env bash
# Mantenimiento mensual: limpia logs antiguos, imágenes Docker sin uso y paquetes. Uso: cron (ver crontab.txt)
set -euo pipefail
cd "$(dirname "$0")/.."; LOG_DIR="${LOG_DIR:-/var/log/stylepro}"; mkdir -p "$LOG_DIR"
find ./logs -type f -name '*.log' -mtime +30 -delete 2>/dev/null || true
find "$LOG_DIR" -type f -name '*.log' -size +50M -exec truncate -s 0 {} \; 
docker image prune -af --filter "until=720h" >/dev/null
printf '{"time":"%s","nivel":"INFO","script":"limpiar_logs","msg":"Limpieza mensual completada"}\n' "$(date -Iseconds)" >> "$LOG_DIR/mantenimiento.log"
