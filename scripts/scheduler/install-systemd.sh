#!/usr/bin/env bash
set -euo pipefail

# Linux systemd timer 安装脚本
# 使用 systemd timer 实现每日定时运行

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
NODE_BIN="$(which node || echo '/usr/local/bin/node')"
SERVICE_NAME="aegisflow-personal-os"

SERVICE_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
TIMER_FILE="/etc/systemd/system/${SERVICE_NAME}.timer"

echo "需要 sudo 权限来创建 systemd 文件..."

sudo tee "$SERVICE_FILE" > /dev/null <<EOF
[Unit]
Description=AegisFlow Personal OS Daily Runner

[Service]
Type=oneshot
ExecStart=${NODE_BIN} ${ROOT}/scripts/scheduler/run-once.js
WorkingDirectory=${ROOT}
StandardOutput=append:${ROOT}/runtime/logs/scheduler/systemd-stdout.log
StandardError=append:${ROOT}/runtime/logs/scheduler/systemd-stderr.log

[Install]
WantedBy=multi-user.target
EOF

sudo tee "$TIMER_FILE" > /dev/null <<EOF
[Unit]
Description=AegisFlow Personal OS Daily Timer

[Timer]
OnCalendar=daily
Persistent=true

[Install]
WantedBy=timers.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable "${SERVICE_NAME}.timer"
sudo systemctl start "${SERVICE_NAME}.timer"

echo "已安装 systemd timer:"
echo "  服务: ${SERVICE_FILE}"
echo "  定时: ${TIMER_FILE}"
echo ""
echo "检查状态:"
echo "  systemctl status ${SERVICE_NAME}.timer"
echo ""
echo "手动执行:"
echo "  sudo systemctl start ${SERVICE_NAME}"
