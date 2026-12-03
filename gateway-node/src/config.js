'use strict';
// Toda la configuración sale de variables de entorno (nunca se escriben claves en el código).
const env = process.env;
const bool = (v, d = false) => (v === undefined ? d : ['1', 'true', 'yes'].includes(String(v).toLowerCase()));

const config = {
  port: Number(env.PORT || 3000),
  corsOrigins: (env.CORS_ORIGINS || 'http://localhost:5500,http://localhost:3000').split(',').map((s) => s.trim()).filter(Boolean),
  jwtSecret: env.JWT_SECRET || 'cambiar-esta-clave-secreta-de-32-bytes-minimo-123456',
  internalKey: env.INTERNAL_KEY || 'cambiar-clave-interna-32-caracteres-min',
  upstream: {
    java: env.JAVA_URL || 'http://localhost:8080',
    python: env.PYTHON_URL || 'http://localhost:8000',
    csharp: env.CSHARP_URL || 'http://localhost:5000'
  },
  db: {
    host: env.DB_HOST || 'localhost', port: Number(env.DB_PORT || 3306), user: env.DB_USER || 'stylepro',
    password: env.DB_PASSWORD || '', database: env.DB_NAME || 'stylepro',
    ssl: bool(env.DB_SSL), sslCa: env.DB_SSL_CA || ''
  },
  culqi: {
    mode: env.CULQI_MODE || 'mock', // mock = simulado (demo) | culqi = API real
    publicKey: env.CULQI_PUBLIC_KEY || '', secretKey: env.CULQI_SECRET_KEY || '',
    apiUrl: env.CULQI_API_URL || 'https://api.culqi.com/v2', webhookSecret: env.CULQI_WEBHOOK_SECRET || ''
  },
  whatsapp: {
    mode: env.WHATSAPP_MODE || 'mock', // mock | cloud (WhatsApp Business Cloud API de Meta)
    token: env.WHATSAPP_TOKEN || '', phoneId: env.WHATSAPP_PHONE_ID || '', apiVersion: env.WHATSAPP_API_VERSION || 'v21.0',
    template: env.WHATSAPP_TEMPLATE || 'stylepro_aviso', language: env.WHATSAPP_LANG || 'es'
  },
  smtp: { host: env.SMTP_HOST || '', port: Number(env.SMTP_PORT || 587), user: env.SMTP_USER || '', pass: env.SMTP_PASS || '', from: env.SMTP_FROM || 'StylePro <citas@stylepro.pe>' },
  empresa: {
    nombre: env.EMPRESA_NOMBRE || 'StylePro', razonSocial: env.EMPRESA_RAZON || 'StylePro (completar razón social)',
    ruc: env.EMPRESA_RUC || '00000000000', direccion: env.EMPRESA_DIRECCION || 'Dirección por definir', serie: env.BOLETA_SERIE || 'B001', igv: Number(env.IGV || 0.18)
  },
  worker: { habilitado: bool(env.WORKER_ENABLED, true), cron: env.WORKER_CRON || '* * * * *' },
  logLevel: env.LOG_LEVEL || 'info'
};
module.exports = config;
