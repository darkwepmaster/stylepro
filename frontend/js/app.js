'use strict';
/* StylePro — frontend (HTML + JavaScript + Bootstrap). Aplicación de una sola página con rutas por hash (#/...). */
const API = (window.STYLEPRO && window.STYLEPRO.API_BASE) || '';
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dinero = (n) => 'S/ ' + Number(n).toFixed(2);
const hora = (t) => String(t).slice(0, 5);
const hoyISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const sumarDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const fechaLarga = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

// ---------------- Sesión (sessionStorage: se borra al cerrar la pestaña)
const sesion = {
  get() { try { return JSON.parse(sessionStorage.getItem('sp') || 'null'); } catch { return null; } },
  set(d) { sessionStorage.setItem('sp', JSON.stringify(d)); },
  clear() { sessionStorage.removeItem('sp'); }
};
const correoDeToken = (t) => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; } catch { return ''; } };

async function api(ruta, { method = 'GET', body, blob = false } = {}) {
  const s = sesion.get();
  const r = await fetch(API + ruta, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(s ? { Authorization: 'Bearer ' + s.token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401 && s && !ruta.startsWith('/api/auth')) { sesion.clear(); renderNav(); location.hash = '#/login'; throw new Error('Su sesión expiró. Inicie sesión nuevamente.'); }
  if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.error || 'Ocurrió un error al procesar la solicitud.'); }
  if (blob) return r.blob();
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
function aviso(msg, tipo = 'success') {
  const el = document.createElement('div');
  el.className = `toast align-items-center text-bg-${tipo} border-0`; el.setAttribute('role', 'alert');
  el.innerHTML = `<div class="d-flex"><div class="toast-body">${esc(msg)}</div><button class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Cerrar"></button></div>`;
  $('#toasts').appendChild(el); const t = new bootstrap.Toast(el, { delay: 5000 }); t.show(); el.addEventListener('hidden.bs.toast', () => el.remove());
}
const confirmar = (titulo, cuerpo, textoBtn = 'Confirmar', extra = '') => new Promise((res) => {
  $('#modal-contenido').innerHTML = `<div class="modal-header"><h5 class="modal-title">${esc(titulo)}</h5><button class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>
    <div class="modal-body"><p>${esc(cuerpo)}</p>${extra}</div><div class="modal-footer"><button class="btn btn-outline-secondary" data-bs-dismiss="modal">Volver</button><button class="btn btn-primary" id="m-ok">${esc(textoBtn)}</button></div>`;
  const m = bootstrap.Modal.getOrCreateInstance($('#modal')); let ok = false;
  $('#m-ok').onclick = () => { ok = true; m.hide(); };
  $('#modal').addEventListener('hidden.bs.modal', () => res(ok ? ($('#m-motivo') ? $('#m-motivo').value : true) : false), { once: true }); m.show();
});
const estado = (e) => `<span class="estado e-${esc(e)}">${esc(String(e).charAt(0) + String(e).slice(1).toLowerCase())}</span>`;
const barras = (items, max) => items.map((i) => `<div class="mb-2"><div class="d-flex justify-content-between small"><span>${esc(i.etiqueta ?? i.estilista)}</span><b>${esc(i.valor ?? i.porcentaje + ' %')}</b></div><div class="barra"><div style="width:${max ? Math.round(((i.valor ?? i.porcentaje) / max) * 100) : 0}%"></div></div></div>`).join('') || '<p class="text-muted small">Sin datos en el período.</p>';

// ---------------- Navegación
function renderNav() {
  const s = sesion.get(); const rol = s && s.rol;
  const l = (h, t) => `<li class="nav-item"><a class="nav-link" href="${h}">${t}</a></li>`;
  let links = l('#/', 'Servicios');
  if (rol === 'CLIENTE') links += l('#/mis-citas', 'Mis citas') + l('#/boletas', 'Mis boletas') + l('#/notificaciones', 'Notificaciones');
  if (rol === 'ESTILISTA') links += l('#/agenda', 'Mi agenda');
  if (rol === 'ADMINISTRADOR') links += l('#/admin/panel', 'Panel') + l('#/admin/citas', 'Citas') + l('#/admin/servicios', 'Servicios') + l('#/admin/estilistas', 'Estilistas') + l('#/admin/clientes', 'Clientes') + l('#/admin/boletas', 'Boletas') + l('#/admin/reportes', 'Reportes');
  $('#nav-links').innerHTML = links;
  $('#nav-user').innerHTML = s ? `<span class="small fw-semibold">${esc(s.nombre)}</span><button class="btn btn-sm btn-outline-secondary" data-accion="salir">Cerrar sesión</button>`
    : `<a class="btn btn-sm btn-outline-primary" href="#/login">Iniciar sesión</a><a class="btn btn-sm btn-primary" href="#/registro">Registrarme</a>`;
}
const vista = (html) => { $('#vista').innerHTML = html; };
const requiere = (...roles) => { const s = sesion.get(); if (!s) { location.hash = '#/login'; return false; } if (roles.length && !roles.includes(s.rol)) { vista('<div class="alert alert-danger">No tiene permiso para ver esta página.</div>'); return false; } return true; };
const pasos = (n) => `<div class="d-flex gap-3 mb-4 small fw-semibold">${['Servicio', 'Estilista', 'Horario', 'Confirmar y pagar'].map((t, i) => `<span class="${i + 1 === n ? 'text-primary' : i + 1 < n ? 'text-success' : 'text-muted'}">${i + 1 < n ? '✓' : i + 1}. ${t}</span>`).join('')}</div>`;

// ---------------- Vistas públicas
async function vCatalogo() {
  const lista = await api('/api/servicios'); const cats = [...new Set(lista.map((s) => s.categoria))];
  vista(`<h1 class="h3">Catálogo de servicios</h1><p class="text-muted">Elige el servicio que deseas reservar</p>
    <div class="mb-3 d-flex flex-wrap gap-2"><input id="buscar" class="form-control w-auto" placeholder="Buscar…"><button class="btn btn-sm btn-outline-primary" data-cat="">Todos</button>${cats.map((c) => `<button class="btn btn-sm btn-outline-primary" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="row g-3" id="grid"></div>`);
  const pintar = (cat = '', q = '') => { $('#grid').innerHTML = lista.filter((s) => (!cat || s.categoria === cat) && s.nombre.toLowerCase().includes(q.toLowerCase())).map((s) => `<div class="col-md-4"><div class="card h-100"><div class="card-body">
    <span class="badge" style="background:var(--pl);color:var(--p)">${esc(s.categoria)}</span><h5 class="mt-2">${esc(s.nombre)}</h5><p class="text-muted small">${esc(s.descripcion || '')} · ${esc(s.duracionMin)} min</p>
    <div class="d-flex justify-content-between align-items-center"><span class="precio">${dinero(s.precio)}</span><a class="btn btn-sm btn-primary" href="#/reservar/${s.id}">Reservar</a></div></div></div></div>`).join('') || '<p class="text-muted">No hay servicios que coincidan.</p>'; };
  pintar(); let cat = '';
  $('#buscar').oninput = (e) => pintar(cat, e.target.value);
  document.querySelectorAll('[data-cat]').forEach((b) => (b.onclick = () => { cat = b.dataset.cat; pintar(cat, $('#buscar').value); }));
}
function vLogin() {
  vista(`<div class="card mx-auto" style="max-width:420px"><div class="card-body"><h1 class="h4">Bienvenida de nuevo</h1><p class="text-muted">Ingresa a tu cuenta</p><form id="f">
    <label class="form-label">Correo electrónico</label><input class="form-control mb-2" name="email" type="email" required autocomplete="username">
    <label class="form-label">Contraseña</label><input class="form-control mb-3" name="password" type="password" required autocomplete="current-password">
    <button class="btn btn-primary w-100">Iniciar sesión</button></form><p class="small text-center mt-3">¿Sin cuenta? <a href="#/registro">Regístrate</a></p></div></div>`);
  $('#f').onsubmit = async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    try { const r = await api('/api/auth/login', { method: 'POST', body: f }); sesion.set({ token: r.token, nombre: r.nombre, rol: r.rol, id: r.id, email: f.email }); renderNav();
      location.hash = r.rol === 'ADMINISTRADOR' ? '#/admin/panel' : r.rol === 'ESTILISTA' ? '#/agenda' : '#/'; } catch (x) { aviso(x.message, 'danger'); } };
}
function vRegistro() {
  vista(`<div class="card mx-auto" style="max-width:560px"><div class="card-body"><h1 class="h4">Crear cuenta</h1><form id="f"><div class="row g-2">
    <div class="col-6"><label class="form-label">Nombres</label><input class="form-control" name="nombres" required></div><div class="col-6"><label class="form-label">Apellidos</label><input class="form-control" name="apellidos" required></div>
    <div class="col-6"><label class="form-label">Correo</label><input class="form-control" name="email" type="email" required></div><div class="col-6"><label class="form-label">Teléfono / WhatsApp</label><input class="form-control" name="telefono" pattern="[0-9+ ]{9,15}" placeholder="987654321" required></div>
    <div class="col-12"><label class="form-label">Contraseña (mínimo 8)</label><input class="form-control" name="password" type="password" minlength="8" required></div></div>
    <div class="form-check mt-3"><input class="form-check-input" type="checkbox" name="aceptaWhatsapp" id="w" checked><label for="w" class="form-check-label">Recibir recordatorios por WhatsApp</label></div>
    <div class="form-check"><input class="form-check-input" type="checkbox" name="aceptaCorreo" id="c" checked><label for="c" class="form-check-label">Recibir avisos por correo</label></div>
    <button class="btn btn-primary w-100 mt-3">Registrarme</button></form></div></div>`);
  $('#f').onsubmit = async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); f.aceptaWhatsapp = !!f.aceptaWhatsapp; f.aceptaCorreo = !!f.aceptaCorreo;
    try { await api('/api/auth/registro', { method: 'POST', body: f }); aviso('Cuenta creada. Ahora puedes iniciar sesión.'); location.hash = '#/login'; } catch (x) { aviso(x.message, 'danger'); } };
}

// ---------------- Cliente: reserva, pago, citas, boletas
async function vReservaEstilista(sid) {
  if (!requiere('CLIENTE')) return;
  const [servs, ests] = await Promise.all([api('/api/servicios'), api('/api/estilistas')]); const s = servs.find((x) => String(x.id) === sid);
  if (!s) return vista('<div class="alert alert-warning">El servicio no existe.</div>');
  vista(`${pasos(2)}<h1 class="h4">Elige tu estilista para ${esc(s.nombre)}</h1><div class="row g-3 mt-1">${ests.map((e) => `<div class="col-md-4"><a class="card text-center text-decoration-none h-100" href="#/horario/${s.id}/${e.id}"><div class="card-body"><b>${esc(e.nombre)}</b><p class="text-muted small mb-0">${esc(e.especialidad)}</p></div></a></div>`).join('')}</div>`);
}
async function vReservaHorario(sid, eid, fecha) {
  if (!requiere('CLIENTE')) return;
  fecha = fecha || hoyISO();
  const [servs, ests, libres] = await Promise.all([api('/api/servicios'), api('/api/estilistas'), api(`/api/estilistas/${eid}/horarios-libres?fecha=${fecha}&servicioIds=${sid}`)]);
  const s = servs.find((x) => String(x.id) === sid), e = ests.find((x) => String(x.id) === eid);
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(hoyISO(), i));
  vista(`${pasos(3)}<h1 class="h4">Elige fecha y hora</h1><p class="text-muted">Horarios libres de ${esc(e.nombre)} para ${esc(s.nombre)}</p>
    <div class="d-flex gap-2 flex-wrap mb-3">${dias.map((d) => `<a class="dia ${d === fecha ? 'on' : ''}" href="#/horario/${sid}/${eid}/${d}"><small>${esc(new Date(d + 'T12:00:00').toLocaleDateString('es-PE', { weekday: 'short' }))}</small><br><b>${esc(d.slice(8))}</b></a>`).join('')}</div>
    <h2 class="h6">${esc(fechaLarga(fecha))}</h2>${libres.length ? '' : '<p class="text-muted">No hay horarios libres este día.</p>'}
    <div class="row g-2">${libres.map((h) => `<div class="col-4 col-md-2"><button class="slot w-100" data-reservar="${esc(hora(h))}">${esc(hora(h))}</button></div>`).join('')}</div>`);
  document.querySelectorAll('[data-reservar]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmar('Confirmar reserva', `${s.nombre} con ${e.nombre} el ${fechaLarga(fecha)} a las ${b.dataset.reservar}. Total ${dinero(s.precio)}.`, 'Reservar'))) return;
    try { const c = await api('/api/citas', { method: 'POST', body: { estilistaId: Number(eid), fecha, horaInicio: b.dataset.reservar + ':00', servicioIds: [Number(sid)] } }); aviso('Cita registrada. Ahora puedes pagarla.'); location.hash = `#/pagar/${c.id}`; } catch (x) { aviso(x.message, 'danger'); } }));
}
async function vPagar(id) {
  if (!requiere('CLIENTE')) return;
  const [citas, cfg] = await Promise.all([api('/api/citas/mias'), api('/api/config/publico')]); const c = citas.find((x) => String(x.id) === id);
  if (!c) return vista('<div class="alert alert-warning">Cita no encontrada.</div>');
  vista(`${pasos(4)}<div class="card" style="max-width:640px"><div class="card-body"><div class="d-flex justify-content-between"><div><h2 class="h5">${esc(c.servicios.join(', '))}</h2><p class="text-muted">con ${esc(c.estilistaNombre)}</p></div>${estado(c.estado)}</div>
    <table class="table table-sm"><tr><td>Fecha</td><td><b>${esc(fechaLarga(c.fecha))}</b></td></tr><tr><td>Hora</td><td><b>${esc(hora(c.horaInicio))} – ${esc(hora(c.horaFin))}</b></td></tr><tr><td>Total</td><td><b class="precio">${dinero(c.total)}</b> <small class="text-muted">(incluye IGV)</small></td></tr></table>
    <label class="form-label">DNI / RUC para la boleta (opcional)</label><input id="doc" class="form-control mb-3" inputmode="numeric" pattern="\\d{8,11}" maxlength="11">
    <div class="d-flex gap-2"><button class="btn btn-primary" id="pagar">Pagar ahora</button><a class="btn btn-outline-secondary" href="#/mis-citas">Pagar después</a></div>
    ${cfg.culqiMode === 'mock' ? '<p class="small text-warning mt-3">Modo demostración: el pago se simula (no se cobra nada).</p>' : '<p class="small text-muted mt-3">Pago seguro con Culqi: los datos de tu tarjeta no pasan por StylePro.</p>'}</div></div>`);
  const enviar = async (tokenId) => { try { const r = await api('/api/pagos', { method: 'POST', body: { citaId: c.id, tokenId, documento: $('#doc').value || undefined } }); aviso(`Pago aprobado. Boleta ${r.boleta.numero}.`); location.hash = '#/boletas'; } catch (x) { aviso(x.message, 'danger'); } };
  $('#pagar').onclick = () => {
    if (cfg.culqiMode === 'mock') return enviar('tkn_test_mock');
    const abrir = () => { const checkout = new window.CulqiCheckout(cfg.culqiPublicKey, { settings: { title: 'StylePro', currency: 'PEN', amount: Math.round(c.total * 100) }, client: { email: sesion.get().email || correoDeToken(sesion.get().token) }, options: { lang: 'auto', installments: false, modal: true, paymentMethods: { tarjeta: true, yape: true } }, appearance: { theme: 'default' } });
      checkout.culqi = () => { if (checkout.token) { const t = checkout.token.id; checkout.close(); enviar(t); } else if (checkout.error) aviso(checkout.error.user_message || 'No se pudo procesar el pago.', 'danger'); };
      checkout.open(); };
    if (window.CulqiCheckout) return abrir();
    const sc = document.createElement('script'); sc.src = 'https://js.culqi.com/checkout-js'; sc.onload = abrir; sc.onerror = () => aviso('No se pudo cargar Culqi Checkout.', 'danger'); document.head.appendChild(sc);
  };
}
async function vMisCitas() {
  if (!requiere('CLIENTE')) return;
  const citas = await api('/api/citas/mias'); const hoy = hoyISO();
  const prox = citas.filter((c) => ['PENDIENTE', 'CONFIRMADA'].includes(c.estado) && c.fecha >= hoy).reverse(); const hist = citas.filter((c) => !prox.includes(c));
  vista(`<h1 class="h3">Mis citas</h1><h2 class="h6 mt-3">Próximas (${prox.length})</h2>${prox.length ? '' : '<p class="text-muted">No tienes citas próximas. <a href="#/">Reserva una</a>.</p>'}
    ${prox.map((c) => `<div class="card mb-2"><div class="card-body d-flex flex-wrap justify-content-between align-items-center gap-2"><div><b>${esc(c.servicios.join(', '))}</b><div class="small text-muted">${esc(c.estilistaNombre)} · ${esc(fechaLarga(c.fecha))} · ${esc(hora(c.horaInicio))} · ${dinero(c.total)}</div></div>
    <div class="d-flex gap-2 align-items-center">${estado(c.estado)}<a class="btn btn-sm btn-primary" href="#/pagar/${c.id}">Pagar</a><a class="btn btn-sm btn-outline-primary" href="#/reprogramar/${c.id}">Reprogramar</a><button class="btn btn-sm btn-outline-danger" data-cancelar="${c.id}">Cancelar</button></div></div></div>`).join('')}
    <h2 class="h6 mt-4">Historial (${hist.length})</h2><div class="table-responsive card"><table class="table mb-0"><tr><th>Fecha</th><th>Servicio</th><th>Estilista</th><th>Estado</th><th>Total</th></tr>${hist.map((c) => `<tr><td>${esc(c.fecha)} ${esc(hora(c.horaInicio))}</td><td>${esc(c.servicios.join(', '))}</td><td>${esc(c.estilistaNombre)}</td><td>${estado(c.estado)}</td><td>${dinero(c.total)}</td></tr>`).join('')}</table></div>`);
  document.querySelectorAll('[data-cancelar]').forEach((b) => (b.onclick = async () => { const m = await confirmar('¿Cancelar esta cita?', 'El horario quedará libre para otros clientes.', 'Sí, cancelar', '<label class="form-label mt-2">Motivo (opcional)</label><input id="m-motivo" class="form-control" maxlength="200">');
    if (m === false) return; try { await api(`/api/citas/${b.dataset.cancelar}/cancelar`, { method: 'POST', body: { motivo: typeof m === 'string' ? m : '' } }); aviso('Cita cancelada.'); vMisCitas(); } catch (x) { aviso(x.message, 'danger'); } }));
}
async function vReprogramar(id, fecha) {
  if (!requiere('CLIENTE', 'ADMINISTRADOR')) return; fecha = fecha || hoyISO();
  const libres = await api(`/api/citas/${id}/horarios-libres?fecha=${fecha}`); const dias = Array.from({ length: 7 }, (_, i) => sumarDias(hoyISO(), i));
  vista(`<h1 class="h4">Reprogramar cita</h1><div class="d-flex gap-2 flex-wrap my-3">${dias.map((d) => `<a class="dia ${d === fecha ? 'on' : ''}" href="#/reprogramar/${id}/${d}"><b>${esc(d.slice(8))}</b><br><small>${esc(d.slice(5, 7))}</small></a>`).join('')}</div>
    <h2 class="h6">${esc(fechaLarga(fecha))}</h2>${libres.length ? '' : '<p class="text-muted">No hay horarios libres este día.</p>'}<div class="row g-2">${libres.map((h) => `<div class="col-4 col-md-2"><button class="slot w-100" data-h="${esc(hora(h))}">${esc(hora(h))}</button></div>`).join('')}</div>`);
  document.querySelectorAll('[data-h]').forEach((b) => (b.onclick = async () => { try { await api(`/api/citas/${id}/reprogramar`, { method: 'POST', body: { fecha, horaInicio: b.dataset.h + ':00' } }); aviso('Cita reprogramada; queda pendiente de confirmación.'); location.hash = sesion.get().rol === 'ADMINISTRADOR' ? '#/admin/citas' : '#/mis-citas'; } catch (x) { aviso(x.message, 'danger'); } }));
}
async function descargarBoleta(id) { try { const b = await api(`/api/boletas/${id}/pdf`, { blob: true }); window.open(URL.createObjectURL(b), '_blank', 'noopener'); } catch (x) { aviso(x.message, 'danger'); } }
async function vBoletas(admin = false) {
  if (!requiere(admin ? 'ADMINISTRADOR' : 'CLIENTE')) return; const b = await api('/api/boletas');
  vista(`<h1 class="h3">${admin ? 'Boletas emitidas' : 'Mis boletas'}</h1><div class="card table-responsive"><table class="table mb-0"><tr><th>N.°</th>${admin ? '<th>Cliente</th>' : ''}<th>Descripción</th><th>Total</th><th>Fecha</th><th></th></tr>
    ${b.map((x) => `<tr><td><b>${esc(x.numero)}</b></td>${admin ? `<td>${esc(x.cliente)}</td>` : ''}<td>${esc(x.descripcion)}</td><td>${dinero(x.total)}</td><td>${esc(String(x.fecha).slice(0, 16).replace('T', ' '))}</td><td><button class="btn btn-sm btn-outline-primary" data-pdf="${x.id}">Ver PDF</button></td></tr>`).join('') || '<tr><td colspan="6" class="text-muted">Aún no hay boletas.</td></tr>'}</table></div>`);
  document.querySelectorAll('[data-pdf]').forEach((x) => (x.onclick = () => descargarBoleta(x.dataset.pdf)));
}
async function vNotificaciones() {
  if (!requiere('CLIENTE')) return; const n = await api('/api/notificaciones/mias');
  vista(`<h1 class="h3">Notificaciones</h1><p class="text-muted">Avisos sobre tus citas por WhatsApp y correo.</p>${n.map((x) => `<div class="card mb-2"><div class="card-body d-flex justify-content-between"><div><b>${esc(x.tipo)}</b><div class="small text-muted">${esc(x.mensaje)}</div></div><div class="text-end small">${esc(String(x.fechaProgramada).slice(0, 16).replace('T', ' '))}<br><span class="badge text-bg-secondary">${esc(x.canal)}</span> ${estado(x.estadoEnvio)}</div></div></div>`).join('') || '<p class="text-muted">Aún no tienes notificaciones.</p>'}`);
}
// ---------------- Estilista
async function vAgenda(fecha) {
  if (!requiere('ESTILISTA')) return; fecha = fecha || hoyISO(); const c = await api(`/api/agenda?fecha=${fecha}`);
  vista(`<h1 class="h3">Mi agenda</h1><input type="date" id="fd" class="form-control w-auto mb-3" value="${esc(fecha)}"><p class="text-muted">${esc(fechaLarga(fecha))} · ${c.length} citas</p>
    ${c.map((x) => `<div class="card mb-2"><div class="card-body d-flex flex-wrap justify-content-between align-items-center"><div><b class="fs-5">${esc(hora(x.horaInicio))}</b> <b>${esc(x.clienteNombre)}</b><div class="small text-muted">${esc(x.servicios.join(', '))}</div></div>
    <div class="d-flex gap-2 align-items-center">${estado(x.estado)}${['PENDIENTE', 'CONFIRMADA'].includes(x.estado) ? `<button class="btn btn-sm btn-primary" data-cerrar="${x.id}:atendida">Marcar atendida</button><button class="btn btn-sm btn-outline-secondary" data-cerrar="${x.id}:ausente">Ausente</button>` : ''}</div></div></div>`).join('') || '<p class="text-muted">No tienes citas este día.</p>'}`);
  $('#fd').onchange = (e) => (location.hash = `#/agenda/${e.target.value}`);
  document.querySelectorAll('[data-cerrar]').forEach((b) => (b.onclick = async () => { const [id, acc] = b.dataset.cerrar.split(':'); try { await api(`/api/agenda/${id}/${acc}`, { method: 'POST' }); aviso('Cita actualizada.'); vAgenda(fecha); } catch (x) { aviso(x.message, 'danger'); } }));
}
// ---------------- Administrador
async function vPanel() {
  if (!requiere('ADMINISTRADOR')) return; const [p, citas] = await Promise.all([api('/api/admin/panel'), api(`/api/admin/citas?fecha=${hoyISO()}`)]);
  const k = (t, v, c = '') => `<div class="col-6 col-md-3"><div class="card kpi"><div class="card-body"><span>${t}</span><b class="${c}">${v}</b></div></div></div>`;
  vista(`<h1 class="h3">Panel de recepción</h1><p class="text-muted">${esc(fechaLarga(hoyISO()))}</p><div class="row g-3 mb-3">${k('Citas hoy', p.citasHoy)}${k('Pendientes', p.pendientes, 'text-primary')}${k('Atendidas', p.atendidas, 'text-success')}${k('Cobrado hoy', dinero(p.cobradoHoy))}</div>
    <div class="row g-3 mb-3">${k('Cobrado en el mes', dinero(p.cobradoMes))}${k('Canceladas', p.canceladas, 'text-danger')}${k('Ausencias', p.ausentes)}${k('Confirmadas', p.confirmadas)}</div>
    <h2 class="h6">Citas de hoy</h2><div class="card table-responsive"><table class="table mb-0"><tr><th>Hora</th><th>Cliente</th><th>Servicio</th><th>Estilista</th><th>Estado</th></tr>${citas.map((c) => `<tr><td>${esc(hora(c.horaInicio))}</td><td>${esc(c.clienteNombre)}</td><td>${esc(c.servicios.join(', '))}</td><td>${esc(c.estilistaNombre)}</td><td>${estado(c.estado)}</td></tr>`).join('') || '<tr><td colspan="5" class="text-muted">No hay citas hoy.</td></tr>'}</table></div>`);
}
async function vAdminCitas() {
  if (!requiere('ADMINISTRADOR')) return; const c = await api('/api/admin/citas');
  vista(`<h1 class="h3">Gestión de citas</h1><div class="card table-responsive"><table class="table mb-0"><tr><th>Fecha</th><th>Cliente</th><th>Servicio</th><th>Estilista</th><th>Estado</th><th>Acciones</th></tr>
    ${c.map((x) => `<tr><td>${esc(x.fecha)} ${esc(hora(x.horaInicio))}</td><td>${esc(x.clienteNombre)}</td><td>${esc(x.servicios.join(', '))}</td><td>${esc(x.estilistaNombre)}</td><td>${estado(x.estado)}</td><td class="text-nowrap">
    ${x.estado === 'PENDIENTE' ? `<button class="btn btn-sm btn-primary" data-conf="${x.id}">Confirmar</button> ` : ''}${['PENDIENTE', 'CONFIRMADA'].includes(x.estado) ? `<a class="btn btn-sm btn-outline-primary" href="#/reprogramar/${x.id}">Reprogramar</a> <button class="btn btn-sm btn-outline-danger" data-canc="${x.id}">Cancelar</button>` : ''}</td></tr>`).join('')}</table></div>`);
  document.querySelectorAll('[data-conf]').forEach((b) => (b.onclick = async () => { if (!(await confirmar('Confirmar cita', 'Se notificará al cliente.'))) return; try { await api(`/api/admin/citas/${b.dataset.conf}/confirmar`, { method: 'POST' }); aviso('Cita confirmada.'); vAdminCitas(); } catch (x) { aviso(x.message, 'danger'); } }));
  document.querySelectorAll('[data-canc]').forEach((b) => (b.onclick = async () => { if (!(await confirmar('Cancelar cita', 'El horario quedará libre.', 'Sí, cancelar'))) return; try { await api(`/api/admin/citas/${b.dataset.canc}/cancelar`, { method: 'POST', body: {} }); aviso('Cita cancelada.'); vAdminCitas(); } catch (x) { aviso(x.message, 'danger'); } }));
}
async function vAdminServicios(editar) {
  if (!requiere('ADMINISTRADOR')) return; const l = await api('/api/admin/servicios'); const e = l.find((s) => String(s.id) === editar);
  vista(`<h1 class="h3">Catálogo de servicios</h1><div class="row g-3"><div class="col-lg-8"><div class="card table-responsive"><table class="table mb-0"><tr><th>Servicio</th><th>Categoría</th><th>Duración</th><th>Precio</th><th>Estado</th><th></th></tr>
    ${l.map((s) => `<tr><td><b>${esc(s.nombre)}</b></td><td>${esc(s.categoria)}</td><td>${esc(s.duracionMin)} min</td><td>${dinero(s.precio)}</td><td>${estado(s.activo ? 'CONFIRMADA' : 'CANCELADA').replace(/Confirmada|Cancelada/, s.activo ? 'Activo' : 'Inactivo')}</td><td><a href="#/admin/servicios/${s.id}">Editar</a></td></tr>`).join('')}</table></div></div>
    <div class="col-lg-4"><div class="card"><div class="card-body"><h2 class="h6">${e ? 'Editar' : 'Nuevo'} servicio</h2><form id="f"><label class="form-label">Nombre</label><input class="form-control mb-2" name="nombre" required maxlength="80" value="${esc(e?.nombre)}">
    <label class="form-label">Descripción</label><input class="form-control mb-2" name="descripcion" maxlength="200" value="${esc(e?.descripcion)}"><label class="form-label">Categoría</label><input class="form-control mb-2" name="categoria" required value="${esc(e?.categoria)}">
    <div class="row g-2"><div class="col"><label class="form-label">Duración (min)</label><input class="form-control" name="duracionMin" type="number" min="5" step="5" required value="${esc(e?.duracionMin ?? 30)}"></div><div class="col"><label class="form-label">Precio (S/)</label><input class="form-control" name="precio" type="number" min="0" step="0.01" required value="${esc(e?.precio ?? 0)}"></div></div>
    <div class="form-check my-2"><input class="form-check-input" type="checkbox" name="activo" id="a" ${!e || e.activo ? 'checked' : ''}><label for="a" class="form-check-label">Visible en el catálogo</label></div><button class="btn btn-primary w-100">Guardar</button></form></div></div></div></div>`);
  $('#f').onsubmit = async (ev) => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); const body = { nombre: f.nombre, descripcion: f.descripcion, categoria: f.categoria, duracionMin: Number(f.duracionMin), precio: Number(f.precio), activo: !!f.activo };
    try { await api(e ? `/api/admin/servicios/${e.id}` : '/api/admin/servicios', { method: e ? 'PUT' : 'POST', body }); aviso('Servicio guardado.'); location.hash = '#/admin/servicios'; vAdminServicios(); } catch (x) { aviso(x.message, 'danger'); } };
}
async function vAdminEstilistas(id) {
  if (!requiere('ADMINISTRADOR')) return; const l = await api('/api/admin/estilistas'); const sel = l.find((e) => String(e.id) === id);
  vista(`<h1 class="h3">Estilistas y horarios</h1><div class="row g-3"><div class="col-lg-7"><div class="card table-responsive"><table class="table mb-0"><tr><th>Estilista</th><th>Especialidad</th><th>Estado</th><th></th></tr>
    ${l.map((e) => `<tr><td><b>${esc(e.nombre)}</b></td><td>${esc(e.especialidad)}</td><td>${estado(e.activo ? 'CONFIRMADA' : 'CANCELADA').replace(/Confirmada|Cancelada/, e.activo ? 'Activo' : 'Inactivo')}</td><td><a href="#/admin/estilistas/${e.id}">Horario</a></td></tr>`).join('')}</table></div>
    <div class="card mt-3"><div class="card-body"><h2 class="h6">Nuevo estilista</h2><form id="fe" class="row g-2"><div class="col-6"><input class="form-control" name="nombres" placeholder="Nombres" required></div><div class="col-6"><input class="form-control" name="apellidos" placeholder="Apellidos" required></div>
    <div class="col-6"><input class="form-control" name="email" type="email" placeholder="Correo" required></div><div class="col-6"><input class="form-control" name="telefono" placeholder="Teléfono" required></div><div class="col-6"><input class="form-control" name="especialidad" placeholder="Especialidad" required></div>
    <div class="col-6"><input class="form-control" name="password" type="password" minlength="8" placeholder="Contraseña inicial (mín. 8)" required></div><div class="col-12"><button class="btn btn-primary">Registrar estilista</button></div></form></div></div></div>
    <div class="col-lg-5"><div class="card"><div class="card-body">${sel ? `<h2 class="h6">Horario de ${esc(sel.nombre)}</h2><p class="small text-muted">Deje vacío el día en que no atiende.</p><form id="fh"><table class="table table-sm">${DIAS.map((d, i) => { const h = sel.horarios.find((x) => x.diaSemana === i + 1); return `<tr><td>${d}</td><td><input type="time" class="form-control form-control-sm" name="i${i}" value="${h ? esc(hora(h.horaInicio)) : ''}"></td><td><input type="time" class="form-control form-control-sm" name="f${i}" value="${h ? esc(hora(h.horaFin)) : ''}"></td></tr>`; }).join('')}</table><button class="btn btn-primary btn-sm">Guardar horario</button></form>` : '<p class="text-muted">Elige «Horario» en un estilista.</p>'}</div></div></div></div>`);
  $('#fe').onsubmit = async (ev) => { ev.preventDefault(); try { await api('/api/admin/estilistas', { method: 'POST', body: { ...Object.fromEntries(new FormData(ev.target)), horarios: [] } }); aviso('Estilista registrado. Defina su horario.'); vAdminEstilistas(); } catch (x) { aviso(x.message, 'danger'); } };
  if (sel) $('#fh').onsubmit = async (ev) => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); const hs = DIAS.map((_, i) => (f['i' + i] && f['f' + i] ? { diaSemana: i + 1, horaInicio: f['i' + i], horaFin: f['f' + i] } : null)).filter(Boolean);
    try { await api(`/api/admin/estilistas/${sel.id}/horarios`, { method: 'PUT', body: hs }); aviso('Horario guardado.'); vAdminEstilistas(id); } catch (x) { aviso(x.message, 'danger'); } };
}
async function vClientes() {
  if (!requiere('ADMINISTRADOR')) return; const c = await api('/api/admin/clientes');
  vista(`<h1 class="h3">Clientes registrados</h1><div class="card table-responsive"><table class="table mb-0"><tr><th>Cliente</th><th>Teléfono</th><th>Correo</th><th>Última visita</th><th>Citas</th></tr>${c.map((x) => `<tr><td><b>${esc(x.nombre)}</b></td><td>${esc(x.telefono)}</td><td>${esc(x.email)}</td><td>${esc(x.ultimaVisita ? String(x.ultimaVisita).slice(0, 10) : '—')}</td><td>${esc(x.totalCitas)}</td></tr>`).join('')}</table></div>`);
}
async function vReportes(desde, hasta) {
  if (!requiere('ADMINISTRADOR')) return; const h = hasta || hoyISO(); const d = desde || h.slice(0, 8) + '01'; const q = `desde=${d}&hasta=${h}`;
  const [r1, r2, r3, ing, an] = await Promise.all(['citas', 'servicios', 'ocupacion', 'ingresos', 'analisis'].map((x) => api(`/api/reportes/${x}?${q}`)));
  const k = (t, v) => `<div class="col-6 col-md-3"><div class="card kpi"><div class="card-body"><span>${t}</span><b>${v}</b></div></div></div>`;
  vista(`<h1 class="h3">Reportes y análisis</h1><form id="fr" class="d-flex gap-2 flex-wrap align-items-center mb-3 no-print">Desde <input type="date" name="d" value="${d}" class="form-control w-auto"> Hasta <input type="date" name="h" value="${h}" class="form-control w-auto"><button class="btn btn-primary btn-sm">Consultar</button>
    <button type="button" class="btn btn-outline-primary btn-sm" data-exp="xlsx">Exportar Excel</button><button type="button" class="btn btn-outline-primary btn-sm" data-exp="csv">Exportar CSV</button><button type="button" class="btn btn-outline-secondary btn-sm" onclick="print()">Imprimir / PDF</button></form>
    <div class="row g-3 mb-3">${k('Total de citas', r1.total)}${k('Cobrado', dinero(ing.totalCobrado))}${k('Ticket promedio', dinero(ing.ticketPromedio))}${k('Tasa de ausencia', an.tasaAusencia + ' %')}</div>
    <div class="row g-3"><div class="col-md-6"><div class="card"><div class="card-body"><h2 class="h6">R1 · Citas por estado</h2>${barras(r1.porEstado, Math.max(...r1.porEstado.map((x) => x.valor), 0))}</div></div></div>
    <div class="col-md-6"><div class="card"><div class="card-body"><h2 class="h6">R2 · Servicios más solicitados</h2>${barras(r2, Math.max(...r2.map((x) => x.valor), 0))}</div></div></div>
    <div class="col-md-6"><div class="card"><div class="card-body"><h2 class="h6">R3 · Ocupación por estilista</h2>${barras(r3, 100)}</div></div></div>
    <div class="col-md-6"><div class="card"><div class="card-body"><h2 class="h6">Ingresos cobrados por día</h2>${barras(ing.porDia, Math.max(...ing.porDia.map((x) => x.valor), 0))}<p class="small text-muted mb-0">Horas pico: ${esc(an.horasPico.map((x) => x.etiqueta).join(', ') || '—')} · Cancelación: ${esc(an.tasaCancelacion)} %</p></div></div></div></div>`);
  $('#fr').onsubmit = (e) => { e.preventDefault(); const f = new FormData(e.target); location.hash = `#/admin/reportes/${f.get('d')}/${f.get('h')}`; };
  document.querySelectorAll('[data-exp]').forEach((b) => (b.onclick = async () => { try { const blob = await api(`/api/reportes/exportar?${q}&formato=${b.dataset.exp}`, { blob: true }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `citas_${d}_${h}.${b.dataset.exp}`; a.click(); } catch (x) { aviso(x.message, 'danger'); } }));
}

// ---------------- Enrutador
const RUTAS = [
  [/^#\/?$/, vCatalogo], [/^#\/login$/, vLogin], [/^#\/registro$/, vRegistro],
  [/^#\/reservar\/(\d+)$/, (m) => vReservaEstilista(m[1])], [/^#\/horario\/(\d+)\/(\d+)(?:\/(\d{4}-\d{2}-\d{2}))?$/, (m) => vReservaHorario(m[1], m[2], m[3])],
  [/^#\/pagar\/(\d+)$/, (m) => vPagar(m[1])], [/^#\/mis-citas$/, vMisCitas], [/^#\/reprogramar\/(\d+)(?:\/(\d{4}-\d{2}-\d{2}))?$/, (m) => vReprogramar(m[1], m[2])],
  [/^#\/boletas$/, () => vBoletas(false)], [/^#\/notificaciones$/, vNotificaciones], [/^#\/agenda(?:\/(\d{4}-\d{2}-\d{2}))?$/, (m) => vAgenda(m[1])],
  [/^#\/admin\/panel$/, vPanel], [/^#\/admin\/citas$/, vAdminCitas], [/^#\/admin\/servicios(?:\/(\d+))?$/, (m) => vAdminServicios(m[1])], [/^#\/admin\/estilistas(?:\/(\d+))?$/, (m) => vAdminEstilistas(m[1])],
  [/^#\/admin\/clientes$/, vClientes], [/^#\/admin\/boletas$/, () => vBoletas(true)], [/^#\/admin\/reportes(?:\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2}))?$/, (m) => vReportes(m[1], m[2])]
];
async function enrutar() {
  renderNav(); const h = location.hash || '#/';
  for (const [re, fn] of RUTAS) { const m = h.match(re); if (m) { try { await fn(m); } catch (e) { vista(`<div class="alert alert-danger">${esc(e.message)}</div>`); } return; } }
  vista('<div class="alert alert-warning">Página no encontrada. <a href="#/">Ir al inicio</a></div>');
}
document.addEventListener('click', (e) => { if (e.target.dataset.accion === 'salir') { sesion.clear(); location.hash = '#/login'; enrutar(); } });
window.addEventListener('hashchange', enrutar); enrutar();
