#!/usr/bin/env bash
# install-launchd-macos.sh — 安装 Codex Autopilot 为 macOS launchd 服务
# 
# 用法: bash scripts/codex-autopilot/install-launchd-macos.sh [--interval 600]

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
INTERVAL="${1:-600}"
PLIST_NAME="com.aegisflow.codex-autopilot"
PLIST_PATH="$HOME/Library/LaunchAgents/${PLIST_NAME}.plist"

cat > "$PLIST_PATH" <<PLISTEOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>${PLIST_NAME}</string>
    <key>ProgramArguments</key>
    <array>
        <string>/usr/local/bin/node</string>
        <string>${ROOT}/scripts/codex-autopilot/run-autopilot-daemon.js</string>
        <string>--interval</string>
        <string>${INTERVAL}</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>${ROOT}/runtime/codex/logs/daemon.stdout.log</string>
    <key>StandardErrorPath</key>
    <string>${ROOT}/runtime/codex/logs/daemon.stderr.log</string>
    <key>WorkingDirectory</key>
    <string>${ROOT}</string>
    <key>EnvironmentVariables</key>
    <dict>
        <key>HOME</key>
        <string>${HOME}</string>
        <key>PATH</key>
        <string>/usr/local/bin:/usr/bin:/bin:/opt/homebrew/bin</string>
    </dict>
</dict>
</plist>
PLISTEOF

echo "LaunchAgent plist written to: $PLIST_PATH"

# 加载服务
launchctl unload "$PLIST_PATH" 2>/dev/null || true
launchctl load "$PLIST_PATH"

echo "Service loaded. Check status with: launchctl list | grep ${PLIST_NAME}"
echo "Logs: $ROOT/runtime/codex/logs/daemon.stdout.log"
echo ""
echo "To uninstall:"
echo "  launchctl unload $PLIST_PATH"
echo "  rm $PLIST_PATH"
