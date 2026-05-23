#!/usr/bin/env bash
# install-systemd-linux.sh — 安装 Codex Autopilot 为 Linux systemd 服务
# 
# 用法: sudo bash scripts/codex-autopilot/install-systemd-linux.sh [--interval 600]

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
INTERVAL="${1:-600}"
SERVICE_NAME="codex-autopilot"
SERVICE_PATH="/etc/systemd/system/${SERVICE_NAME}.service"
USER="${SUDO_USER:-$USER}"

if [ "$(id -u)" != "0" ]; then
  echo "需要 sudo 权限安装 systemd 服务"
  exit 1
fi

cat > "$SERVICE_PATH" <<SERVICEEOF
[Unit]
Description=Codex Quota-Aware Autopilot Daemon
After=network.target

[Service]
Type=simple
User=${USER}
WorkingDirectory=${ROOT}
ExecStart=/usr/bin/node ${ROOT}/scripts/codex-autopilot/run-autopilot-daemon.js --interval ${INTERVAL}
Restart=on-failure
RestartSec=30
StandardOutput=append:${ROOT}/runtime/codex/logs/daemon.stdout.log
StandardError=append:${ROOT}/runtime/codex/logs/daemon.stderr.log
Environment=HOME=${HOME}
Environment=PATH=/usr/local/bin:/usr/bin:/bin

[Install]
WantedBy=multi-user.target
SERVICEEOF

systemctl daemon-reload
systemctl enable "$SERVICE_NAME"
systemctl start "$SERVICE_NAME"

echo "Systemd service installed and started: $SERVICE_NAME"
echo "Check status: systemctl status $SERVICE_NAME"
echo "Logs: journalctl -u $SERVICE_NAME -f"
echo ""
echo "To uninstall:"
echo "  sudo systemctl stop $SERVICE_NAME"
echo "  sudo systemctl disable $SERVICE_NAME"
echo "  sudo rm $SERVICE_PATH"
