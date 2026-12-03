# Guía de despliegue paso a paso — Vercel + Oracle Cloud + Culqi + WhatsApp

Tiempo estimado: 2 a 3 horas la primera vez. Necesitas: cuenta de GitHub, tarjeta (Oracle la pide para verificar identidad; Always Free no cobra), y un celular.

## PARTE 1 — Subir el código a GitHub
```bash
cd stylepro-final
git init -b main && git add . && git commit -m "feat: StylePro final"     # si ya trae .git, omita estas dos líneas
git remote add origin https://github.com/TU_USUARIO/stylepro-final.git
git push -u origin main
```
Comprueba que **no** se subió `.env` (está en `.gitignore`).

## PARTE 2 — Crear la VM en Oracle Cloud (Always Free)
1. Crea tu cuenta en https://www.oracle.com/cloud/free/ y elige la región de origen (por ejemplo *US East Ashburn* o *Brazil East – São Paulo*).
2. Menú ☰ → **Compute → Instances → Create instance**.
3. Nombre `stylepro`; **Image**: Canonical Ubuntu 22.04; **Shape**: *Ampere* → `VM.Standard.A1.Flex` con **4 OCPU y 24 GB** (límite gratuito).
   - Si aparece *"Out of host capacity"*: prueba otro *Availability Domain*, otra hora o reduce a 2 OCPU/12 GB (alcanza). Alternativa: `VM.Standard.E2.1.Micro` (1 GB) **no alcanza** para los 6 contenedores.
4. **Networking**: red por defecto con *subnet pública* y *Assign public IPv4 address*.
5. **Add SSH keys**: *Generate a key pair* y descarga la llave privada (`.key`). Guárdala.
6. Crea la instancia; copia la **IP pública**. En **Networking → Reserved public IPs** reserva una IP fija y asígnala (para que no cambie).
7. Abrir puertos en la nube: **Networking → Virtual Cloud Networks →** tu VCN → *Subnet* → **Security List** → *Add Ingress Rules*: origen `0.0.0.0/0`, TCP, puertos destino **80** y otra regla para **443** (el 22 ya existe).

## PARTE 3 — Dominio gratuito con DuckDNS
1. Entra a https://www.duckdns.org con tu cuenta de Google/GitHub.
2. Crea un subdominio, por ejemplo `stylepro-api` → `stylepro-api.duckdns.org`.
3. En *current ip* escribe la **IP pública** de la VM y pulsa *update ip*.
4. Verifica: `nslookup stylepro-api.duckdns.org` debe devolver tu IP.

## PARTE 4 — Preparar el servidor
```bash
chmod 400 ~/Descargas/ssh-key.key
ssh -i ~/Descargas/ssh-key.key ubuntu@IP_PUBLICA
git clone https://github.com/TU_USUARIO/stylepro-final.git && cd stylepro-final
./scripts/instalar_vm.sh          # instala Docker, firewall y carpetas
exit                               # cierra sesión y vuelve a entrar para usar docker sin sudo
```
(En Windows puedes usar PowerShell con `ssh` o PuTTY.)

## PARTE 5 — Configurar variables
```bash
cd stylepro-final && cp .env.example .env && nano .env
```
Completa: `DOMAIN=stylepro-api.duckdns.org`, `EMAIL_TLS=tu-correo`, `CORS_ORIGINS=https://TU-PROYECTO.vercel.app`. Genera secretos con `openssl rand -hex 32` para `JWT_SECRET`, `INTERNAL_KEY`, `MYSQL_ROOT_PASSWORD`, `DB_PASSWORD`, `DB_RO_PASSWORD`. Deja `CULQI_MODE=mock` y `WHATSAPP_MODE=mock` y `APP_SEED=true` por ahora. Protege el archivo: `chmod 600 .env`.

## PARTE 6 — HTTPS y arranque
```bash
./scripts/init_tls.sh                                   # certificado Let's Encrypt (puerto 80 libre)
docker compose --profile mysql up -d --build            # 1.ª vez: 10–20 min (compila Java, .NET, etc.)
docker compose ps                                       # todos "healthy"
curl https://stylepro-api.duckdns.org/health            # {"status":"UP",...}
```
Si algo falla: `docker compose logs --tail=100 java` (o el servicio que corresponda). El servicio Java tarda ~1–2 min en iniciar la primera vez.

## PARTE 7 — Publicar el frontend en Vercel
1. En https://vercel.com crea una cuenta con GitHub → **Add New → Project** → importa `stylepro-final`.
2. **Root Directory**: `frontend`. **Framework Preset**: *Other*. Sin comando de build ni *output directory*.
3. Antes de desplegar, edita `frontend/vercel.json` y reemplaza `REEMPLAZAR-api.duckdns.org` por `stylepro-api.duckdns.org`; haz `git commit` y `git push`.
4. **Deploy**. Obtendrás `https://stylepro-xxxx.vercel.app`. Actualiza `CORS_ORIGINS` en el `.env` del servidor y reinicia: `docker compose up -d gateway`.
5. Prueba: abre el sitio → deben aparecer los servicios. Inicia sesión con `valeria@correo.com / Cliente123!` y reserva.

