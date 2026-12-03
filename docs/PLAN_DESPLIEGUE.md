# Plan de despliegue

## 1. Alternativas evaluadas y decisión
| Opción | Frontend | Backend (Node, Java, Python, C#) | Base de datos | Costo aprox. | Decisión |
|---|---|---|---|---|---|
| **A (elegida)** | Vercel | **VM Oracle Cloud (Always Free) con Docker Compose + Nginx** | MySQL 8 en la misma VM (volumen Docker) | Gratis* | ✔ Soporta los 4 lenguajes en un solo servidor y red interna |
| B | Vercel | Servicios separados (Render/Railway) | Aiven MySQL | Pago por servicio | Más caro y 4 despliegues |
| C | VM única (frontend también) | Docker Compose | MySQL en VM | Gratis* | Válida; Vercel aporta CDN y HTTPS automático |
\*Oracle ofrece recursos *Always Free* (hasta 4 OCPU Ampere A1 y 24 GB de RAM) sujetos a cuotas y disponibilidad de la cuenta/región.

> **Importante sobre Aiven:** según el aviso de Aiven, el plan gratuito de MySQL fue retirado (no se pueden crear nuevos servicios gratuitos desde el 6/11/2026 y los existentes se apagan el 21/12/2026). Por eso MySQL se ejecuta en un contenedor dentro de la VM, con backups automáticos. Aiven sigue siendo posible en un plan de pago (variables `DB_HOST`, `DB_PORT`, `DB_SSL`).

## 2. Infraestructura y servidores
| Componente | Tecnología | Configuración |
|---|---|---|
| VM | Ubuntu 22.04/24.04 · `VM.Standard.A1.Flex` (4 OCPU, 24 GB) | IP pública reservada; SSH por llave; firewall `ufw` + Security List (22, 80, 443) |
| Contenedores | Docker + Compose v2 | `docker-compose.yml`, `restart: unless-stopped`, `HEALTHCHECK`, límites de memoria, logs rotados |
| Proxy inverso | Nginx 1.27 | HTTPS (Let's Encrypt), HSTS, `limit_req`, solo publica `/api/` y `/health` |
| Dominio | DuckDNS (gratis) o dominio propio | `A` → IP pública de la VM |
| Frontend | Vercel (plan Hobby) | Proyecto estático; `vercel.json` reescribe `/api/*` al backend |

## 3. Despliegue de la aplicación Java con Maven
El servicio de reservas se empaqueta con **Maven** como un `.jar` ejecutable de Spring Boot:
```bash
mvn -B clean package            # ejecuta las 24 pruebas y genera target/peluqueria-api-1.0.0.jar
java -jar target/peluqueria-api-1.0.0.jar --spring.profiles.active=mysql
```
En producción el `Dockerfile` de `java-reservas/` hace lo mismo en dos etapas (compilación con `maven:3.9-eclipse-temurin-17` y ejecución con `eclipse-temurin:17-jre`, usuario sin privilegios, `-Xmx512m`, `HEALTHCHECK` en `/actuator/health`). Configuración externa por variables: `DB_URL`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET`, `INTERNAL_KEY`, `SPRING_PROFILES_ACTIVE=mysql`. Otros servicios: Node (`npm ci`), Python (`pip install -r requirements.txt`, `uvicorn`), C# (`dotnet publish`).

## 4. Orden de arranque y dependencias
MySQL (healthy) → Java (crea/actualiza tablas con JPA) → Python y C# → Gateway (crea `pago`, `boleta`, `correlativo`) → Nginx. Compose lo controla con `depends_on: condition: service_healthy`.

## 5. Variables de entorno
Ver `.env.example`. Obligatorias: `DOMAIN`, `JWT_SECRET`, `INTERNAL_KEY`, `MYSQL_ROOT_PASSWORD`, `DB_PASSWORD`, `DB_RO_PASSWORD`, `CORS_ORIGINS`. Opcionales (con modo simulado por defecto): Culqi, WhatsApp, SMTP, datos de la empresa para la boleta.

## 6. Integraciones externas
| Integración | Uso | Configuración | Modo simulado |
|---|---|---|---|
| **Culqi** (pasarela de pagos) | Cargos con tarjeta/Yape; webhook de reembolsos | Llaves `pk_`/`sk_` del panel de Culqi, `CULQI_MODE=culqi` | `CULQI_MODE=mock` |
| **WhatsApp Business Cloud API** (Meta) | Recordatorios y aviso de boleta con **plantilla aprobada** | Token, *Phone Number ID*, plantilla `stylepro_aviso`, `WHATSAPP_MODE=cloud` | `WHATSAPP_MODE=mock` |
| SMTP | Boleta por correo y avisos | `SMTP_*` | solo registra |
| SUNAT (OSE/PSE) | Boleta **electrónica** con validez tributaria | No incluido: ver 7 | — |

## 7. Boleta y validez tributaria
El sistema emite una **boleta de venta (comprobante interno en PDF)** con serie `B001`, correlativo único, base imponible e IGV 18 %. Para tener **validez ante SUNAT** la boleta debe emitirse y enviarse mediante un **OSE o PSE autorizado** (por ejemplo, un proveedor de facturación electrónica con API). El módulo `boleta.js` está aislado para reemplazar `generarPdf/emitirBoleta` por la llamada al proveedor. Consulte con un contador antes de operar comercialmente.

## 8. Estrategia de despliegue y reversa
Despliegue por *build + restart* (`deploy.sh`) tras un backup. Verificación automática de salud (`/health`). Reversa: volver a la etiqueta Git anterior y repetir `deploy.sh`; datos: `restore.sh`.

## 9. Lista de verificación posterior al despliegue
- [ ] `https://DOMINIO/health` → `"status":"UP"` (mysql, java, python, csharp en `UP`)
- [ ] Registro, inicio de sesión y reserva desde el sitio de Vercel
- [ ] Pago de prueba (Culqi en modo prueba) → boleta PDF descargable
- [ ] Recordatorio de prueba por WhatsApp a un número autorizado
- [ ] Reportes y exportación a Excel
- [ ] `crontab -l` instalado; primer backup generado y restauración de prueba correcta
- [ ] Monitores creados en Uptime Kuma
- [ ] `APP_SEED=false` y contraseñas de demostración cambiadas
