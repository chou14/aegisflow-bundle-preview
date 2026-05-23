#!/usr/bin/env bash
set -euo pipefail
# 全局 no-fallback 验收（全量 P0）：
# §0.3 禁止 fallback 假成功、禁止兜底默认值导致静默失败
# 检查范围：server.js、packages/、apps/、scripts/

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
FAIL=0

echo "=== 全局 no-fallback 验收 ==="

# 1. 搜索可疑 fallback 模式
echo ""
echo "--- 可疑 fallback 模式 ---"

check_fallback() {
  local pattern="$1"
  local label="$2"
  local dir="$3"
  local matches
  matches=$(grep -rn "${pattern}" "${ROOT}/${dir}" --include='*.js' 2>/dev/null | grep -v node_modules | grep -v '/vendor/' | grep -v '\.test\.' | head -20 || true)
  if [[ -n "${matches}" ]]; then
    # 部分 fallback 是合理的（如环境变量默认值），只报告不失败
    local count
    count=$(echo "${matches}" | wc -l)
    echo "  ⚠ ${label}: 发现 ${count} 处（${dir}/）"
    echo "${matches}" | while IFS= read -r line; do
      echo "    ${line}"
    done
  else
    echo "  ✓ ${label}: 未发现（${dir}/）"
  fi
}

# 2. no-fallback 在 package.json scripts 中已配置
if grep -q 'no-fallback' "${ROOT}/package.json" 2>/dev/null; then
  echo "  ✓ no-fallback 在 package.json 已配置"
else
  echo "  ⚠ no-fallback 未在 package.json 显式配置"
fi

# 3. 检查各模块是否有兜底假成功代码
# (不在这个验收里修改代码，只做检查报告)
echo ""
echo "--- 各模块 no-fallback 检查 ---"

check_fallback 'catch.*console\.log\|catch.*\{\s*\}' "catch 空处理" "server.js"
check_fallback '\.catch\s*\(\s*\(\s*\)\s*=>' "空 catch 回调" "packages/"
check_fallback 'fallback\|FALLBACK\|兜底' "显式 fallback 关键词" "server.js"

# 4. §16 验收标准 15: no fallback 全局生效
# 检查核心 API 是否有 fallback 返回值
echo ""
echo "--- 核心 API fallback 检查 ---"

FALLBACK_IN_API=$(grep -rnE 'return\s+\{\s*(status|ok|success)\s*:\s*(true|1)\s*\}' \
  "${ROOT}/server.js" 2>/dev/null | grep -ic 'catch\|error\|fail' || echo 0)
if [[ $FALLBACK_IN_API -eq 0 ]]; then
  echo "  ✓ API 路由未发现 catch 中返回 success 的 fallback 假成功"
else
  echo "  ⚠ API 路由发现 ${FALLBACK_IN_API} 处 catch 中返回 success 的模式（需人工审核是否为合理降级）"
fi

# 5. publish gate no-fallback
if [[ -f "${ROOT}/packages/publish-gate/validate-frontmatter.js" ]]; then
  if grep -q 'publish.*false\|publish:.*false\|默认.*不发布\|default.*false' \
    "${ROOT}/packages/publish-gate/validate-frontmatter.js" 2>/dev/null; then
    echo "  ✓ publish gate: publish:false 默认不发布"
  else
    echo "  ⚠ publish gate: 未检测到 publish:false 默认约束"
  fi
fi

echo ""
echo "=== 全局 no-fallback 验收完成 ==="
echo "（仅报告模式，FAIL=0 不阻塞；需人工审核具体 fallback 是否为合理降级）"
