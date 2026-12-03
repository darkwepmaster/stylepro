'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluarAcceso } = require('../src/rutas');
const { calcularIGV, numeroBoleta } = require('../src/boleta');
const { crearCargo, aCentimos, PagoError } = require('../src/culqi');
const { normalizarTelefono, armarPlantilla, limpiarParametro, enviarWhatsApp } = require('../src/whatsapp');
const { procesarPendientes } = require('../src/recordatorios');

const admin = { id: 1, rol: 'ADMINISTRADOR' }, cliente = { id: 2, rol: 'CLIENTE' }, estilista = { id: 3, rol: 'ESTILISTA' };

test('rutas: el catálogo es público y el panel solo del administrador', () => {
  assert.equal(evaluarAcceso('GET', '/api/servicios', null).permitir, true);
  assert.equal(evaluarAcceso('GET', '/api/admin/panel', null).status, 401);
  assert.equal(evaluarAcceso('GET', '/api/admin/panel', cliente).status, 403);
  assert.deepEqual(evaluarAcceso('GET', '/api/admin/panel', admin), { permitir: true, target: 'csharp' });
});
test('rutas: reportes van a Python, citas del administrador a Java y la agenda a estilista/admin', () => {
  assert.equal(evaluarAcceso('GET', '/api/reportes/citas', admin).target, 'python');
  assert.equal(evaluarAcceso('POST', '/api/admin/citas/5/confirmar', admin).target, 'java');
  assert.equal(evaluarAcceso('GET', '/api/agenda', cliente).status, 403);
  assert.equal(evaluarAcceso('GET', '/api/agenda', estilista).permitir, true);
});
test('rutas: lo desconocido y las rutas internas no se exponen', () => {
  assert.equal(evaluarAcceso('GET', '/api/internal/citas/1', admin).status, 404);
  assert.equal(evaluarAcceso('GET', '/api/admin/reportes/citas', admin).status, 404);
  assert.equal(evaluarAcceso('DELETE', '/api/servicios', admin).status, 404);
});
test('boleta: separa operación gravada e IGV (18 %) y formatea el número', () => {
  assert.deepEqual(calcularIGV(118), { opGravada: 100, igv: 18, total: 118 });
  const c = calcularIGV(35); assert.equal(Math.round((c.opGravada + c.igv) * 100) / 100, 35);
  assert.equal(numeroBoleta('B001', 5), 'B001-00000005');
});
test('culqi: convierte a céntimos y simula aprobación/rechazo en modo mock', async () => {
  assert.equal(aCentimos(35), 3500); assert.equal(aCentimos('120.5'), 12050);
  const ok = await crearCargo({ monto: 35, email: 'a@b.pe', tokenId: 'tkn_test_1' }, { mode: 'mock' });
  assert.equal(ok.estado, 'PAGADO');
  await assert.rejects(() => crearCargo({ monto: 35, email: 'a@b.pe', tokenId: 'tkn_test_fail' }, { mode: 'mock' }), (e) => e instanceof PagoError && e.status === 402);
});
test('culqi: en modo real llama a /charges con Bearer, céntimos y PEN', async () => {
  let llamada;
  const fakeFetch = async (url, init) => { llamada = { url, init }; return { status: 201, json: async () => ({ id: 'chr_live_1' }) }; };
  const r = await crearCargo({ monto: 35, email: 'a@b.pe', tokenId: 'tkn_1', descripcion: 'Corte' }, { mode: 'culqi', secretKey: 'sk_test_x', apiUrl: 'https://api.culqi.com/v2' }, fakeFetch);
  assert.equal(r.id, 'chr_live_1');
  assert.equal(llamada.url, 'https://api.culqi.com/v2/charges');
  assert.equal(llamada.init.headers.Authorization, 'Bearer sk_test_x');
  const cuerpo = JSON.parse(llamada.init.body); assert.equal(cuerpo.amount, 3500); assert.equal(cuerpo.currency_code, 'PEN'); assert.equal(cuerpo.source_id, 'tkn_1');
});
test('culqi: un rechazo del banco devuelve el mensaje al cliente', async () => {
  const fakeFetch = async () => ({ status: 402, json: async () => ({ user_message: 'Tarjeta sin fondos' }) });
  await assert.rejects(() => crearCargo({ monto: 35, email: 'a@b.pe', tokenId: 't' }, { mode: 'culqi', secretKey: 'k', apiUrl: 'u' }, fakeFetch), /sin fondos/);
});
test('whatsapp: normaliza teléfonos peruanos y arma la plantilla de Cloud API', () => {
  assert.equal(normalizarTelefono('987 654 321'), '51987654321');
  assert.equal(normalizarTelefono('+51 987654321'), '51987654321');
  assert.equal(normalizarTelefono('123'), null);
  assert.equal(limpiarParametro('Hola\n  tu   cita'), 'Hola tu cita');
  const p = armarPlantilla('51987654321', 'Hola\ncita', { template: 'stylepro_aviso', language: 'es' });
  assert.equal(p.type, 'template'); assert.equal(p.template.name, 'stylepro_aviso'); assert.equal(p.template.components[0].parameters[0].text, 'Hola cita');
});
test('whatsapp: envía con Bearer al endpoint de la Graph API', async () => {
  let llamada;
  const fakeFetch = async (url, init) => { llamada = { url, init }; return { ok: true, json: async () => ({ messages: [{ id: 'wamid.1' }] }) }; };
  const r = await enviarWhatsApp('987654321', 'Hola', { mode: 'cloud', token: 'T', phoneId: '123', apiVersion: 'v21.0', template: 'x', language: 'es' }, fakeFetch);
  assert.equal(r.id, 'wamid.1'); assert.match(llamada.url, /graph\.facebook\.com\/v21\.0\/123\/messages/); assert.equal(llamada.init.headers.Authorization, 'Bearer T');
});
test('recordatorios: despacha por canal y reporta éxito o fallo al servicio Java', async () => {
  const marcadas = [];
  const java = { pendientes: async () => [{ id: 1, canal: 'WHATSAPP', telefonoDestino: '987654321', mensaje: 'm' }, { id: 2, canal: 'CORREO', correoDestino: 'a@b.pe', mensaje: 'm' }, { id: 3, canal: 'SMS', mensaje: 'm' }], marcarNotificacion: async (id, ok) => marcadas.push([id, ok]) };
  const r = await procesarPendientes({ java, whatsapp: { enviarWhatsApp: async () => ({}) }, correo: { enviarCorreo: async () => { throw new Error('smtp caído'); } } });
  assert.deepEqual(r, { total: 3, enviadas: 1 });
  assert.deepEqual(marcadas, [[1, true], [2, false], [3, false]]);
});
