#!/usr/bin/env bash
# ==============================================================================
# Linux Node Exporter Setup Script (Ubuntu / Debian / RHEL / AWS EC2)
# Installs Prometheus node_exporter as a systemd service on port 9100.
# ==============================================================================
set -euo pipefail

VERSION="1.8.2"
ARCH="amd64"
USER_NAME="node_exporter"

echo "[1/5] Creating system user ${USER_NAME}..."
if ! id -u "${USER_NAME}" >/dev/null 2>&1; then
  sudo useradd --no-create-home --shell /bin/false "${USER_NAME}"
fi

echo "[2/5] Downloading node_exporter v${VERSION}..."
cd /tmp
curl -fsSLO "https://github.com/prometheus/node_exporter/releases/download/v${VERSION}/node_exporter-${VERSION}.linux-${ARCH}.tar.gz"
tar -xzf "node_exporter-${VERSION}.linux-${ARCH}.tar.gz"
sudo cp "node_exporter-${VERSION}.linux-${ARCH}/node_exporter" /usr/local/bin/
sudo chown "${USER_NAME}:${USER_NAME}" /usr/local/bin/node_exporter
rm -rf "node_exporter-${VERSION}.linux-${ARCH}"*

echo "[3/5] Creating systemd unit..."
sudo tee /etc/systemd/system/node_exporter.service >/dev/null <<'EOF'
[Unit]
Description=Prometheus Node Exporter
Wants=network-online.target
After=network-online.target

[Service]
User=node_exporter
Group=node_exporter
Type=simple
ExecStart=/usr/local/bin/node_exporter --web.listen-address=:9100
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

echo "[4/5] Enabling and starting node_exporter..."
sudo systemctl daemon-reload
sudo systemctl enable --now node_exporter

echo "[5/5] Verifying metrics endpoint..."
curl -fsS http://localhost:9100/metrics | head -n 10
echo "SUCCESS: node_exporter is active on port 9100."
