'use strict';
const config = require('./config');

/** Normaliza un teléfono peruano a formato internacional sin '+': 987654321 -> 51987654321. */
function normalizarTelefono(t) {
  const d = String(t || '').replace(/\D/g, '');
  if (d.length === 9 && d.startsWith('9')) return '51' + d;
  if (d.length === 11 && d.startsWith('51')) return d;
  return d.length >= 10 ? d : null;
}
/** Meta no admite saltos de línea ni espacios repetidos dentro de las variables de una plantilla. */
const limpiarParametro = (t) => String(t).replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, 900);

function armarPlantilla(to, texto, cfg = config.whatsapp) {
  return {
    messaging_product: 'whatsapp', to, type: 'template',
    template: { name: cfg.template, language: { code: cfg.language }, components: [{ type: 'body', parameters: [{ type: 'text', text: limpiarParametro(texto) }] }] }
  };
}
/**
 * Envía un aviso por WhatsApp Business Cloud API (mensaje iniciado por la empresa = plantilla aprobada).
 * mode=mock solo registra el envío (demostración).
 */
async function enviarWhatsApp(telefono, texto, cfg = config.whatsapp, fetchFn = fetch) {
  const to = normalizarTelefono(telefono);
  if (!to) throw new Error('Teléfono inválido para WhatsApp');
  if (cfg.mode === 'mock') return { simulado: true, to };
  if (!cfg.token || !cfg.phoneId) throw new Error('WhatsApp no está configurado (WHATSAPP_TOKEN / WHATSAPP_PHONE_ID)');
  const res = await fetchFn(`https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneId}/messages`, {
    method: 'POST', headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(armarPlantilla(to, texto, cfg))
  });
  const cuerpo = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`WhatsApp API ${res.status}: ${cuerpo.error?.message || 'error'}`);
  return { simulado: false, to, id: cuerpo.messages?.[0]?.id };
}
module.exports = { enviarWhatsApp, normalizarTelefono, armarPlantilla, limpiarParametro };
