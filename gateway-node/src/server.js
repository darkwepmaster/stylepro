'use strict';
const config = require('./config');
const logger = require('./logger');
const { getPool, initSchema, ping } = require('./db');
const { crearApp } = require('./app');
const java = require('./javaClient');
const whatsapp = require('./whatsapp');
const correo = require('./correo');
const recordatorios = require('./recordatorios');

(async () => {
  if (process.env.NODE_ENV === 'production' && (config.jwtSecret.startsWith('cambiar') || config.internalKey.startsWith('cambiar')))
    throw new Error('Defina JWT_SECRET e INTERNAL_KEY reales en producción.');
  await initSchema();
  const app = crearApp({ pool: getPool(), java, correo, whatsapp, ping });
  const servidor = app.listen(config.port, () => logger.info({ puerto: config.port, culqi: config.culqi.mode, whatsapp: config.whatsapp.mode }, 'Gateway iniciado'));
  const tarea = config.worker.habilitado ? recordatorios.iniciar({ java, whatsapp, correo }, config.worker.cron) : null;
  const cerrar = (senal) => { logger.info({ senal }, 'Cerrando'); tarea?.stop(); servidor.close(() => getPool().end().finally(() => process.exit(0))); setTimeout(() => process.exit(1), 10000).unref(); };
  process.on('SIGTERM', () => cerrar('SIGTERM')); process.on('SIGINT', () => cerrar('SIGINT'));
})().catch((e) => { logger.fatal({ err: e.message }, 'No se pudo iniciar el gateway'); process.exit(1); });
