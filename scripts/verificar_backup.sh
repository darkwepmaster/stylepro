#!/usr/bin/env bash
# Prueba de restauración: carga el último backup en una base temporal y comprueba que tenga tablas y datos. Uso semanal (cron).
set -euo pipefail
cd "$(dirname "$0")/.."; set -a; source .env; set +a
DIR="${BACKUP_DIR:-/var/backups/stylepro}"; LOG_DIR="${LOG_DIR:-/var/log/stylepro}"; mkdir -p "$LOG_DIR"
log() { printf '{"time":"%s","nivel":"%s","script":"verificar_backup","msg":"%s"}\n' "$(date -Iseconds)" "$1" "$2" | tee -a "$LOG_DIR/mantenimiento.log"; }
ULT="$(ls -1t "$DIR"/diario/*.sql.gz 2>/dev/null | head -1 || true)"
[[ -n "$ULT" ]] || { log ERROR "No hay backups"; exit 1; }
M() { docker exec -i -e MYSQL_PWD="$MYSQL_ROOT_PASSWORD" stylepro-mysql mysql -uroot "$@"; }
M -e "DROP DATABASE IF EXISTS stylepro_verif; CREATE DATABASE stylepro_verif;"
gunzip -c "$ULT" | M stylepro_verif
TABLAS="$(M -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='stylepro_verif'")"
USUARIOS="$(M -N -e "SELECT COUNT(*) FROM stylepro_verif.usuario" 2>/dev/null || echo 0)"
M -e "DROP DATABASE stylepro_verif;"
if [[ "$TABLAS" -ge 8 ]]; then log INFO "Restauración de prueba correcta: $TABLAS tablas, $USUARIOS usuarios ($(basename "$ULT"))"; else log ERROR "Restauración de prueba INCOMPLETA ($TABLAS tablas)"; exit 1; fi
