# Plan de mantenimiento

## 1. Objetivo
Asegurar la continuidad operativa de StylePro y la recuperación ante fallas mediante tareas automatizadas (cron), copias de seguridad, scripts documentados y revisiones periódicas.

## 2. Tipos de mantenimiento
| Tipo | Actividades | Herramienta |
|---|---|---|
| Preventivo | Backups, pruebas de restauración, limpieza de logs, renovación de certificados, actualizaciones del sistema | cron + scripts |
| Correctivo | Reiniciar servicios caídos, restaurar datos, corregir errores | `healthcheck.sh`, `restore.sh` |
| Adaptativo | Cambios de tarifas/IGV, nueva serie de boleta, nuevos canales | variables de entorno (`.env`) + `deploy.sh` |
| Evolutivo | Nuevas funcionalidades (SUNAT/OSE, nuevas pasarelas, app móvil) | Git (ramas) + CI |

## 3. Tareas programadas (cron jobs)
Instalación: `crontab scripts/crontab.txt` (ajustar la ruta `APP`).
| Frecuencia | Tarea | Script | Resultado / evidencia |
|---|---|---|---|
| Diaria 02:00 | Backup completo de MySQL (`mysqldump --single-transaction`, comprimido, SHA-256) | `backup.sh` | `/var/backups/stylepro/diario/*.sql.gz` + línea en `mantenimiento.log` |
| Domingo 03:30 | Prueba de restauración en una base temporal | `verificar_backup.sh` | "Restauración de prueba correcta: N tablas" |
| Cada 5 min | Chequeo de salud y reinicio de contenedores `unhealthy` | `healthcheck.sh` | Líneas JSON en el log; alerta por webhook |
| Mensual (día 1, 04:00) | Renovación del certificado TLS | `renovar_tls.sh` | Nginx recargado |
| Mensual (día 1, 04:30) | Limpieza de logs > 30 días e imágenes Docker sin uso | `limpiar_logs.sh` | Espacio liberado |
| Domingo 05:00 | Actualizaciones de seguridad del sistema operativo | `apt-get upgrade` | `cron.log` |
| Cada minuto (dentro del gateway) | Envío de recordatorios y avisos pendientes | `node-cron` (`recordatorios.js`) | Métrica `stylepro_notificaciones_total` |
| Cada hora (dentro de Java) | Recordatorios faltantes de citas confirmadas | `@Scheduled` (`RecordatorioScheduler`) | Log INFO |

## 4. Política de backups
| Elemento | Definición |
|---|---|
| Qué se respalda | Base de datos completa (`stylepro`: usuarios, citas, pagos, boletas) |
| Frecuencia / retención | Diario (7 copias) + semanal los domingos (4 copias) |
| Verificación | `gzip -t`, suma SHA-256 y restauración semanal de prueba |
| Copia externa (opcional) | OCI Object Storage (`OCI_BUCKET`) con la CLI de Oracle |
| **RPO** (pérdida máxima de datos) | 24 horas (pasar a cada 6 h si el volumen de reservas crece) |
| **RTO** (tiempo de recuperación) | 60 minutos |
| Seguridad | Directorio con permisos 700; no se guardan claves en los backups; cifrar la copia externa |

### Procedimiento de restauración
1. `docker compose ps` y `tail /var/log/stylepro/mantenimiento.log` para confirmar la falla.
2. Elegir el backup: `ls -lt /var/backups/stylepro/diario | head`.
3. `./scripts/restore.sh /var/backups/stylepro/diario/ARCHIVO.sql.gz` (pide escribir `SI`; detiene y reinicia los servicios).
4. Verificar: `curl -s https://DOMINIO/health` → `"status":"UP"`; entrar al panel y revisar las citas de hoy.
5. Registrar el incidente y la hora de recuperación.

## 5. Scripts de mantenimiento
| Script | Función |
|---|---|
| `backup.sh` / `restore.sh` / `verificar_backup.sh` | Respaldo, restauración y prueba de recuperación |
| `healthcheck.sh` | Salud + autorreparación + alerta |
| `limpiar_logs.sh` | Limpieza mensual |
| `renovar_tls.sh` / `init_tls.sh` | Certificados HTTPS |
| `deploy.sh` | Actualización: `git pull`, `docker compose build/up`, espera a *healthy* |
| `instalar_vm.sh` | Preparación de la VM (Docker, firewall, carpetas) |
| `security_scan.sh` | Pruebas de seguridad periódicas |
| `carga_k6.js` | Prueba de carga |

## 6. Actualización de la aplicación (despliegue controlado)
1. Probar en una rama (`feature/*`) → *pull request* → CI en verde (pruebas + auditorías).
2. Fusionar a `main`; etiquetar versión (`git tag vX.Y.Z`).
3. En el servidor: `./scripts/backup.sh && ./scripts/deploy.sh`.
4. Si falla: `git checkout <etiqueta anterior> && ./scripts/deploy.sh`; si hubo cambios de datos, `restore.sh`.

## 7. Calendario de revisiones
| Frecuencia | Revisión | Responsable |
|---|---|---|
| Semanal | Logs de error, espacio en disco, resultado del backup y de la prueba de restauración | QA |
| Mensual | Certificados, `npm audit` / `pip-audit` / `dotnet list --vulnerable`, actualización de imágenes base | Desarrollo |
| Trimestral | Rotación de claves (`JWT_SECRET`, `INTERNAL_KEY`, claves Culqi/Meta), revisión de usuarios y permisos, prueba de carga | Líder |
| Anual | Revisión de la política de datos personales (Ley N.° 29733) y de contratos de proveedores | Líder |

## 8. Gestión de claves y datos personales
Las claves solo viven en `.env` (permisos 600, fuera de Git). Al rotar `JWT_SECRET` se cierran todas las sesiones. Los datos personales (nombre, correo, teléfono, DNI de boleta) se tratan con consentimiento y finalidad; los logs no los almacenan completos.
