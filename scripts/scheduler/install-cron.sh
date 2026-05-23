#!/usr/bin/env bash
set -euo pipefail

# Linux cron 安装脚本
# 安装后 Personal OS 每日定时运行

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
NODE_BIN="$(which node || echo '/usr/local/bin/node')"
CRON_JOB="0 9 * * * cd ${ROOT} && ${NODE_BIN} scripts/scheduler/run-once.js >> ${ROOT}/runtime/logs/scheduler/cron.log 2>&1"

CRONTAB_TEMP="$(mktemp)"
crontab -l 2>/dev/null > "$CRONTAB_TEMP" || true

if grep -q "scripts/scheduler/run-once.js" "$CRONTAB_TEMP"; then
  echo "cron 任务已存在，正在替换..."
  sed -i'.bak' '/scripts\/scheduler\/run-once\.js/d' "$CRONTAB_TEMP"
fi

echo "$CRON_JOB" >> "$CRONTAB_TEMP"
crontab "$CRONTAB_TEMP"
rm -f "$CRONTAB_TEMP"

echo "已安装 cron 任务:"
echo "  $CRON_JOB"
echo ""
echo "检查当前 crontab:"
echo "  crontab -l"
