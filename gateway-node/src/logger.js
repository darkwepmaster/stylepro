'use strict';
const pino = require('pino');
const config = require('./config');
// Logs estructurados (JSON) con nivel. Se ocultan credenciales y cookies.
module.exports = pino({
  level: config.logLevel,
  base: { servicio: 'gateway-node' },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: { paths: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-internal-key"]', 'body.password', 'body.tokenId'], censor: '[OCULTO]' }
});
