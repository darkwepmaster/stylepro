'use strict';
const fs = require('fs');
const mysql = require('mysql2/promise');
const config = require('./config');
const logger = require('./logger');

let pool;
function getPool() {
  if (!pool) {
    const c = config.db;
    pool = mysql.createPool({
      host: c.host, port: c.port, user: c.user, password: c.password, database: c.database,
      waitForConnections: true, connectionLimit: 10, timezone: 'Z', decimalNumbers: true,
      ssl: c.ssl ? (c.sslCa ? { ca: fs.readFileSync(c.sslCa) } : { rejectUnauthorized: true }) : undefined
    });
  }
  return pool;
}

const DDL = [
  `CREATE TABLE IF NOT EXISTS pago (
     id BIGINT AUTO_INCREMENT PRIMARY KEY, id_cita BIGINT NOT NULL, id_cliente BIGINT NOT NULL,
     monto DECIMAL(9,2) NOT NULL, moneda CHAR(3) NOT NULL DEFAULT 'PEN', pasarela VARCHAR(20) NOT NULL DEFAULT 'CULQI',
     id_cargo_externo VARCHAR(80) NULL, estado ENUM('PENDIENTE','PAGADO','FALLIDO','REEMBOLSADO') NOT NULL,
     mensaje VARCHAR(255) NULL, fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     UNIQUE KEY uq_pago_cargo (id_cargo_externo), KEY ix_pago_cita (id_cita), KEY ix_pago_cliente (id_cliente)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS correlativo (serie CHAR(4) PRIMARY KEY, ultimo INT NOT NULL DEFAULT 0) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS boleta (
     id BIGINT AUTO_INCREMENT PRIMARY KEY, id_pago BIGINT NOT NULL, serie CHAR(4) NOT NULL, correlativo INT NOT NULL,
     cliente_nombre VARCHAR(160) NOT NULL, cliente_doc VARCHAR(15) NULL, cliente_correo VARCHAR(120) NULL,
     descripcion VARCHAR(300) NOT NULL, op_gravada DECIMAL(9,2) NOT NULL, igv DECIMAL(9,2) NOT NULL, total DECIMAL(9,2) NOT NULL,
     id_cita BIGINT NOT NULL, id_cliente BIGINT NOT NULL, fecha_emision DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     UNIQUE KEY uq_boleta_pago (id_pago), UNIQUE KEY uq_boleta_numero (serie, correlativo), KEY ix_boleta_cliente (id_cliente)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
];

/** Crea las tablas propias del gateway (pagos y boletas) y reintenta mientras la base de datos termina de iniciar. */
async function initSchema(intentos = 15) {
  for (let i = 1; i <= intentos; i++) {
    try {
      for (const sql of DDL) await getPool().query(sql);
      logger.info('Esquema de pagos y boletas verificado');
      return;
    } catch (e) {
      logger.warn({ intento: i, err: e.code || e.message }, 'Base de datos no disponible; reintentando');
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
  throw new Error('No se pudo conectar con la base de datos');
}
async function ping() { await getPool().query('SELECT 1'); }
module.exports = { getPool, initSchema, ping, DDL };
