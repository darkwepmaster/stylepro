'use strict';
// Tabla de enrutamiento del gateway: qué ruta va a qué servicio y quién puede usarla.
// roles: null = pública · [] = cualquier usuario autenticado · [...] = solo esos roles.
const A = 'ADMINISTRADOR', E = 'ESTILISTA', C = 'CLIENTE';
const REGLAS = [
  { m: 'POST', re: /^\/api\/auth\/(login|registro)$/, target: 'java', roles: null, limite: 'auth' },
  { m: 'GET', re: /^\/api\/servicios$/, target: 'java', roles: null },
  { m: 'GET', re: /^\/api\/estilistas$/, target: 'java', roles: null },
  { m: 'GET', re: /^\/api\/estilistas\/\d+\/horarios-libres$/, target: 'java', roles: null },
  { m: '*', re: /^\/api\/citas(\/.*)?$/, target: 'java', roles: [] },
  { m: 'GET', re: /^\/api\/notificaciones\/mias$/, target: 'java', roles: [] },
  { m: '*', re: /^\/api\/agenda(\/.*)?$/, target: 'java', roles: [E, A] },
  { m: '*', re: /^\/api\/admin\/citas(\/.*)?$/, target: 'java', roles: [A] },
  { m: '*', re: /^\/api\/admin\/(servicios|estilistas|clientes|panel)(\/.*)?$/, target: 'csharp', roles: [A] },
  { m: 'GET', re: /^\/api\/reportes\/[a-z]+$/, target: 'python', roles: [A] }
];

/** Devuelve { permitir, status, target } para un método, ruta y usuario (o null). */
function evaluarAcceso(metodo, ruta, usuario) {
  const r = REGLAS.find((x) => (x.m === '*' || x.m === metodo) && x.re.test(ruta));
  if (!r) return { permitir: false, status: 404, error: 'Ruta no encontrada.' };
  if (r.roles === null) return { permitir: true, target: r.target, limite: r.limite };
  if (!usuario) return { permitir: false, status: 401, error: 'Sesión no válida o expirada.' };
  if (r.roles.length && !r.roles.includes(usuario.rol)) return { permitir: false, status: 403, error: 'No tiene permiso para realizar esta acción.' };
  return { permitir: true, target: r.target };
}
module.exports = { REGLAS, evaluarAcceso, ROLES: { A, E, C } };
