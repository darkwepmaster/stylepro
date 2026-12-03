# Arquitectura de la solución (versión final)

## Vista general
```
Usuarios (cliente · estilista · administrador)
        │ HTTPS
        ▼
Frontend estático — JavaScript + HTML5 + CSS3 + Bootstrap 5        [Vercel]
        │ HTTPS · REST/JSON (Vercel reescribe /api/* hacia el backend)
        ▼
Nginx (proxy inverso, TLS Let's Encrypt, limit_req)                [VM Oracle Cloud · Docker Compose]
        ▼
API Gateway — Node.js + Express  (JWT, roles, rate limit, Helmet, CORS, pagos, boletas, WhatsApp)
   ├── Java · Spring Boot   → reservas y citas, disponibilidad, identidad, notificaciones
   ├── Python · FastAPI     → reportes, análisis e ingresos, exportación
   └── C# · ASP.NET Core    → administración de servicios, estilistas, clientes y panel
        ▼
MySQL 8 (volumen Docker; usuario de solo lectura para Python)
Servicios externos: Culqi (pagos y webhooks) · WhatsApp Business Cloud API (Meta) · SMTP
Monitoreo: Uptime Kuma + /health + métricas Prometheus · Logs JSON · Backups con cron
```

## Responsabilidades y datos
| Servicio | Puerto interno | Tablas que escribe | Tablas que lee |
|---|---|---|---|
| Gateway Node | 3000 | `pago`, `boleta`, `correlativo` | `pago`, `boleta` |
| Java reservas | 8080 | `usuario`, `cliente`, `cita`, `detalle_cita`, `notificacion`, … (JPA) | todas las suyas |
| C# admin | 5000 | `servicio`, `categoria_servicio`, `estilista`, `horario_estilista`, `usuario` (estilistas) | + `cita`, `pago` |
| Python reportes | 8000 | ninguna (usuario MySQL **solo lectura**) | `cita`, `detalle_cita`, `servicio`, `pago`, … |

## Autenticación y autorización
1. El cliente inicia sesión en `/api/auth/login` (Java emite un **JWT HS256** con `id`, `rol`, `sub`).
2. El gateway valida el JWT y aplica la **tabla de rutas por rol** (`gateway-node/src/rutas.js`); lo desconocido responde 404.
3. Cada servicio vuelve a validar el mismo JWT (defensa en profundidad). Las rutas `/api/internal/*` de Java solo aceptan la cabecera `X-Internal-Key` y no se publican.

## Flujo de pago y boleta
1. El cliente reserva (Java crea la cita **PENDIENTE**) y pulsa *Pagar*.
2. **Culqi Checkout** (navegador) convierte la tarjeta/Yape en un *token*; la tarjeta nunca toca nuestros servidores.
3. `POST /api/pagos` (gateway): valida que la cita sea del usuario y esté pendiente, crea el **cargo** en Culqi (`POST /v2/charges`, céntimos, PEN).
4. Si se aprueba: en una **transacción** se marca el pago `PAGADO`, se reserva el correlativo y se emite la **boleta** (serie `B001`, base + IGV 18 %).
5. El gateway pide a Java confirmar la cita (`/api/internal/citas/{id}/pagada`, idempotente) y envía la boleta (PDF) por correo y aviso por WhatsApp.
6. El webhook `/api/pagos/webhook` (secreto en la URL) registra reembolsos.

## Flujo de recordatorios
Java programa avisos (registro, confirmación, recordatorio 24 h y 2 h antes, cambios) → el *worker* del gateway (`node-cron`, cada minuto) consulta los vencidos → envía por **WhatsApp Cloud API** (plantilla aprobada) o correo → informa éxito/fallo; Java reintenta hasta 3 veces.

## Patrones y principios aplicados
MVC (vistas JS / controladores / modelo), **DAO** (`CitaDao`), **SOLID** (estrategias `Exportador`; servicios de responsabilidad única; inversión de dependencias), **API Gateway**, **Strategy** (canales de notificación), repositorio, DTO, *idempotencia* en pagos y confirmaciones.
