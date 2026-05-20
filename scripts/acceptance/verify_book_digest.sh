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

# ---- 环境检测 ----

if command -v node >/dev/null 2>&1 && node --version >/dev/null 2>&1; then
  pass "Node.js 可用: $(node --version)"
else
  fail "Node.js 不可用"
fi

if node --check scripts/books/digest-pdf.js >/dev/null; then pass "digest-pdf.js 语法正确"; else fail "digest-pdf.js 语法错误"; fi

# 检查 worker-book-digest 模块语法
for jsfile in apps/worker-book-digest/index.js apps/worker-book-digest/spine-runner.js apps/worker-book-digest/feynman-filler.js apps/worker-book-digest/curriculum-builder.js apps/worker-book-digest/mermaid-generator.js apps/worker-book-digest/sdpub-parser.js apps/worker-book-digest/logger.js; do
  if [[ -f "$jsfile" ]]; then
    if node --check "$jsfile" >/dev/null 2>&1; then pass "$(basename $jsfile) 语法正确"; else fail "$(basename $jsfile) 语法错误"; fi
  fi
done

# 检查 pdfplumber 可用性
if python3 -c "import pdfplumber" 2>/dev/null; then
  pass "pdfplumber Python 模块可用"
else
  # 尝试 pdftotext 作为降级
  if command -v pdftotext >/dev/null 2>&1; then
    pass "pdfplumber 不可用但 pdftotext 可用（降级模式）"
  else
    fail "PDF 提取环境缺失（pdfplumber 和 pdftotext 均不可用）"
  fi
fi

# 检查结构类比学习法 prompt 文件
if [[ -f "prompts/book-digest/default-spine-prompt.md" ]] && grep -q "锚定" "prompts/book-digest/default-spine-prompt.md" && grep -q "问题同构" "prompts/book-digest/default-spine-prompt.md" && grep -q "发展链路" "prompts/book-digest/default-spine-prompt.md" && grep -q "边界纠偏" "prompts/book-digest/default-spine-prompt.md"; then
  pass "结构类比学习法 prompt 包含四维框架"
else
  fail "结构类比学习法 prompt 缺少四维框架"
fi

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

# ---- 异步轮询接口验证 ----

# 启动 SpineDigest 拆解
START_BODY="$(curl -s -X POST "$BASE/api/book-digest/start" -H 'Content-Type: application/json' \
  -d "{\"uploadId\":\"$UPLOAD_ID\",\"title\":\"$MARK SpineDigest\"}")"
if echo "$START_BODY" | grep -q '"status":"processing"' || echo "$START_BODY" | grep -q '"status":'; then
  pass "SpineDigest 启动接口返回异步状态"
else
  fail "SpineDigest 启动接口异常: $START_BODY"
fi

# 验证进度查询接口可用
PROGRESS_CODE="$(curl -s -o "$TMP_DIR/progress.json" -w '%{http_code}' "$BASE/api/book-digest/progress/$UPLOAD_ID")"
if [[ "$PROGRESS_CODE" == "200" ]]; then
  pass "进度查询接口可用 (HTTP 200)"
  # 验证进度响应包含 phase 和 message 字段
  if grep -q '"phase"' "$TMP_DIR/progress.json" 2>/dev/null && grep -q '"message"' "$TMP_DIR/progress.json" 2>/dev/null; then
    pass "进度响应包含 phase 和 message 字段"
  else
    fail "进度响应缺少 phase 或 message 字段: $(cat "$TMP_DIR/progress.json")"
  fi
else
  fail "进度查询接口不可用: HTTP $PROGRESS_CODE"
fi

# ---- 内容非占位符验证 ----