## PARTE 8 — Pagos con Culqi
1. Crea tu cuenta en https://culqi.com y entra al panel (modo **Integración/Pruebas**).
2. **Desarrollo → API Keys**: copia la llave pública (`pk_test_…`) y la secreta (`sk_test_…`).
3. En el `.env` del servidor: `CULQI_MODE=culqi`, `CULQI_PUBLIC_KEY=pk_test_…`, `CULQI_SECRET_KEY=sk_test_…`, `CULQI_WEBHOOK_SECRET=` (un valor aleatorio largo).
4. Webhook (opcional, para reembolsos): panel Culqi → **Desarrollo → Eventos/Webhooks** → URL `https://stylepro-api.duckdns.org/api/pagos/webhook?secret=EL_MISMO_SECRETO`.
5. `docker compose up -d gateway`. Prueba un pago con las **tarjetas de prueba** que publica la documentación de Culqi (https://docs.culqi.com).
6. Producción: Culqi exige activar el comercio (validación de datos y documentos); luego cambia a llaves `pk_live_`/`sk_live_`.
> Nota técnica: la integración del Checkout (`frontend/js/app.js`, función `vPagar`) sigue la documentación de Culqi Checkout; si Culqi actualiza su versión del script, compare con https://docs.culqi.com. El cargo se crea en el servidor (`gateway-node/src/culqi.js`) y esa parte usa la API REST `POST /v2/charges`.

## PARTE 9 — Recordatorios por WhatsApp (Cloud API de Meta)
1. Entra a https://developers.facebook.com → **Crear app** → tipo *Business* → agrega el producto **WhatsApp**.
2. En *WhatsApp → API Setup* verás un **número de prueba**, el **Phone number ID** y un **token temporal** (24 h). Agrega tu celular como *destinatario autorizado* (llega un código).
3. **Plantilla**: *WhatsApp Manager → Plantillas de mensaje → Crear*: nombre `stylepro_aviso`, categoría **Utility**, idioma **Español**, cuerpo: `StylePro informa: {{1}}` con un ejemplo de texto. Espera la aprobación (minutos u horas).
4. Token permanente: *Configuración del negocio → Usuarios del sistema* → crea uno, asígnale la app y genera un token con permiso `whatsapp_business_messaging`.
5. `.env`: `WHATSAPP_MODE=cloud`, `WHATSAPP_TOKEN=…`, `WHATSAPP_PHONE_ID=…`. `docker compose up -d gateway`.
6. Prueba: reserva una cita con tu celular registrado → recibirás el aviso. Revisa `docker logs stylepro-gateway | grep notificacion`.
> Reglas de Meta: el cliente debe haber dado su consentimiento (el registro incluye la casilla), los mensajes iniciados por el negocio usan **plantillas aprobadas** y tienen costo por conversación según tu país. Para un número propio hay que verificar el negocio en Meta.

## PARTE 10 — Mantenimiento y monitoreo
```bash
crontab scripts/crontab.txt          # ajustar la ruta APP si es necesario (nano scripts/crontab.txt)
./scripts/backup.sh                  # primer backup manual
./scripts/verificar_backup.sh        # prueba de restauración
# Uptime Kuma (en tu PC):  ssh -i llave.key -L 3001:localhost:3001 ubuntu@IP   y abre http://localhost:3001
```
En Kuma crea monitores *HTTP(s) – keyword*: `https://stylepro-api.duckdns.org/health` con la palabra `"status":"UP"` cada 60 s; otro al sitio de Vercel y activa notificaciones (correo/Telegram).

## PARTE 11 — Pasar a producción
- [ ] `APP_SEED=false` y `docker compose up -d java` (después de crear tu propio administrador; ver abajo).
- [ ] Cambiar/eliminar los usuarios de demostración.
- [ ] Culqi y WhatsApp en modo real; datos reales de la empresa en `EMPRESA_*`.
- [ ] Revisar `docs/PLAN_MANTENIMIENTO.md` y `docs/PLAN_MONITOREO.md`.

**Crear tu administrador** (una vez): con `APP_SEED=true` entra como `admin@stylepro.pe / Admin123!`, ve a *Estilistas* para crear al personal y **cambia la contraseña del administrador** actualizando el hash en MySQL:
```bash
HASH=$(docker run --rm httpd:2.4 htpasswd -bnBC 10 "" 'TuNuevaClave123!' | tr -d ':\n' | sed 's/$2y/$2a/')
docker exec -it stylepro-mysql mysql -uroot -p stylepro -e "UPDATE usuario SET password_hash='$HASH' WHERE email='admin@stylepro.pe';"
```

## Solución de problemas
| Síntoma | Causa probable | Solución |
|---|---|---|
| `init_tls.sh` falla | Puerto 80 cerrado o DNS aún no propagado | Revisar Security List e iptables (`instalar_vm.sh`), `nslookup` |
| Nginx no inicia | Falta el certificado | Ejecutar `init_tls.sh` antes de `up` |
| `/health` = DEGRADED | Un servicio caído | `docker compose ps`; `docker compose logs --tail=80 <servicio>` |
| El sitio carga pero no hay servicios | `vercel.json` sin el dominio real | Corregir y volver a desplegar |
| Error CORS en el navegador | `CORS_ORIGINS` no coincide con la URL de Vercel | Corregir `.env`; `docker compose up -d gateway` |
| Pago falla con 401/402 | Llave incorrecta o tarjeta de prueba no válida | Revisar llaves `sk_test_` y la tarjeta de prueba |
| WhatsApp "template not found" | Plantilla no aprobada o nombre distinto | Revisar `WHATSAPP_TEMPLATE` y el estado en WhatsApp Manager |
| Java reinicia | Poca memoria | Subir `mem_limit` a 1g o liberar RAM (`docker stats`) |
