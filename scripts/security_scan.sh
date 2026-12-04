#!/usr/bin/env bash
# Pruebas de seguridad automatizadas (SAST + dependencias + DAST). Guarda evidencias en docs/evidencias/.
# Requisitos: node/npm, python3 con bandit y pip-audit, dotnet SDK, maven y docker (para OWASP ZAP). Los que falten se omiten.
cd "$(dirname "$0")/.."; OUT=docs/evidencias; mkdir -p "$OUT"; TS=$(date +%Y%m%d_%H%M)
run() { local n="$1"; shift; echo "== $n"; if command -v "$1" >/dev/null 2>&1; then "$@" > "$OUT/${n}_$TS.txt" 2>&1; echo "   exit=$? -> $OUT/${n}_$TS.txt"; else echo "   (omitido: falta $1)"; fi; }
(cd gateway-node && npm audit --omit=dev > "../$OUT/npm_audit_$TS.txt" 2>&1; echo "== npm audit exit=$?")
run bandit bandit -r python-reportes/app -ll
run pip_audit pip-audit -r python-reportes/requirements.txt
run dotnet_vulnerable dotnet list csharp-admin/src/StyleProAdmin.csproj package --vulnerable --include-transitive
run maven_dependency_check mvn -q -f java-reservas/pom.xml org.owasp:dependency-check-maven:check -DfailBuildOnCVSS=9
if [[ -n "${TARGET:-}" ]] && command -v docker >/dev/null; then   # DAST contra la API desplegada o local (TARGET=http://localhost:3000)
  mkdir -p "$OUT/zap" && chmod 777 "$OUT/zap"
  docker run --rm -v "$PWD/$OUT/zap:/zap/wrk:rw" ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t "$TARGET/health" -r "zap_$TS.html" -I
fi
echo "Evidencias en $OUT"
