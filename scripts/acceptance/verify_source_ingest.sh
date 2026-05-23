#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
PASS=0
FAIL=0

pass() { PASS=$((PASS + 1)); echo "  PASS: $1"; }
fail() { FAIL=$((FAIL + 1)); echo "  FAIL: $1"; }

TMP_ROOT="$(mktemp -d)"
MARK="acceptance-source-$(date +%s)-$$"
SERVER_PID=""
cleanup() {
  [[ -n "$SERVER_PID" ]] && kill "$SERVER_PID" 2>/dev/null || true
  for f in knowledge/sources/source-registry.jsonl runtime/source-ingest/events/*.jsonl runtime/source-ingest/candidates/*.jsonl runtime/botops/queue/*.jsonl knowledge/inbox/channels/source-watch/*.jsonl; do
    [[ -f "$f" ]] || continue
    grep -v "$MARK" "$f" > "$f.tmp" || true
    mv "$f.tmp" "$f"
  done
  find knowledge/sources runtime/source-ingest -type f -size 0 -delete 2>/dev/null || true
  find knowledge/sources runtime/source-ingest -type d -empty -delete 2>/dev/null || true
  rm -rf "$TMP_ROOT"
}
trap cleanup EXIT

echo "=== Source Ingest 验收 ==="

if node --check packages/source-ingest/index.js >/dev/null; then pass "source-ingest 模块语法正确"; else fail "source-ingest 模块语法错误"; fi

MODULE_OUT="$(node - <<NODE
const source = require('./packages/source-ingest');
const root = '$TMP_ROOT';
source.addSource(root, { type: 'x_url', value: 'https://x.com/demo/status/1 https://github.com/oomol-lab/spinedigest', collector: 'manual', notes: '$MARK' });
const result = source.runOnce(root, { traceId: '$MARK', channelId: '$MARK' });
console.log(JSON.stringify({ count: source.listSources(root).length, queued: result.queuedGithub }));
NODE
)"
if echo "$MODULE_OUT" | grep -q '"count":1' && echo "$MODULE_OUT" | grep -q '"queued":1'; then pass "手动 X/GitHub 源可登记并入队"; else fail "source-ingest 行为异常: $MODULE_OUT"; fi

PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do PORT=$((PORT + 1)); done
BASE="http://127.0.0.1:$PORT"
PORT=$PORT node server.js >/dev/null 2>&1 &
SERVER_PID=$!
for _ in $(seq 1 20); do curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1 && break; sleep 0.5; done

ADD_BODY="$(curl -s -X POST "$BASE/api/personal-os/sources" -H 'Content-Type: application/json' \
  -d "{\"type\":\"x_account\",\"value\":\"https://x.com/GitHub_Daily/$MARK\",\"collector\":\"manual-$MARK\",\"notes\":\"official API adapter reserved $MARK\"}")"
if echo "$ADD_BODY" | grep -q '"ok":true' && echo "$ADD_BODY" | grep -q 'manual_now_official_api_ready'; then pass "信息源 API 可添加 X 账号"; else fail "信息源添加失败: $ADD_BODY"; fi

LIST_BODY="$(curl -s "$BASE/api/personal-os/sources")"
if echo "$LIST_BODY" | grep -q 'GitHub_Daily'; then pass "信息源 API 可列表读取"; else fail "信息源列表缺少新增源: $LIST_BODY"; fi

RUN_BODY="$(curl -s -X POST "$BASE/api/personal-os/sources/run-once" -H 'Content-Type: application/json' -d "{\"traceId\":\"$MARK-api\"}")"
if echo "$RUN_BODY" | grep -q '"ok":true' && echo "$RUN_BODY" | grep -q '"checked"'; then pass "保守采集器 run-once 可用"; else fail "run-once 失败: $RUN_BODY"; fi

echo "=== Source Ingest 结果：PASS=$PASS FAIL=$FAIL ==="
[[ "$FAIL" -eq 0 ]]
