'use strict';
const express = require('express');
const { exigir } = require('./auth');
const culqi = require('./culqi');
const boletaSvc = require('./boleta');
const metrics = require('./metrics');
const logger = require('./logger');
const config = require('./config');

/** Rutas de pagos y boletas. Las dependencias se inyectan para poder probarlas sin red ni base de datos reales. */
function crearRouter({ pool, java, cargos = culqi, correo, whatsapp }) {
  const r = express.Router();
  r.use(express.json({ limit: '50kb' }));

  r.get('/api/config/publico', (req, res) => res.json({ culqiPublicKey: config.culqi.publicKey, culqiMode: config.culqi.mode, empresa: config.empresa.nombre }));

  // ---- Pagar una cita: token de Culqi Checkout -> cargo -> confirmar cita -> boleta
  r.post('/api/pagos', exigir('CLIENTE'), async (req, res) => {
    const { citaId, tokenId, documento } = req.body || {};
    if (!Number.isInteger(citaId) || typeof tokenId !== 'string' || !tokenId) return res.status(400).json({ error: 'Datos de pago incompletos.' });
    if (documento && !/^\d{8,11}$/.test(String(documento))) return res.status(400).json({ error: 'El documento debe tener 8 a 11 dígitos.' });
    let datos;
    try { datos = await java.citaInterna(citaId); } catch (e) { return res.status(e.status === 404 ? 404 : 502).json({ error: e.message }); }
    const cita = datos.cita;
    if (cita.clienteId !== req.user.id) return res.status(403).json({ error: 'La cita no pertenece al usuario.' });
    if (!['PENDIENTE', 'CONFIRMADA'].includes(cita.estado)) return res.status(409).json({ error: 'La cita no admite pago en su estado actual.' });
    const [ya] = await pool.query("SELECT id FROM pago WHERE id_cita = ? AND estado = 'PAGADO' LIMIT 1", [citaId]);
    if (ya.length) return res.status(409).json({ error: 'La cita ya fue pagada.' });

    const descripcion = `Servicios: ${cita.servicios.join(', ')} · ${cita.fecha} ${String(cita.horaInicio).slice(0, 5)}`.slice(0, 300);
    const [ins] = await pool.query("INSERT INTO pago (id_cita, id_cliente, monto, estado) VALUES (?,?,?, 'PENDIENTE')", [citaId, req.user.id, cita.total]);
    let cargo;
    try {
      cargo = await cargos.crearCargo({ monto: cita.total, email: datos.clienteCorreo, tokenId, descripcion, metadata: { citaId: String(citaId) } });
    } catch (e) {
      await pool.query("UPDATE pago SET estado = 'FALLIDO', mensaje = ? WHERE id = ?", [String(e.message).slice(0, 250), ins.insertId]);
      metrics.pagos.inc({ estado: 'fallido' });
      logger.warn({ citaId, pagoId: ins.insertId, status: e.status }, 'Pago rechazado');
      return res.status(e.status === 402 ? 402 : 502).json({ error: e.message });
    }
    // Pago aprobado: registrar, emitir boleta (transacción) y confirmar la cita en el servicio Java
    const conn = await pool.getConnection();
    let boleta;
    try {
      await conn.beginTransaction();
      await conn.query("UPDATE pago SET estado = 'PAGADO', id_cargo_externo = ? WHERE id = ?", [cargo.id, ins.insertId]);
      boleta = await boletaSvc.emitirBoleta(conn, { idPago: ins.insertId, idCita: citaId, idCliente: req.user.id, nombre: cita.clienteNombre, documento, correo: datos.clienteCorreo, descripcion, total: cita.total });
      await conn.commit();
    } catch (e) { await conn.rollback(); logger.error({ err: e.message, citaId }, 'Error al registrar pago/boleta'); return res.status(500).json({ error: 'El pago fue aprobado pero no se pudo emitir la boleta. Contacte a la tienda.' }); } finally { conn.release(); }
    metrics.pagos.inc({ estado: 'pagado' });
    logger.info({ citaId, pagoId: ins.insertId, boleta: boleta.numero }, 'Pago aprobado y boleta emitida');
    try { await java.marcarPagada(citaId); } catch (e) { logger.error({ err: e.message, citaId }, 'No se pudo confirmar la cita tras el pago (revisar manualmente)'); }
    avisarPago({ datos, cita, boleta, correo, whatsapp, pool }).catch((e) => logger.warn({ err: e.message }, 'No se pudo notificar la boleta'));
    res.status(201).json({ pagoId: ins.insertId, estado: 'PAGADO', simulado: cargo.simulado, boleta: { id: boleta.id, numero: boleta.numero, total: boleta.total } });
  });

  r.get('/api/pagos/mis', exigir('CLIENTE'), async (req, res) => {
    const [rows] = await pool.query('SELECT id, id_cita AS citaId, monto, estado, fecha_creacion AS fecha FROM pago WHERE id_cliente = ? ORDER BY id DESC LIMIT 100', [req.user.id]);
    res.json(rows);
  });

  // ---- Boletas: el cliente ve las suyas; el administrador, todas
  r.get('/api/boletas', exigir('CLIENTE', 'ADMINISTRADOR'), async (req, res) => {
    const admin = req.user.rol === 'ADMINISTRADOR';
    const [rows] = await pool.query(`SELECT id, serie, correlativo, cliente_nombre AS cliente, descripcion, total, fecha_emision AS fecha FROM boleta ${admin ? '' : 'WHERE id_cliente = ?'} ORDER BY id DESC LIMIT 200`, admin ? [] : [req.user.id]);
    res.json(rows.map((b) => ({ ...b, numero: boletaSvc.numeroBoleta(b.serie, b.correlativo) })));
  });
  r.get('/api/boletas/:id/pdf', exigir('CLIENTE', 'ADMINISTRADOR'), async (req, res) => {
    const [[b]] = await pool.query('SELECT * FROM boleta WHERE id = ?', [Number(req.params.id) || 0]);
    if (!b) return res.status(404).json({ error: 'Boleta no encontrada.' });
    if (req.user.rol !== 'ADMINISTRADOR' && b.id_cliente !== req.user.id) return res.status(403).json({ error: 'No tiene permiso para ver esta boleta.' });
    const pdf = await boletaSvc.generarPdf(b);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="boleta-${b.serie}-${b.correlativo}.pdf"` }).send(pdf);
  });

  // ---- Webhook de Culqi (eventos de cargo/reembolso). Se protege con un secreto en la URL y es idempotente.
  r.post('/api/pagos/webhook', async (req, res) => {
    if (!config.culqi.webhookSecret || req.query.secret !== config.culqi.webhookSecret) return res.status(401).json({ error: 'No autorizado.' });
    try {
      const ev = req.body || {};
      const data = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data || {};
      if (ev.type === 'refund.creation.succeeded' && data.charge_id) await pool.query("UPDATE pago SET estado = 'REEMBOLSADO' WHERE id_cargo_externo = ?", [data.charge_id]);
      logger.info({ tipo: ev.type }, 'Webhook de Culqi recibido');
      res.json({ ok: true });
    } catch (e) { logger.warn({ err: e.message }, 'Webhook inválido'); res.status(400).json({ error: 'Evento inválido.' }); }
  });
  return r;
}

/** Envía la boleta al cliente (correo con PDF adjunto y aviso por WhatsApp). Es "mejor esfuerzo": no bloquea el pago. */
async function avisarPago({ datos, cita, boleta, correo, whatsapp }) {
  const msg = `Recibimos tu pago de S/ ${boleta.total.toFixed(2)} por tu cita del ${cita.fecha}. Boleta ${boleta.numero}. Puedes descargarla en tu cuenta de StylePro.`;
  const pdf = await boletaSvc.generarPdf({ ...boleta, serie: boleta.serie, correlativo: boleta.correlativo, cliente_nombre: cita.clienteNombre, cliente_correo: datos.clienteCorreo, descripcion: cita.servicios.join(', '), op_gravada: boleta.opGravada, total: boleta.total });
  if (correo) await correo.enviarCorreo({ a: datos.clienteCorreo, asunto: `Tu boleta ${boleta.numero} — StylePro`, texto: msg, adjuntos: [{ filename: `boleta-${boleta.numero}.pdf`, content: pdf }] });
  if (whatsapp) await whatsapp.enviarWhatsApp(datos.clienteTelefono, msg);
}
module.exports = { crearRouter };
