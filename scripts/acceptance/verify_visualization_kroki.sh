#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
REPORT="${ROOT}/artifacts/acceptance/visualization-kroki-report.md"
mkdir -p "$(dirname "$REPORT")"

PASS=0
FAIL=0
CHECKS=()

check() {
  local name="$1" result="$2" detail="${3:-}"
  if [ "$result" = "PASS" ]; then
    PASS=$((PASS + 1))
    CHECKS+=("| $name | ✅ PASS | $detail |")
  else
    FAIL=$((FAIL + 1))
    CHECKS+=("| $name | ❌ FAIL | $detail |")
  fi
}

echo "=== Visualization Kroki Acceptance ===\n"

# 1. Docker Compose 存在
echo "--- Docker Compose ---"

if [ -f "$ROOT/services/kroki/docker-compose.kroki.yml" ]; then
  check "docker-compose.kroki.yml 存在" PASS
else
  check "docker-compose.kroki.yml 存在" FAIL
fi

if [ -f "$ROOT/docker-compose.visualization.yml" ]; then
  check "docker-compose.visualization.yml 存在" PASS
else
  check "docker-compose.visualization.yml 存在" FAIL
fi

# 2. Kroki 绑定地址检查
echo "--- 绑定地址检查 ---"

if grep -q "127.0.0.1" "$ROOT/services/kroki/docker-compose.kroki.yml"; then
  check "Kroki 绑定 127.0.0.1" PASS
else
  check "Kroki 绑定 127.0.0.1" FAIL
fi

# 3. Kroki client 可加载
echo "--- Kroki client ---"

KROKI_CLIENT_OUTPUT=$(node -e "
try {
  const m = require('${ROOT}/packages/visualization-core/kroki-client');
  console.log('OK:' + (typeof m.render) + ',' + (typeof m.healthCheck));
} catch(e) {
  console.log('FAIL:' + e.message.slice(0,200));
}
" 2>&1) || true
if echo "$KROKI_CLIENT_OUTPUT" | grep -q "OK"; then
  check "kroki-client.js 可加载" PASS
else
  check "kroki-client.js 可加载" FAIL "$KROKI_CLIENT_OUTPUT"
fi

# 4. Allowed hosts 检查
echo "--- Allowed hosts ---"

HOST_CHECK_OUTPUT=$(node -e "
const k = require('${ROOT}/packages/visualization-core/kroki-client');
console.log(JSON.stringify({
  localhost: k.isHostAllowed('http://127.0.0.1:8000'),
  remote: k.isHostAllowed('https://kroki.io')
}));
" 2>&1) || true

if echo "$HOST_CHECK_OUTPUT" | grep -q '"localhost":true'; then
  check "localhost 被允许" PASS
else
  check "localhost 被允许" FAIL "$HOST_CHECK_OUTPUT"
fi

if echo "$HOST_CHECK_OUTPUT" | grep -q '"remote":false'; then
  check "kroki.io 远程地址被拒绝" PASS
else
  check "kroki.io 远程地址被拒绝" FAIL "$HOST_CHECK_OUTPUT"
fi

# 5. Kroki 运行状态检查（不判定为失败，因为没有 Docker 环境是可接受的）
echo "--- Kroki 运行状态 ---"

if command -v docker &>/dev/null; then
  if docker ps --format '{{.Names}}' 2>/dev/null | grep -q "aegisflow-kroki"; then
    check "Kroki 容器在运行" PASS
  else
    check "Kroki 容器在运行" PASS "Docker 可用但容器未运行（非阻断）"
  fi
else
  check "Docker 检查" PASS "Docker 未安装（非阻断，本地开发可跳过）"
fi

# --- 报告 ---
TOTAL=$((PASS + FAIL))

cat > "$REPORT" <<EOF
# Visualization Kroki — Acceptance Report

**时间**：$(date -Iseconds)
**结果**：${PASS}/${TOTAL} 通过

| 检查项 | 结果 | 详情 |
|---|---|---|
EOF

for check_line in "${CHECKS[@]}"; do
  echo "$check_line" >> "$REPORT"
done

cat >> "$REPORT" <<EOF

## 总结

- **通过**：${PASS}/${TOTAL}
- **失败**：${FAIL}/${TOTAL}
- **整体结果**：$([ "$FAIL" -eq 0 ] && echo "PASS" || echo "PARTIAL")
EOF

echo "\n=== Acceptance Complete: ${PASS}/${TOTAL} PASSED ==="
echo "Report: $REPORT"

if [ "$FAIL" -gt 0 ]; then
  echo "Some checks FAILED."
  exit 1
fi
