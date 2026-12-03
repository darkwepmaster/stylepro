'use strict';
const nodemailer = require('nodemailer');
const config = require('./config');
const logger = require('./logger');
let transporte;
/** Envía un correo por SMTP; sin SMTP_HOST solo se registra (modo demostración). adjuntos: [{filename, content}] */
async function enviarCorreo({ a, asunto, texto, adjuntos }) {
  if (!config.smtp.host) { logger.info({ asunto }, '[CORREO simulado] sin SMTP configurado'); return { simulado: true }; }
  transporte ||= nodemailer.createTransport({ host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465, auth: { user: config.smtp.user, pass: config.smtp.pass } });
  await transporte.sendMail({ from: config.smtp.from, to: a, subject: asunto, text: texto, attachments: adjuntos });
  return { simulado: false };
}
module.exports = { enviarCorreo };
