# StylePro — Plataforma de reservas, pagos y boletas para peluquerías

Proyecto Final · Curso Integrador I: Sistemas – Software (UTP). Plataforma completa con **4 lenguajes**:

| Servicio | Lenguaje / framework | Responsabilidad |
|---|---|---|
| `frontend/` | **JavaScript** + HTML5 + CSS3 + Bootstrap 5 | Interfaz web (Vercel): catálogo, reservas, pagos, boletas, agenda y administración |
| `gateway-node/` | **Node.js + Express** | API Gateway: autenticación/autorización por rol, coordinación, **pagos Culqi**, **boletas (PDF)**, **recordatorios por WhatsApp** y correo |
| `java-reservas/` | **Java 17 + Spring Boot 3** (MVC, DAO, SOLID, Guava, POI, Commons, Logback) | Reservas y citas, disponibilidad sin cruces, identidad (JWT), notificaciones |
| `python-reportes/` | **Python 3.12 + FastAPI** | Reportes, análisis e ingresos; exportación Excel/CSV |
| `csharp-admin/` | **C# · ASP.NET Core 8** | Administración y gestión de operaciones: servicios, estilistas/horarios, clientes, panel |
| MySQL 8 | — | Base de datos única (contenedor Docker en la VM) |

Hosting: **Vercel** (frontend) + **Oracle Cloud Infrastructure – Always Free** (VM Linux con Docker Compose: Nginx, Node, Java, Python, C#, MySQL, Uptime Kuma). Ver `docs/GUIA_DESPLIEGUE_PASO_A_PASO.md`.

## Ejecución local rápida (Docker)
```bash
cp .env.example .env            # completar contraseñas (openssl rand -hex 32)
docker compose --profile mysql up -d --build
# API (gateway): http://localhost:3000/health   ·   frontend: abrir frontend/index.html con un servidor estático
cd frontend && python3 -m http.server 5500      # http://localhost:5500  (config.js: API_BASE="http://localhost:3000")
```
Con `APP_SEED=true` se cargan datos de demostración: `admin@stylepro.pe / Admin123!`, `valeria@correo.com / Cliente123!`, `milagros@stylepro.pe / Estilista123!` (solo pruebas; cambiar en producción).
Pagos y WhatsApp arrancan en **modo simulado** (`CULQI_MODE=mock`, `WHATSAPP_MODE=mock`); para producción ver la guía.

## Pruebas
```bash
cd gateway-node && npm ci && npm test                # 18 pruebas (Node)
cd python-reportes && pip install -r requirements-dev.txt && pytest   # 9 pruebas
cd java-reservas && mvn test                          # 24 pruebas (JUnit 5 + Mockito)
dotnet test csharp-admin/tests                        # 7 pruebas (xUnit)
./scripts/security_scan.sh                            # npm audit, Bandit, pip-audit, dotnet vulnerable, dependency-check, ZAP
```

## Documentación
`docs/ARQUITECTURA.md` · `docs/INFORME_PRUEBAS.md` · `docs/PLAN_DESPLIEGUE.md` · `docs/PLAN_MONITOREO.md` · `docs/PLAN_MANTENIMIENTO.md` · `docs/GUIA_DESPLIEGUE_PASO_A_PASO.md`

## Estado de verificación (honesto)
- **Ejecutado y aprobado en el entorno de generación:** 18 pruebas de Node, 9 de Python, prueba de navegador del frontend (catálogo, XSS, login, pago simulado, boleta), `npm audit` (0), `pip-audit` (0), Bandit (0).
- **Escrito pero NO ejecutado aquí** (sin acceso a Maven Central, NuGet ni Docker): compilación y 31 pruebas de Java/C#, imágenes Docker, despliegue real, Culqi y WhatsApp reales, ZAP y OWASP Dependency-Check.
