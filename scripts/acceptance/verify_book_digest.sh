#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
PASS=0
FAIL=0

pass() { PASS=$((PASS + 1)); echo "  PASS: $1"; }
fail() { FAIL=$((FAIL + 1)); echo "  FAIL: $1"; }

TMP_DIR="$(mktemp -d)"
MARK="acceptance-book-$(date +%s)-$$"
SERVER_PID=""
cleanup() {
  [[ -n "$SERVER_PID" ]] && kill "$SERVER_PID" 2>/dev/null || true
  rm -f "knowledge/daily-reading/books/$(date +%Y-%m-%d)-${MARK}.md" \
    "knowledge/daily-reading/books/$(date +%Y-%m-%d)-${MARK}-upload.md" \
    "runtime/book-digest/texts/$(date +%Y-%m-%d)-${MARK}.txt" \
    "runtime/book-digest/texts/$(date +%Y-%m-%d)-${MARK}-upload.txt" 2>/dev/null || true
  rm -rf "runtime/book-digest/uploads/${MARK}-upload" 2>/dev/null || true
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

echo "=== Book Digest 验收 ==="

if node --check scripts/books/digest-pdf.js >/dev/null; then pass "digest-pdf.js 语法正确"; else fail "digest-pdf.js 语法错误"; fi

PDF="$TMP_DIR/sample.pdf"
{
  echo "%PDF-1.4"
  for i in $(seq 1 20); do
    echo "(Personal OS book digest extracts concepts, chunks, feynman explanations, counter questions, github learning workflows, and source watch evidence for acceptance testing.) Tj"
  done
  echo "%%EOF"
} > "$PDF"

OUT="$(node scripts/books/digest-pdf.js --file "$PDF" --title "$MARK" --upload-id "$MARK" 2>/dev/null || true)"
CARD_PATH="$(echo "$OUT" | node -e 'const fs=require("fs"); const raw=fs.readFileSync(0,"utf8"); try{const j=JSON.parse(raw); console.log(j.cardPath||"")}catch{process.exit(1)}' 2>/dev/null || true)"
if [[ -n "$CARD_PATH" && -f "$CARD_PATH" ]] && grep -q "费曼复述" "$CARD_PATH" && grep -q "flowchart TD" "$CARD_PATH"; then
  pass "PDF 脚本生成书籍卡片"
else
  fail "PDF 脚本未生成完整卡片: $OUT"
fi

PORT=4338
while lsof -i :$PORT >/dev/null 2>&1; do PORT=$((PORT + 1)); done
BASE="http://127.0.0.1:$PORT"
PORT=$PORT node server.js >/dev/null 2>&1 &
SERVER_PID=$!
for _ in $(seq 1 20); do curl -sf "$BASE/api/personal-os/health" >/dev/null 2>&1 && break; sleep 0.5; done

UPLOAD_ID="${MARK}-upload"
CHUNK_CODE="$(curl -s -o "$TMP_DIR/chunk.json" -w '%{http_code}' -X POST "$BASE/api/personal-os/books/upload/chunk" \
  -F "uploadId=$UPLOAD_ID" -F "index=0" -F "totalChunks=1" -F "fileName=acceptance.pdf" -F "chunk=@$PDF;type=application/pdf")"
if [[ "$CHUNK_CODE" == "200" ]] && grep -q '"complete":true' "$TMP_DIR/chunk.json"; then pass "分片上传接口可用"; else fail "分片上传失败: $CHUNK_CODE $(cat "$TMP_DIR/chunk.json")"; fi

COMPLETE_BODY="$(curl -s -X POST "$BASE/api/personal-os/books/upload/complete" -H 'Content-Type: application/json' \
  -d "{\"uploadId\":\"$UPLOAD_ID\",\"fileName\":\"acceptance.pdf\",\"totalChunks\":1,\"title\":\"$MARK Upload\"}")"
if echo "$COMPLETE_BODY" | grep -q '"ok":true' && echo "$COMPLETE_BODY" | grep -q 'knowledge/daily-reading/books'; then
  pass "上传完成接口生成书籍卡片"
else
  fail "上传完成接口失败: $COMPLETE_BODY"
fi

echo "=== Book Digest 结果：PASS=$PASS FAIL=$FAIL ==="
[[ "$FAIL" -eq 0 ]]
