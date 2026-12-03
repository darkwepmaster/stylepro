# Informe de pruebas de software y de seguridad

Alcance: gateway (Node.js), reservas (Java), reportes (Python), administración (C#) y frontend (JavaScript).

## 1. Estrategia de pruebas de software
| Nivel | Herramienta | Qué se prueba |
|---|---|---|
| Unitarias | JUnit 5 + Mockito (Java) · `node:test` (Node) · pytest (Python) · xUnit (C#) | Reglas de negocio: disponibilidad sin cruces, estados de cita, IGV, conversión a céntimos, validaciones |
| Integración | `node:test` con servidores falsos · pytest + SQLite en memoria · TestClient FastAPI | Enrutamiento del gateway por rol, flujo pago → boleta → confirmación, reportes con datos reales de ejemplo |
| Sistema / navegador | Playwright (Chromium) con API simulada | Catálogo, escape de XSS, inicio de sesión, pago simulado, listado de boletas, sin errores de JavaScript |
| Carga | k6 (`scripts/carga_k6.js`) | 20 usuarios, p95 < 800 ms, errores < 1 % |
| Seguridad | npm audit, pip-audit, Bandit, OWASP Dependency-Check, `dotnet list package --vulnerable`, OWASP ZAP | Ver sección 3 |

## 2. Resultados de las pruebas funcionales
| Servicio | Pruebas | Estado de ejecución | Resultado |
|---|---|---|---|
| Gateway Node.js | 18 | **Ejecutadas** | 18 aprobadas · 0 fallidas |
| Reportes Python | 9 | **Ejecutadas** | 9 aprobadas · 0 fallidas |
| Frontend (navegador) | 1 escenario con 6 verificaciones | **Ejecutado** | Aprobado · 0 errores de JavaScript |
| Reservas Java | 24 | Escritas, **no ejecutadas** (sin Maven en el entorno de generación) | Pendiente: `mvn test` |
| Administración C# | 7 | Escritas, **no ejecutadas** (sin NuGet) | Pendiente: `dotnet test` |
| Carga (k6) | 1 guion | **No ejecutada** (requiere el sistema desplegado) | Pendiente |

### Casos de prueba clave
| ID | Caso | Resultado esperado | Cubierto por |
|---|---|---|---|
| F-01 | Pago aprobado | 201, boleta `B001-00000005`, cita confirmada en Java | `api.test.js` |
| F-02 | Pago rechazado por la pasarela | 402 y la cita no se confirma | `api.test.js` |
| F-03 | Cita cancelada no admite pago | 409 | `api.test.js` |
| F-04 | IGV de la boleta | 118 → base 100 + IGV 18 | `unitarias.test.js` |
| F-05 | Culqi real: URL, Bearer, céntimos, PEN | `POST /charges` con `amount=3500` | `unitarias.test.js` |
| F-06 | WhatsApp: plantilla y teléfono peruano | `987654321` → `51987654321`, payload de plantilla | `unitarias.test.js` |
| F-07 | Recordatorios: éxito/fallo por canal | Se informa a Java el resultado de cada envío | `unitarias.test.js` |
| F-08 | Ruta → servicio correcto | Reescritura `/api/admin` → `/admin`, `/api/reportes` → `/reportes` | `proxy.test.js` |
| F-09 | Servicio caído | 502 sin detalles internos; `/health` = DEGRADED | `proxy.test.js` |
| F-10 | Reportes R1–R3, ingresos y análisis | Conteos, % de ocupación, tasas | `test_reportes.py` |
| F-11 | Horarios sin cruces / citas contiguas | Lista de horarios libres correcta | `DisponibilidadTest` (Java) |
| F-12 | Reserva en horario ocupado | 409 y no se guarda | `CitaServiceTest` (Java) |

## 3. Pruebas de seguridad
### 3.1 Casos de prueba
| ID | Prueba | Resultado esperado | Estado |
|---|---|---|---|
| SEG-01 | Ruta protegida sin sesión | 401 | **Ejecutada ✔** |
| SEG-02 | Cliente en ruta de administración | 403 | **Ejecutada ✔** |
| SEG-03 | `/api/internal/*` desde Internet | 404 (no se expone) | **Ejecutada ✔** |
| SEG-04 | Pagar la cita de otro cliente (IDOR) | 403 | **Ejecutada ✔** |
| SEG-05 | Webhook de Culqi sin secreto | 401 | **Ejecutada ✔** |
| SEG-06 | Suplantar `X-Internal-Key` desde el cliente | La cabecera no llega a los servicios | **Ejecutada ✔** |
| SEG-07 | `/metrics` tras el proxy | 404 | **Ejecutada ✔** |
| SEG-08 | XSS: servicio llamado `<script>…` | Se muestra como texto, no se ejecuta | **Ejecutada ✔** (navegador) |
| SEG-09 | Inyección de fórmulas en Excel/CSV | Celdas con `'=` | **Ejecutada ✔** (Python); Java escrita |
| SEG-10 | Reportes: rol y rango de fechas | 401/403/400 | **Ejecutada ✔** |
| SEG-11 | Bloqueo tras 5 intentos de login | 429 | Escrita (Java), no ejecutada |
| SEG-12 | Contraseñas con BCrypt | Hash ≠ texto, verifica | Escrita (Java), no ejecutada |
| SEG-13 | Inyección SQL | Consultas parametrizadas (JPQL, Dapper, SQLAlchemy `text()` con parámetros) | Revisión de código ✔ + Bandit 0 hallazgos; ZAP pendiente |
| SEG-14 | JWT alterado o expirado | 401 | Pendiente (manual: `curl` con token modificado) |
| SEG-15 | Límite de intentos en `/api/auth` (30 / 15 min) | 429 | Pendiente (manual: bucle de `curl`) |
| SEG-16 | Cabeceras (Helmet, HSTS de Nginx) | Presentes | Helmet **ejecutada ✔**; HSTS pendiente del despliegue |
| SEG-17 | Escaneo dinámico OWASP ZAP baseline | Sin alertas altas | Pendiente (`TARGET=… ./scripts/security_scan.sh`) |
| SEG-18 | Dependencias de Java y C# | Sin CVE altas | Pendiente (Dependency-Check, `dotnet list … --vulnerable`) |

### 3.2 Hallazgos y observaciones levantadas (con corrección y re-prueba)
| ID | Hallazgo | Riesgo | Origen | Acción | Estado |
|---|---|---|---|---|---|
| H-01 | `nodemailer` ≤ 10.1.3: 22 avisos (inyección SMTP/CRLF, evasión de dominio, DoS) | **Alto** | `npm audit` | Actualizado a 10.6.3 | **Corregido** — re-prueba: 0 vulnerabilidades; 18/18 pruebas |
| H-02 | `node-cron` 3.0.x depende de `uuid` < 11.1.1 (límites de buffer) | Medio | `npm audit` | Actualizado a node-cron 4.6.0 | **Corregido** — re-prueba: 0 vulnerabilidades |
| H-03 | `PyJWT` 2.9.0: 17 avisos | **Alto** | `pip-audit` | Actualizado a 2.15.1 | **Corregido** — re-prueba: sin vulnerabilidades |
| H-04 | `starlette` 0.38.6 (vía FastAPI 0.115): 7 avisos | Medio-Alto | `pip-audit` | FastAPI 0.165.0 (arrastra Starlette corregido) | **Corregido** — 9/9 pruebas |
| H-05 | El proxy enviaba a Java `/servicios` en vez de `/api/servicios` (Express quita el prefijo) | Funcional (la API no respondía) | Prueba de integración `proxy.test.js` | Reescritura basada en `req.originalUrl` | **Corregido** — 18/18 pruebas |
| H-06 | Bandit sobre el código Python | — | Bandit | Sin hallazgos (0 bajos, 0 medios, 0 altos) | Sin acción |

Evidencias: `docs/evidencias/` (`npm_audit_ANTES/DESPUES.txt`, `pip_audit_ANTES/DESPUES.txt`, `bandit.txt`).

### 3.3 Trazabilidad con OWASP Top 10 (2021)
A01 control de acceso → tabla de rutas por rol, SEG-01…04 · A02 criptografía → BCrypt, JWT HS256, HTTPS · A03 inyección → consultas parametrizadas, escape en el frontend, SEG-08/09/13 · A04 diseño inseguro → idempotencia de pagos, API interna aislada · A05 configuración → Helmet, claves por entorno, contenedores sin privilegios · A06 componentes vulnerables → H-01…H-04 · A07 autenticación → bloqueo por intentos, límite de tasa · A09 registro/monitoreo → logs JSON y auditoría.

## 4. Conclusión
Las pruebas ejecutadas pasan al 100 % y todas las observaciones críticas encontradas fueron corregidas y re-probadas. **Quedan pendientes** (por falta de Maven, NuGet y Docker en el entorno de generación): la ejecución de las pruebas de Java y C#, Dependency-Check, ZAP y la prueba de carga. Se deben ejecutar en la máquina del equipo o en el servidor, adjuntar la evidencia en `docs/evidencias/` y actualizar este informe.
