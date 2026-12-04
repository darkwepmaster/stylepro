#!/bin/bash
# Se ejecuta solo la primera vez que se crea el volumen de MySQL.
# Crea un usuario de SOLO LECTURA para el servicio de reportes (principio de mínimo privilegio).
set -e
mysql -uroot -p"$MYSQL_ROOT_PASSWORD" <<SQL
CREATE USER IF NOT EXISTS 'stylepro_ro'@'%' IDENTIFIED BY '${DB_RO_PASSWORD}';
GRANT SELECT ON \`${DB_NAME}\`.* TO 'stylepro_ro'@'%';
FLUSH PRIVILEGES;
SQL
