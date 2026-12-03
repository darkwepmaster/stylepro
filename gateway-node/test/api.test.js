'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const config = require('../src/config');
const { crearApp } = require('../src/app');

const token = (id, rol) => jwt.sign({ id, rol }, config.jwtSecret, { subject: `u${id}@correo.pe`, algorithm: 'HS256', expiresIn: '1h' });
const consultas = [];
const pool = {
  async query(sql, p) { consultas.push(sql);
    if (sql.includes("FROM pago WHERE id_cita")) return [[]];
    if (sql.startsWith('INSERT INTO pago')) return [{ insertId: 7 }];
    return [{}]; },
  async getConnection() { return { async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
    async query(sql) { if (sql.includes('LAST_INSERT_ID() AS n')) return [[{ n: 5 }]]; if (sql.startsWith('INSERT INTO boleta')) return [{ insertId: 9 }]; return [{}]; } }; }
};
const cita = (clienteId, estado = 'PENDIENTE') => ({ cita: { id: 10, clienteId, clienteNombre: 'Valeria Rojas', estado, total: 35, fecha: '2026-12-10', horaInicio: '15:00:00', servicios: ['Corte de cabello'] }, clienteCorreo: 'v@correo.pe', clienteTelefono: '987654321' });
const avisos = [];
function arrancar(java) {
  const app = crearApp({ pool, ping: async () => {}, correo: { enviarCorreo: async (x) => avisos.push(['correo', x.asunto]) }, whatsapp: { enviarWhatsApp: async (t, m) => avisos.push(['wa', t]) }, fetchFn: async () => ({ ok: true }),
    java: { citaInterna: async () => java.cita, marcarPagada: async (id) => java.pagadas.push(id) } });
  return new Promise((r) => { const s = app.listen(0, () => r({ s, url: `http://127.0.0.1:${s.address().port}` })); });
}
const post = (url, tk, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tk ? { Authorization: `Bearer ${tk}` } : {}) }, body: JSON.stringify(body) });

test('pago: aprueba, emite la boleta B001-00000005 y confirma la cita en Java', async () => {
  const java = { cita: cita(2), pagadas: [] }; const { s, url } = await arrancar(java);
  const r = await post(`${url}/api/pagos`, token(2, 'CLIENTE'), { citaId: 10, tokenId: 'tkn_test_ok' });
  const j = await r.json(); s.close();
  assert.equal(r.status, 201); assert.equal(j.estado, 'PAGADO'); assert.equal(j.boleta.numero, 'B001-00000005'); assert.deepEqual(java.pagadas, [10]);
});
test('pago: rechazado por la pasarela devuelve 402 y no confirma la cita', async () => {
  const java = { cita: cita(2), pagadas: [] }; const { s, url } = await arrancar(java);
  const r = await post(`${url}/api/pagos`, token(2, 'CLIENTE'), { citaId: 10, tokenId: 'tkn_test_fail' }); s.close();
  assert.equal(r.status, 402); assert.deepEqual(java.pagadas, []);
});
test('pago: un cliente no puede pagar la cita de otro y sin sesión se rechaza', async () => {
  const java = { cita: cita(99), pagadas: [] }; const { s, url } = await arrancar(java);
  assert.equal((await post(`${url}/api/pagos`, token(2, 'CLIENTE'), { citaId: 10, tokenId: 't' })).status, 403);
  assert.equal((await post(`${url}/api/pagos`, null, { citaId: 10, tokenId: 't' })).status, 401);
  assert.equal((await post(`${url}/api/pagos`, token(1, 'ADMINISTRADOR'), { citaId: 10, tokenId: 't' })).status, 403);
  assert.equal((await post(`${url}/api/pagos`, token(2, 'CLIENTE'), { citaId: 'x' })).status, 400); s.close();
});
test('pago: una cita cancelada no admite pago', async () => {
  const java = { cita: cita(2, 'CANCELADA'), pagadas: [] }; const { s, url } = await arrancar(java);
  const r = await post(`${url}/api/pagos`, token(2, 'CLIENTE'), { citaId: 10, tokenId: 't' }); s.close(); assert.equal(r.status, 409);
});
test('seguridad: cabeceras de helmet, rutas protegidas, webhook sin secreto y /metrics oculto tras el proxy', async () => {
  const { s, url } = await arrancar({ cita: cita(2), pagadas: [] });
  const h = await fetch(`${url}/health`); assert.equal(h.status, 200); assert.ok(h.headers.get('x-content-type-options'));
  assert.equal((await fetch(`${url}/api/admin/panel`)).status, 401);
  assert.equal((await fetch(`${url}/api/internal/citas/1`)).status, 404);
  assert.equal((await post(`${url}/api/pagos/webhook`, null, { type: 'x' })).status, 401);
  assert.equal((await fetch(`${url}/metrics`, { headers: { 'x-forwarded-for': '1.2.3.4' } })).status, 404);
  assert.equal((await fetch(`${url}/metrics`)).status, 200);
  s.close();
});
