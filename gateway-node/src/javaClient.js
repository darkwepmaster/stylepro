'use strict';
const config = require('./config');
/** Cliente de la API interna del servicio Java (red de Docker + clave X-Internal-Key). */
async function llamar(ruta, metodo = 'GET', fetchFn = fetch) {
  const res = await fetchFn(`${config.upstream.java}/api/internal${ruta}`, { method: metodo, headers: { 'X-Internal-Key': config.internalKey } });
  if (!res.ok) { const t = await res.json().catch(() => ({})); const e = new Error(t.error || `Servicio de reservas respondió ${res.status}`); e.status = res.status; throw e; }
  const txt = await res.text();
  return txt ? JSON.parse(txt) : null;
}
module.exports = {
  citaInterna: (id) => llamar(`/citas/${id}`),
  marcarPagada: (id) => llamar(`/citas/${id}/pagada`, 'POST'),
  pendientes: () => llamar('/notificaciones/pendientes'),
  marcarNotificacion: (id, ok) => llamar(`/notificaciones/${id}/${ok ? 'enviada' : 'fallida'}`, 'POST')
};
