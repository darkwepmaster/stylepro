#!/usr/bin/env bash
# Prepara una VM Ubuntu (22.04/24.04, ARM Ampere A1 o x86) para ejecutar StylePro con Docker.
set -euo pipefail
sudo apt-get update && sudo apt-get -y upgrade
sudo apt-get install -y ca-certificates curl git ufw cron
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
# Cortafuegos del sistema: solo SSH, HTTP y HTTPS
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw --force enable
# En Oracle Cloud las imágenes Ubuntu traen reglas iptables que bloquean 80/443: se habilitan así
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT || true
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT || true
sudo mkdir -p /var/backups/stylepro /var/log/stylepro && sudo chown -R "$USER" /var/backups/stylepro /var/log/stylepro
echo "Listo. Cierre sesión y vuelva a entrar para usar docker sin sudo. Recuerde abrir 80 y 443 en la Security List de la VCN de Oracle."
