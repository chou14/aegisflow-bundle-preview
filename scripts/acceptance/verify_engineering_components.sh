#!/usr/bin/env bash
set -euo pipefail
# verify_engineering_components.sh — 验证工程组件知识库
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

check_file() {
  local label="$1" path="$2"
  echo -n "[eng-comp] ${label} ... "
  if [ -f "$path" ]; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL (missing: $path)"
    FAIL=$((FAIL + 1))
  fi
}

check_content() {
  local label="$1" path="$2" pattern="$3"
  echo -n "[eng-comp] ${label} ... "
  if grep -qF "$pattern" "$path" 2>/dev/null; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL (pattern not found: $pattern in $path)"
    FAIL=$((FAIL + 1))
  fi
}

COMP_DIR="knowledge/engineering-components"

check_file "redis README" "$COMP_DIR/redis/README.md"
check_file "mysql README" "$COMP_DIR/mysql/README.md"
check_file "elasticsearch README" "$COMP_DIR/elasticsearch/README.md"
check_file "frontend-h5 README" "$COMP_DIR/frontend-h5/README.md"
check_file "git README" "$COMP_DIR/git/README.md"
check_file "lazy-loading README" "$COMP_DIR/lazy-loading/README.md"

# 验证种子结构完整性
for comp in redis mysql elasticsearch frontend-h5 git lazy-loading; do
  check_content "$comp: solves problem" "$COMP_DIR/$comp/README.md" "解决什么问题"
  check_content "$comp: first principles" "$COMP_DIR/$comp/README.md" "第一性原理"
  check_content "$comp: common scenarios" "$COMP_DIR/$comp/README.md" "常见使用场景"
  check_content "$comp: core mechanism" "$COMP_DIR/$comp/README.md" "核心机制"
done

# 验证 DAG
for comp in redis mysql elasticsearch frontend-h5 git lazy-loading; do
  check_content "$comp: has Mermaid DAG" "$COMP_DIR/$comp/README.md" "mermaid"
done

# 启动服务器进行 API 检查
PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do
  PORT=$((PORT + 1))
done
BASE="http://127.0.0.1:$PORT"

echo "[eng-comp] starting server on port $PORT ..."
PORT=$PORT node server.js >/dev/null 2>&1 &
SERVER_PID=$!
for i in $(seq 1 20); do
  if curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

if ! kill -0 $SERVER_PID 2>/dev/null; then
  echo "[eng-comp] server failed to start, API check will fail"
  FAIL=$((FAIL + 1))
else
  echo -n "[eng-comp] API returns components ... "
  if curl -sf "$BASE/api/personal-os/engineering-components" 2>/dev/null | grep -qF '"components"'; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL (API /api/personal-os/engineering-components)"
    FAIL=$((FAIL + 1))
  fi
fi

kill $SERVER_PID 2>/dev/null
wait $SERVER_PID 2>/dev/null || true

echo ""
echo "verify_engineering_components: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
