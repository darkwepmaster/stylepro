'use strict';
const PDFDocument = require('pdfkit');
const config = require('./config');

const dinero = (n) => 'S/ ' + Number(n).toFixed(2);
/** El precio de los servicios incluye IGV: se separa la base imponible (operación gravada) del impuesto. */
function calcularIGV(total, tasa = config.empresa.igv) {
  const t = Math.round(Number(total) * 100);
  const base = Math.round(t / (1 + tasa));
  return { opGravada: base / 100, igv: (t - base) / 100, total: t / 100 };
}
const numeroBoleta = (serie, correlativo) => `${serie}-${String(correlativo).padStart(8, '0')}`;

/** Emite la boleta dentro de la transacción del pago: reserva el correlativo y guarda los importes. */
async function emitirBoleta(conn, { idPago, idCita, idCliente, nombre, documento, correo, descripcion, total }) {
  const serie = config.empresa.serie;
  await conn.query('INSERT INTO correlativo (serie, ultimo) VALUES (?, 0) ON DUPLICATE KEY UPDATE serie = serie', [serie]);
  await conn.query('UPDATE correlativo SET ultimo = LAST_INSERT_ID(ultimo + 1) WHERE serie = ?', [serie]);
  const [[{ n }]] = await conn.query('SELECT LAST_INSERT_ID() AS n');
  const { opGravada, igv, total: tot } = calcularIGV(total);
  const [r] = await conn.query(
    `INSERT INTO boleta (id_pago, serie, correlativo, cliente_nombre, cliente_doc, cliente_correo, descripcion, op_gravada, igv, total, id_cita, id_cliente)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [idPago, serie, n, nombre, documento || null, correo || null, descripcion, opGravada, igv, tot, idCita, idCliente]);
  return { id: r.insertId, serie, correlativo: n, numero: numeroBoleta(serie, n), opGravada, igv, total: tot };
}

/** Genera el PDF de la boleta (A5 vertical). Devuelve un Buffer. */
function generarPdf(b) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A5', margin: 36, info: { Title: `Boleta ${b.serie}-${b.correlativo}`, Author: config.empresa.nombre } });
    const partes = [];
    doc.on('data', (d) => partes.push(d)); doc.on('end', () => resolve(Buffer.concat(partes))); doc.on('error', reject);
    const e = config.empresa;
    doc.fillColor('#7B2D48').fontSize(20).text(e.nombre, { align: 'left' });
    doc.fillColor('#333').fontSize(8).text(e.razonSocial).text(`RUC: ${e.ruc}`).text(e.direccion).moveDown(0.8);
    doc.fillColor('#000').fontSize(12).text('BOLETA DE VENTA', { align: 'center' }).fontSize(11).text(numeroBoleta(b.serie, b.correlativo), { align: 'center' }).moveDown(0.8);
    doc.fontSize(9);
    doc.text(`Fecha de emisión: ${new Date(b.fecha_emision || Date.now()).toLocaleString('es-PE', { timeZone: 'America/Lima' })}`);
    doc.text(`Cliente: ${b.cliente_nombre}`);
    doc.text(`Documento: ${b.cliente_doc || '—'}`).text(`Correo: ${b.cliente_correo || '—'}`).moveDown(0.6);
    doc.moveTo(36, doc.y).lineTo(doc.page.width - 36, doc.y).strokeColor('#999').stroke().moveDown(0.4);
    doc.fontSize(9).text('Descripción', 36, doc.y, { continued: true }).text('Importe', { align: 'right' });
    doc.moveDown(0.3).text(b.descripcion, 36, doc.y, { width: doc.page.width - 150, continued: true }).text(dinero(b.total), { align: 'right' });
    doc.moveDown(1).moveTo(36, doc.y).lineTo(doc.page.width - 36, doc.y).stroke().moveDown(0.5);
    doc.text(`Op. gravada: ${dinero(b.op_gravada ?? b.opGravada)}`, { align: 'right' });
    doc.text(`IGV (${Math.round(e.igv * 100)}%): ${dinero(b.igv)}`, { align: 'right' });
    doc.fontSize(12).fillColor('#7B2D48').text(`TOTAL: ${dinero(b.total)}`, { align: 'right' }).moveDown(1);
    doc.fillColor('#555').fontSize(7).text('Pago procesado con tarjeta/Yape a través de Culqi. Comprobante generado por el sistema StylePro. Para tener validez tributaria ante SUNAT debe emitirse mediante un OSE/PSE autorizado (ver docs/PLAN_DESPLIEGUE.md).', { align: 'center' });
    doc.end();
  });
}
module.exports = { calcularIGV, numeroBoleta, emitirBoleta, generarPdf };
