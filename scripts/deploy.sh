#!/usr/bin/env bash
# Despliegue/actualización: trae el código, reconstruye imágenes, reinicia y espera a que el sistema esté saludable.
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
docker compose --profile mysql build
docker compose --profile mysql up -d
for i in $(seq 1 40); do
  if curl -fsS "http://localhost:3000/health" >/dev/null 2>&1 || docker exec stylepro-gateway node -e "fetch('http://localhost:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then echo "Sistema saludable"; docker compose ps; exit 0; fi
  sleep 5
done
echo "El sistema no respondió a tiempo. Revise: docker compose logs --tail=100"; exit 1
