// Prueba de carga con k6 (https://k6.io): 20 usuarios virtuales durante 1 minuto sobre endpoints públicos.
// Uso: k6 run -e BASE=https://api-stylepro.duckdns.org scripts/carga_k6.js
import http from 'k6/http';
import { check, sleep } from 'k6';
export const options = { vus: 20, duration: '1m', thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<800'] } };
const BASE = __ENV.BASE || 'http://localhost:3000';
export default function () {
  const r1 = http.get(`${BASE}/api/servicios`); check(r1, { 'catálogo 200': (r) => r.status === 200 });
  const r2 = http.get(`${BASE}/health`); check(r2, { 'health 200': (r) => r.status === 200 });
  sleep(1);
}
