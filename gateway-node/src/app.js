'use strict';
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const pinoHttp = require('pino-http');
const { createProxyMiddleware } = require('http-proxy-middleware');
const config = require('./config');
const logger = require('./logger');
const metrics = require('./metrics');
const { usuarioDe } = require('./auth');
const { evaluarAcceso } = require('./rutas');
const { crearRouter } = require('./pagos');

const normalizarRuta = (p) => p.replace(/\/\d+/g, '/:id');

function crearProxy(target, reescribir = (u) => u) {
  return createProxyMiddleware({
    // Se parte de originalUrl porque Express quita el prefijo '/api' de req.url dentro de app.use('/api', ...)
    target, changeOrigin: true, pathRewrite: (path, req) => reescribir(req.originalUrl || path), proxyTimeout: 20000, timeout: 25000,
    on: {
      proxyReq: (proxyReq) => proxyReq.removeHeader('x-internal-key'), // el cliente nunca puede inyectar la clave interna
      error: (err, req, res) => { logger.error({ err: err.message, ruta: req.url }, 'Servicio interno no disponible'); if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Servicio temporalmente no disponible.' })); }
    }
  });
}

/** Crea la aplicación Express. Las dependencias se inyectan para facilitar las pruebas. */
function crearApp({ pool, java, correo, whatsapp, ping, upstream = config.upstream, fetchFn = fetch }) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/health' }, genReqId: (req) => req.headers['x-request-id'] || crypto.randomUUID() }));
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins, methods: ['GET', 'POST', 'PUT', 'DELETE'], allowedHeaders: ['Content-Type', 'Authorization'], maxAge: 600 }));
  app.use((req, res, next) => { // métricas de latencia
    const fin = metrics.duracion.startTimer();
    res.on('finish', () => fin({ method: req.method, route: normalizarRuta(req.path), status: res.statusCode }));
    next();
  });
  app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false, skip: (req) => req.path === '/health' }));
  const limiteAuth = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Demasiados intentos. Espere unos minutos.' } });

  // ---- Salud y métricas
  app.get('/health', async (req, res) => {
    const estado = { gateway: 'UP' };
    try { await ping(); estado.mysql = 'UP'; } catch { estado.mysql = 'DOWN'; }
    const sondear = async (nombre, url) => { try { const r = await fetchFn(url, { signal: AbortSignal.timeout(2500) }); estado[nombre] = r.ok ? 'UP' : 'DOWN'; } catch { estado[nombre] = 'DOWN'; } };
    await Promise.all([sondear('java', `${upstream.java}/actuator/health`), sondear('python', `${upstream.python}/health`), sondear('csharp', `${upstream.csharp}/health`)]);
    const caido = Object.values(estado).includes('DOWN');
    res.status(estado.mysql === 'DOWN' ? 503 : 200).json({ status: caido ? 'DEGRADED' : 'UP', servicios: estado, uptime: Math.round(process.uptime()) });
  });
  app.get('/metrics', async (req, res) => {
    if (req.headers['x-forwarded-for']) return res.status(404).end(); // solo desde la red interna (Nginx añade X-Forwarded-For)
    res.set('Content-Type', metrics.client.register.contentType).send(await metrics.client.register.metrics());
  });

  // ---- Pagos, boletas y configuración pública (lógica propia del gateway)
  app.use(crearRouter({ pool, java, correo, whatsapp }));

  // ---- Resto de /api: autenticación + autorización por rol y reenvío al servicio correspondiente
  const proxies = {
    java: crearProxy(upstream.java),
    python: crearProxy(upstream.python, (u) => u.replace(/^\/api\/reportes/, '/reportes')),
    csharp: crearProxy(upstream.csharp, (u) => u.replace(/^\/api\/admin/, '/admin'))
  };
  app.use('/api', (req, res, next) => {
    const d = evaluarAcceso(req.method, req.originalUrl.split('?')[0], usuarioDe(req));
    if (!d.permitir) return res.status(d.status).json({ error: d.error });
    const reenviar = () => proxies[d.target](req, res, next);
    return d.limite === 'auth' ? limiteAuth(req, res, reenviar) : reenviar();
  });
  app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));
  app.use((err, req, res, next) => { // errores no controlados: nunca se exponen detalles internos
    req.log?.error({ err: err.message }, 'Error no controlado');
    res.status(err.status && err.status < 500 ? err.status : 500).json({ error: err.status && err.status < 500 ? err.message : 'Error interno del servidor.' });
  });
  return app;
}
module.exports = { crearApp };
