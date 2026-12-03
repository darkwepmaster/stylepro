'use strict';
const cron = require('node-cron');
const logger = require('./logger');
const metrics = require('./metrics');

/**
 * Despacha las notificaciones vencidas que programa el servicio Java: WhatsApp (Cloud API) o correo (SMTP).
 * Si el envío falla se informa al servicio Java, que reintenta hasta 3 veces y luego marca FALLIDA.
 */
async function procesarPendientes({ java, whatsapp, correo }) {
  const pendientes = await java.pendientes();
  let enviadas = 0;
  for (const n of pendientes) {
    let ok = false;
    try {
      if (n.canal === 'WHATSAPP') await whatsapp.enviarWhatsApp(n.telefonoDestino, n.mensaje);
      else if (n.canal === 'CORREO') await correo.enviarCorreo({ a: n.correoDestino, asunto: 'StylePro — aviso de tu cita', texto: n.mensaje });
      else throw new Error(`Canal no soportado: ${n.canal}`);
      ok = true; enviadas++;
    } catch (e) { logger.warn({ notificacion: n.id, canal: n.canal, err: e.message }, 'Falló el envío de la notificación'); }
    metrics.whatsapp.inc({ canal: n.canal, resultado: ok ? 'ok' : 'error' });
    await java.marcarNotificacion(n.id, ok);
  }
  return { total: pendientes.length, enviadas };
}
function iniciar(deps, expresion) {
  let corriendo = false;
  return cron.schedule(expresion, async () => {
    if (corriendo) return; // evita ejecuciones solapadas
    corriendo = true;
    try { const r = await procesarPendientes(deps); if (r.total) logger.info(r, 'Notificaciones procesadas'); }
    catch (e) { logger.warn({ err: e.message }, 'No se pudo consultar las notificaciones pendientes'); }
    finally { corriendo = false; }
  });
}
module.exports = { procesarPendientes, iniciar };
