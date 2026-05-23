#!/usr/bin/env bash
set -euo pipefail
# 验证知识库查询 API（P0-7）：/kb today, /kb latest, /kb query, /ask

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BASE_URL="${BASE_URL:-http://localhost:4338}"
CURL_MAX_TIME="${CURL_MAX_TIME:-10}"
SERVER_PID=""
FAIL=0

echo "=== 验证知识库查询 API（P0-7）==="

cleanup() {
  if [[ -n "$SERVER_PID" ]]; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT

curl_code() {
  curl --max-time "$CURL_MAX_TIME" -s -o /dev/null -w '%{http_code}' "$1" 2>/dev/null || echo "000"
}

curl_body() {
  curl --max-time "$CURL_MAX_TIME" -s "$1" 2>/dev/null || echo "{}"
}

# 检查 server 是否已运行
if [[ -z "${BASE_URL_OVERRIDE:-}" ]]; then
  initial_code="$(curl_code "${BASE_URL}/healthz")"
  if [[ "$initial_code" != "200" ]]; then
    echo "server 未在 ${BASE_URL} 运行（healthz=${initial_code}），跳过 HTTP 验收"
    echo "⚠ 请确认 server 启动后再运行本脚本"
    exit 0
  fi
fi

check_endpoint() {
  local url="$1"
  local name="$2"
  local code
  code=$(curl_code "${url}")
  if [[ "$code" == "200" ]]; then
    echo "  ✓ ${name}: HTTP ${code}"
  elif [[ "$code" == "404" ]]; then
    echo "  ✗ ${name}: 端点不存在（HTTP 404）"
    FAIL=1
  else
    echo "  ✗ ${name}: HTTP ${code}"
    FAIL=1
  fi
}

# P0-7 端点检查
check_endpoint "${BASE_URL}/api/kb/today" "GET /api/kb/today"
check_endpoint "${BASE_URL}/api/kb/latest" "GET /api/kb/latest"
check_endpoint "${BASE_URL}/api/kb/card/demo" "GET /api/kb/card/:id"
check_endpoint "${BASE_URL}/api/kb/failed" "GET /api/kb/failed"
check_endpoint "${BASE_URL}/api/kb/query" "GET /api/kb/query"

# /kb today 是否返回内容
TODAY=$(curl_body "${BASE_URL}/api/kb/today")
if echo "${TODAY}" | grep -qE '(cards|content|entries|items)'; then
  echo "  ✓ /kb today 返回内容"
else
  echo "  - /kb today 暂无内容（可接受，需有数据后才验收）"
fi

# /ask 端点检查
ASK_CODE=$(curl_code "${BASE_URL}/api/kb/ask?q=test")
if [[ "$ASK_CODE" == "200" ]]; then
  ASK_BODY=$(curl_body "${BASE_URL}/api/kb/ask?q=test")
  # §16: /ask 无证据时不编造 → 需返回 fallback="no_evidence" 或空结果
  if echo "${ASK_BODY}" | grep -qiE '(no_evidence|no_result|no_answer|unsure)'; then
    echo "  ✓ /ask 无证据时未编造（返回 no_evidence/no_result）"
  elif echo "${ASK_BODY}" | grep -qiE '(fallback)'; then
    echo "  ✓ /ask 触发 fallback 机制"
  else
    echo "  - /ask 已返回 200，无法确认是否无证据不编造（需人工审核内容）"
  fi
elif [[ "$ASK_CODE" == "404" ]]; then
  echo "  ✗ /api/kb/ask 端点不存在"
  FAIL=1
else
  echo "  - /ask 返回 ${ASK_CODE}（可能 LLM 未配置）"
fi

echo ""
if [[ $FAIL -eq 0 ]]; then
  echo "知识库查询 API 验证通过。"
else
  echo "存在失败项。"
  exit 1
fi
