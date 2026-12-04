#!/usr/bin/env bash
# Backup lógico de MySQL (mysqldump) comprimido, con suma de verificación y retención.
# Retención: 7 diarios + 4 semanales (domingos). Uso: ./scripts/backup.sh   (cron: ver crontab.txt)
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a
DIR="${BACKUP_DIR:-/var/backups/stylepro}"; LOG_DIR="${LOG_DIR:-/var/log/stylepro}"
mkdir -p "$DIR/diario" "$DIR/semanal" "$LOG_DIR"
TS="$(date +%Y%m%d_%H%M%S)"; ARCH="$DIR/diario/${DB_NAME:-stylepro}_${TS}.sql.gz"
log() { printf '{"time":"%s","nivel":"%s","script":"backup","msg":"%s"}\n' "$(date -Iseconds)" "$1" "$2" | tee -a "$LOG_DIR/mantenimiento.log"; }
trap 'log ERROR "Backup fallido (línea $LINENO)"; rm -f "$ARCH"; exit 1' ERR

if [[ -n "${DB_HOST:-}" && "${DB_HOST}" != "mysql" ]]; then   # base externa (p. ej. Aiven)
  docker run --rm -e MYSQL_PWD="$DB_PASSWORD" mysql:8.0 mysqldump -h "$DB_HOST" -P "${DB_PORT:-3306}" -u "$DB_USER" --ssl-mode=REQUIRED \
    --single-transaction --routines --triggers --no-tablespaces "$DB_NAME" | gzip -9 > "$ARCH"
else
  docker exec -e MYSQL_PWD="$MYSQL_ROOT_PASSWORD" stylepro-mysql mysqldump -uroot --single-transaction --routines --triggers --no-tablespaces "${DB_NAME:-stylepro}" | gzip -9 > "$ARCH"
fi
gzip -t "$ARCH"                                    # verifica que el .gz no esté corrupto
sha256sum "$ARCH" > "$ARCH.sha256"
[[ "$(date +%u)" -eq 7 ]] && cp "$ARCH" "$ARCH.sha256" "$DIR/semanal/"
find "$DIR/diario" -type f -mtime +7 -delete
find "$DIR/semanal" -type f -mtime +28 -delete
if [[ -n "${OCI_BUCKET:-}" ]] && command -v oci >/dev/null; then      # copia externa opcional (Object Storage)
  oci os object put --bucket-name "$OCI_BUCKET" --file "$ARCH" --force >/dev/null && log INFO "Copia externa subida a OCI Object Storage"
fi
log INFO "Backup correcto: $(basename "$ARCH") ($(du -h "$ARCH" | cut -f1))"