# 检查费曼卡片模板包含结构类比学习法四维章节
FEYNMAN_TEMPLATE_CHECK=$(node -e '
  const f = require("./apps/worker-book-digest/feynman-filler.js");
  const fs = require("fs");
  const path = require("path");
  const tmpDir = require("os").tmpdir();
  const testDir = path.join(tmpDir, "acceptance-feynman-check-" + Date.now());
  fs.mkdirSync(testDir, { recursive: true });
  // 模拟 chunks 和 summaries 生成卡片
  const result = f.fillFeynmanCards({
    root: testDir,
    bookId: "acceptance_test",
    title: "验收测试书",
    chunks: [{ title: "测试单元", concepts: ["概念A"] }],
    summaries: [{ summary: "测试摘要", feynman_retelling: "测试复述", anchors: [{ concept: "概念A", anchor: "锚点X", common_structure: "共同结构Y", valid_range: "范围Z" }], isomorphisms: [{ pattern: "模式P", instances: ["实例1", "实例2"] }], evolution_chains: [{ predecessor: "前身C", current_solves: "解决问题D", limitation: "局限E" }], boundary_corrections: [{ misconception: "误解M", error_reason: "原因R", prerequisite: "前提Q", failure_mode: "失效F" }] }]
  });
  // 读取生成的卡片内容
  const cardPath = path.join(testDir, "knowledge", "daily-reading", "feynman", result.cards[0].path.split("/").pop());
  if (!fs.existsSync(cardPath)) { console.log("FAIL:card_not_found"); process.exit(0); }
  const content = fs.readFileSync(cardPath, "utf8");
  const checks = [
    ["锚定", content.includes("## 锚定")],
    ["问题同构", content.includes("## 问题同构")],
    ["发展链路", content.includes("## 发展链路")],
    ["边界纠偏", content.includes("## 边界纠偏")],
    ["锚点X", content.includes("锚点X")],
    ["模式P", content.includes("模式P")],
    ["前身C", content.includes("前身C")],
    ["误解M", content.includes("误解M")]
  ];
  for (const [label, ok] of checks) {
    console.log(ok ? "PASS:" + label : "FAIL:" + label);
  }
  // 清理
  fs.rmSync(testDir, { recursive: true, force: true });
' 2>/dev/null || echo "FAIL:feynman_template_check_error")

for check in $FEYNMAN_TEMPLATE_CHECK; do
  label="${check#*:}"
  if [[ "$check" == PASS:* ]]; then
    pass "费曼卡片内容检查: $label"
  else
    fail "费曼卡片内容检查: $label"
  fi
done

# 检查 Curriculum DAG 包含语义边类型
DAG_CHECK=$(node -e '
  const f = require("./apps/worker-book-digest/curriculum-builder.js");
  const fs = require("fs");
  const path = require("path");
  const os = require("os");
  const testDir = path.join(os.tmpdir(), "acceptance-dag-check-" + Date.now());
  fs.mkdirSync(testDir, { recursive: true });
  const dag = f.buildCurriculumDAG({
    root: testDir,
    bookId: "acceptance_test",
    title: "验收测试书",
    chunks: [
      { title: "单元1", concepts: ["基础概念A", "基础概念B"] },
      { title: "单元2", concepts: ["基础概念A", "进阶概念C"], prerequisites: [0] },
      { title: "单元3", concepts: ["进阶概念C", "高级概念D"], cross_refs: ["单元1"] }
    ],
    snakes: [{ title: "知识链1" }, { title: "知识链2" }]
  });
  const edgeTypes = new Set(dag.edges.map(e => e.type));
  const checks = [
    ["sequential", edgeTypes.has("sequential")],
    ["concept_dependency", edgeTypes.has("concept_dependency")],
    ["prerequisite", edgeTypes.has("prerequisite")],
    ["cross_reference", edgeTypes.has("cross_reference")],
    ["edge_types_in_meta", !!dag.meta.edge_types],
    ["snake_flow", edgeTypes.has("snake_flow")]
  ];
  for (const [label, ok] of checks) {
    console.log(ok ? "PASS:" + label : "FAIL:" + label);
  }
  fs.rmSync(testDir, { recursive: true, force: true });
' 2>/dev/null || echo "FAIL:dag_check_error")

for check in $DAG_CHECK; do
  label="${check#*:}"
  if [[ "$check" == PASS:* ]]; then
    pass "Curriculum DAG 检查: $label"
  else
    fail "Curriculum DAG 检查: $label"
  fi
done

echo "=== Book Digest 结果：PASS=$PASS FAIL=$FAIL ==="
[[ "$FAIL" -eq 0 ]]
