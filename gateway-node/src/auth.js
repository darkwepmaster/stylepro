'use strict';
const jwt = require('jsonwebtoken');
const config = require('./config');

/** Rol -> permisos. El token lo emite el servicio Java (HS256); aquí solo se valida. */
function verificarToken(token) {
  const p = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  return { id: Number(p.id), rol: p.rol, email: p.sub };
}
function usuarioDe(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return null;
  try { return verificarToken(h.slice(7)); } catch { return null; }
}
/** Middleware: exige sesión válida y, opcionalmente, uno de los roles indicados. */
function exigir(...roles) {
  return (req, res, next) => {
    const u = usuarioDe(req);
    if (!u) return res.status(401).json({ error: 'Sesión no válida o expirada.' });
    if (roles.length && !roles.includes(u.rol)) return res.status(403).json({ error: 'No tiene permiso para realizar esta acción.' });
    req.user = u;
    next();
  };
}
module.exports = { verificarToken, usuarioDe, exigir };
