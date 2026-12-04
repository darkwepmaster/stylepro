#!/usr/bin/env bash
# Restaura un backup .sql.gz sobre la base de datos. Uso: ./scripts/restore.sh /ruta/backup.sql.gz
set -euo pipefail
cd "$(dirname "$0")/.."; set -a; source .env; set +a
ARCH="${1:?Indique el archivo de backup}"
[[ -f "$ARCH" ]] || { echo "No existe $ARCH"; exit 1; }
[[ -f "$ARCH.sha256" ]] && sha256sum -c "$ARCH.sha256"
read -r -p "Esto REEMPLAZA los datos actuales de '${DB_NAME:-stylepro}'. Escriba SI para continuar: " r
[[ "$r" == "SI" ]] || { echo "Cancelado"; exit 1; }
docker compose stop gateway java csharp python
gunzip -c "$ARCH" | docker exec -i -e MYSQL_PWD="$MYSQL_ROOT_PASSWORD" stylepro-mysql mysql -uroot "${DB_NAME:-stylepro}"
docker compose start java csharp python gateway
echo "Restauración completada. Verifique con: curl -s https://$DOMAIN/health"
