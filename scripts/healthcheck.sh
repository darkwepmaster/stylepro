#!/usr/bin/env bash
# Revisa la salud del sistema cada 5 minutos: consulta /health y reinicia contenedores en estado "unhealthy".
# Si ALERT_WEBHOOK está definido (p. ej. URL "push" de Uptime Kuma o un webhook de Slack/Discord) avisa de las fallas.
set -uo pipefail
cd "$(dirname "$0")/.."; set -a; source .env 2>/dev/null; set +a
LOG_DIR="${LOG_DIR:-/var/log/stylepro}"; mkdir -p "$LOG_DIR"
log() { printf '{"time":"%s","nivel":"%s","script":"healthcheck","msg":"%s"}\n' "$(date -Iseconds)" "$1" "$2" >> "$LOG_DIR/mantenimiento.log"; }
RESP="$(curl -fsS --max-time 10 "http://localhost:3000/health" 2>/dev/null || docker exec stylepro-gateway node -e "fetch('http://localhost:3000/health').then(r=>r.text()).then(console.log)" 2>/dev/null || echo '')"
if [[ "$RESP" != *'"status":"UP"'* ]]; then
  log WARN "Estado no saludable: ${RESP:-sin respuesta}"
  for c in stylepro-gateway stylepro-java stylepro-python stylepro-csharp stylepro-mysql; do
    est="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$c" 2>/dev/null || echo ausente)"
    if [[ "$est" != "healthy" && "$est" != "running" ]]; then docker restart "$c" >/dev/null 2>&1 && log WARN "Contenedor $c ($est) reiniciado"; fi
  done
  [[ -n "${ALERT_WEBHOOK:-}" ]] && curl -fsS --max-time 10 -X POST -H 'Content-Type: application/json' -d "{\"text\":\"StylePro: sistema degradado\"}" "$ALERT_WEBHOOK" >/dev/null 2>&1
  exit 1
fi
# Espacio en disco y memoria (umbrales del plan de monitoreo)
USO="$(df -P / | awk 'NR==2{gsub("%","",$5);print $5}')"
[[ "$USO" -ge 85 ]] && log WARN "Disco al ${USO}% (umbral 85%)"
log INFO "OK disco=${USO}%"
