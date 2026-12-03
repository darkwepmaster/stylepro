'use strict';
const config = require('./config');

class PagoError extends Error {
  constructor(status, mensaje, detalle) { super(mensaje); this.status = status; this.detalle = detalle; }
}
/** Culqi trabaja en céntimos enteros (S/ 35.00 -> 3500). */
const aCentimos = (monto) => Math.round(Number(monto) * 100);

/**
 * Crea un cargo con el token generado en el navegador por Culqi Checkout (la tarjeta nunca pasa por nuestros servidores).
 * mode=mock simula la pasarela para demostraciones y pruebas; mode=culqi llama a POST {apiUrl}/charges.
 */
async function crearCargo({ monto, email, tokenId, descripcion, metadata }, cfg = config.culqi, fetchFn = fetch) {
  if (!tokenId) throw new PagoError(400, 'Falta el token de pago.');
  if (cfg.mode === 'mock') {
    if (tokenId === 'tkn_test_fail') throw new PagoError(402, 'Pago rechazado (simulación).');
    return { id: `chr_test_mock_${Date.now()}_${Math.floor(Math.random() * 1e4)}`, estado: 'PAGADO', simulado: true };
  }
  if (!cfg.secretKey) throw new PagoError(500, 'La pasarela de pagos no está configurada.');
  const res = await fetchFn(`${cfg.apiUrl}/charges`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.secretKey}` },
    body: JSON.stringify({ amount: aCentimos(monto), currency_code: 'PEN', email, source_id: tokenId, description: descripcion, metadata })
  });
  const cuerpo = await res.json().catch(() => ({}));
  if (res.status === 200 || res.status === 201) return { id: cuerpo.id, estado: 'PAGADO', simulado: false };
  throw new PagoError(res.status === 402 ? 402 : 502, cuerpo.user_message || cuerpo.merchant_message || 'El pago fue rechazado.', cuerpo.type);
}
module.exports = { crearCargo, PagoError, aCentimos };
