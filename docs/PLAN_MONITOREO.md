# Plan de monitoreo

## 1. Objetivo
Observar el comportamiento, el rendimiento y la salud de StylePro (gateway, Java, Python, C#, MySQL) para detectar fallas antes que los clientes y poder diagnosticarlas.

## 2. Logs estructurados (con niveles)
| Servicio | Formato | Niveles | Dónde |
|---|---|---|---|
| Gateway Node | JSON (pino): `time, level, servicio, req.id, msg`; se **ocultan** `Authorization`, cookies y claves | trace…fatal (`LOG_LEVEL`, por defecto `info`) | stdout → `docker logs` (rotación 10 MB × 5) |
| Java | JSON (Logback + Logstash encoder) + `auditoria.log` | INFO/WARN/ERROR | `logs/java/*.json.log` (30 días, tope 500 MB) |
| Python | JSON (módulo `logs.py`) | INFO/ERROR | stdout |
| C# | JSON (`AddJsonConsole`) | Information/Warning/Error | stdout |
| Scripts | JSON por línea | INFO/WARN/ERROR | `/var/log/stylepro/mantenimiento.log` |
Reglas: nunca registrar contraseñas, tokens ni tarjetas; los correos se enmascaran (`va***@correo.com`); cada petición del gateway tiene un identificador (`x-request-id`).
Consulta rápida: `docker logs stylepro-gateway --since 1h | grep '"level":50'` (errores).

## 3. Salud del sistema (health checks)
| Endpoint | Servicio | Qué verifica |
|---|---|---|
| `GET /health` (público) | Gateway | MySQL + Java + Python + C# → `UP` / `DEGRADED` / 503 si falla MySQL |
| `/actuator/health` | Java | Aplicación y conexión a la base de datos |
| `/health` | Python, C# | Conexión a MySQL |
Los contenedores definen `HEALTHCHECK` (Docker los marca *healthy/unhealthy*) y `scripts/healthcheck.sh` (cron, cada 5 min) reinicia los que fallan y avisa por webhook.

## 4. Herramientas de rendimiento y disponibilidad
- **Uptime Kuma** (contenedor `stylepro-kuma`): monitores HTTP a `https://DOMINIO/health` (cada 60 s, palabra clave `"status":"UP"`), al frontend en Vercel y comprobación del certificado TLS (alerta 14 días antes de vencer). Alertas por correo/Telegram/WhatsApp. Acceso por túnel: `ssh -L 3001:localhost:3001 ubuntu@IP`.
- **Métricas Prometheus**: gateway `/metrics` (latencia `http_request_duration_seconds`, `stylepro_pagos_total`, `stylepro_notificaciones_total`), Java `/actuator/prometheus` (JVM, HTTP, pool de conexiones), Python `/metrics`. Solo accesibles dentro de la red de Docker. Opcional: añadir Prometheus + Grafana con `monitoring/`.
- **Pruebas de carga** periódicas: `scripts/carga_k6.js`.
- **Recursos de la VM**: `docker stats --no-stream`, `df -h`, `free -m` (revisión semanal).

## 5. Métricas clave y umbrales
| Métrica | Fuente | Objetivo | Alerta |
|---|---|---|---|
| Disponibilidad de la API | Uptime Kuma | ≥ 99 % mensual | Caída > 2 min |
| Latencia p95 de `/api/*` | métricas del gateway | < 800 ms | > 1,5 s durante 5 min |
| Tasa de errores 5xx | métricas / logs | < 1 % | > 5 % en 5 min |
| Pagos rechazados o fallidos | `stylepro_pagos_total{estado}` | < 10 % | > 25 % en 1 h |
| Notificaciones fallidas | `stylepro_notificaciones_total{resultado="error"}` | < 5 % | > 20 % en 1 h |
| Citas pendientes sin confirmar > 24 h | reporte R1 | informativo | revisión diaria |
| Uso de disco | `healthcheck.sh` | < 70 % | ≥ 85 % |
| Memoria / CPU de contenedores | `docker stats` | < 80 % | > 90 % sostenido |
| Backup del día | `mantenimiento.log` | 1 por día | ausente > 26 h |
| Certificado TLS | Uptime Kuma | > 30 días | < 14 días |

## 6. Alertas y respuesta a incidentes
| Severidad | Ejemplo | Respuesta | Tiempo |
|---|---|---|---|
| Crítica | API caída, MySQL caído, no se pueden pagar citas | Revisar `docker compose ps`; `docker compose restart <servicio>`; si es datos: restaurar backup | < 30 min |
| Alta | Pagos o WhatsApp fallando | Revisar credenciales/cuotas Culqi y Meta; los envíos fallidos se reintentan 3 veces | < 4 h |
| Media | Latencia alta, disco 85 % | Revisar carga, limpiar logs/imágenes | < 1 día |
| Baja | Advertencias en logs | Revisión semanal | planificado |
Procedimiento: detectar → registrar (hora, síntoma) → mitigar → causa raíz → corregir → anotar en `docs/incidentes.md`.

## 7. Responsabilidades y frecuencia
| Tarea | Responsable | Frecuencia |
|---|---|---|
| Revisar alertas de Uptime Kuma | Líder de proyecto | Diaria |
| Revisar errores en logs | Desarrolladores (Java/Node/Python/C#) | Semanal |
| Revisar métricas y capacidad | Líder + QA | Semanal |
| Revisar certificados y claves vencidas | Líder | Mensual |
