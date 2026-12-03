'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');
const config = require('../src/config');
const { crearApp } = require('../src/app');

const token = (id, rol) => jwt.sign({ id, rol }, config.jwtSecret, { subject: 'x@y.pe', algorithm: 'HS256', expiresIn: '1h' });
const falso = (nombre, vistas) => new Promise((r) => { const s = http.createServer((req, res) => { vistas.push({ nombre, url: req.url, auth: req.headers.authorization, clave: req.headers['x-internal-key'] }); res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ desde: nombre })); }).listen(0, () => r(s)); });
const url = (s) => `http://127.0.0.1:${s.address().port}`;

test('el gateway reenvía cada ruta al servicio correcto, reescribe rutas y no deja pasar la clave interna', async () => {
  const vistas = [];
  const [j, p, c] = await Promise.all([falso('java', vistas), falso('python', vistas), falso('csharp', vistas)]);
  const app = crearApp({ pool: {}, java: {}, ping: async () => {}, upstream: { java: url(j), python: url(p), csharp: url(c) } });
  const srv = await new Promise((r) => { const s = app.listen(0, () => r(s)); }); const base = url(srv);
  const admin = { Authorization: 'Bearer ' + token(1, 'ADMINISTRADOR'), 'X-Internal-Key': 'intento-de-suplantacion' };

  assert.equal((await (await fetch(`${base}/api/servicios`)).json()).desde, 'java');
  assert.equal((await (await fetch(`${base}/api/admin/panel`, { headers: admin })).json()).desde, 'csharp');
  assert.equal((await (await fetch(`${base}/api/reportes/citas?desde=2026-06-01&hasta=2026-06-14`, { headers: admin })).json()).desde, 'python');
  assert.equal((await (await fetch(`${base}/api/admin/citas/5/confirmar`, { method: 'POST', headers: admin })).json()).desde, 'java');
  assert.equal((await fetch(`${base}/api/reportes/citas?desde=a&hasta=b`, { headers: { Authorization: 'Bearer ' + token(2, 'CLIENTE') } })).status, 403);

  const por = (n) => vistas.find((v) => v.nombre === n && v.url.includes(n === 'python' ? 'reportes' : n === 'csharp' ? 'admin' : 'servicios'));
  assert.equal(vistas.find((v) => v.nombre === 'csharp').url, '/admin/panel');                                  // /api/admin/panel -> /admin/panel
  assert.equal(vistas.find((v) => v.nombre === 'python').url, '/reportes/citas?desde=2026-06-01&hasta=2026-06-14'); // /api/reportes -> /reportes
  assert.equal(vistas.find((v) => v.nombre === 'java' && v.url.startsWith('/api/servicios')).url, '/api/servicios');
  assert.match(vistas.find((v) => v.nombre === 'csharp').auth, /^Bearer /);                                      // el JWT viaja al servicio
  assert.ok(vistas.every((v) => v.clave === undefined), 'la clave interna del cliente no debe llegar a los servicios');
  [srv, j, p, c].forEach((s) => s.close());
});

test('si un servicio interno está caído el cliente recibe 502 sin detalles internos', async () => {
  const app = crearApp({ pool: {}, java: {}, ping: async () => {}, upstream: { java: 'http://127.0.0.1:1', python: 'http://127.0.0.1:1', csharp: 'http://127.0.0.1:1' } });
  const srv = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const r = await fetch(`http://127.0.0.1:${srv.address().port}/api/servicios`); const t = await r.text(); srv.close();
  assert.equal(r.status, 502); assert.ok(!t.includes('ECONNREFUSED'));
});

test('/health informa DEGRADED cuando un servicio no responde', async () => {
  const app = crearApp({ pool: {}, java: {}, ping: async () => {}, upstream: { java: 'http://127.0.0.1:1', python: 'http://127.0.0.1:1', csharp: 'http://127.0.0.1:1' }, fetchFn: async () => { throw new Error('caído'); } });
  const srv = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const j = await (await fetch(`http://127.0.0.1:${srv.address().port}/health`)).json(); srv.close();
  assert.equal(j.status, 'DEGRADED'); assert.equal(j.servicios.java, 'DOWN'); assert.equal(j.servicios.mysql, 'UP');
});
