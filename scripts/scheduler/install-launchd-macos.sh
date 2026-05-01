#!/usr/bin/env bash
set -euo pipefail

# macOS launchd 安装脚本
# 安装后 Personal OS 每日定时运行

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PLIST_NAME="com.aegisflow.personal-os-daily"
PLIST_PATH="$HOME/Library/LaunchAgents/${PLIST_NAME}.plist"

cat > "$PLIST_PATH" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>${PLIST_NAME}</string>
    <key>ProgramArguments</key>
    <array>
        <string>/usr/local/bin/node</string>
        <string>${ROOT}/scripts/scheduler/run-once.js</string>
    </array>
    <key>StartCalendarInterval</key>
    <dict>
        <key>Hour</key>
        <integer>9</integer>
        <key>Minute</key>
        <integer>0</integer>
    </dict>
    <key>StandardOutPath</key>
    <string>${ROOT}/runtime/logs/scheduler/launchd-stdout.log</string>
    <key>StandardErrorPath</key>
    <string>${ROOT}/runtime/logs/scheduler/launchd-stderr.log</string>
    <key>RunAtLoad</key>
    <false/>
</dict>
</plist>
PLIST

echo "已创建 launchd plist: $PLIST_PATH"
echo ""
echo "启用方式:"
echo "  launchctl load $PLIST_PATH"
echo ""
echo "检查状态:"
echo "  launchctl list | grep ${PLIST_NAME}"
echo ""
echo "手动触发一次:"
echo "  launchctl start ${PLIST_NAME}"
echo ""
echo "卸载:"
echo "  launchctl unload $PLIST_PATH"
