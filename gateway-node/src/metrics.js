'use strict';
const client = require('prom-client');
client.collectDefaultMetrics({ labels: { servicio: 'gateway-node' } });
const duracion = new client.Histogram({ name: 'http_request_duration_seconds', help: 'Latencia HTTP del gateway', labelNames: ['method', 'route', 'status'], buckets: [0.05, 0.1, 0.3, 0.5, 1, 2, 5] });
const pagos = new client.Counter({ name: 'stylepro_pagos_total', help: 'Pagos procesados por estado', labelNames: ['estado'] });
const whatsapp = new client.Counter({ name: 'stylepro_notificaciones_total', help: 'Notificaciones despachadas', labelNames: ['canal', 'resultado'] });
module.exports = { client, duracion, pagos, whatsapp };
