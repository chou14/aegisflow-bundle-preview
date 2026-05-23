#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

check() {
  local label="$1"
  shift
  echo -n "[no-fallback] ${label} ... "
  if "$@" >/tmp/aegisflow-no-fallback.out 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-no-fallback.out
    FAIL=$((FAIL + 1))
  fi
}

check "quality gate rejects non-llm analysis mode" node - <<'NODE'
const { validateDecomposition } = require('./packages/ingest/quality-gate');
const result = validateDecomposition({}, {}, { analysisMode: 'fallback_template' });
if (result.ok) throw new Error('fallback_template unexpectedly passed');
if (!result.errors.join('\n').includes('analysis_mode=fallback_template')) throw new Error('missing fallback error');
NODE

check "quality gate minimums are strict" node - <<'NODE'
const gate = require('./packages/ingest/quality-gate');
const components = Array.from({ length: 7 }, (_, i) => ({ name: `c${i}`, evidence: `file${i}.js` }));
const evidence = { meta: {}, readme: 'x'.repeat(200), root_tree: ['a','b','c'], package_manifests: { 'package.json': {} } };
const d = {
  analysis_mode: 'llm',
  problem: 'p',
  constraints: ['c'],
  engineering_components: components,
  engineering_thoughts: Array.from({ length: 6 }, (_, i) => `t${i}`),
  architecture_flow: ['a'],
  personal_os_mapping: ['m'],
  codex_deep_read: { files_to_read: ['a','b','c','d','e'] },
  mermaid: { component_dag: 'flowchart TD\nA-->B', runtime_sequence: 'sequenceDiagram\nA->>B: hi', data_flow: 'flowchart LR\nA-->B' },
  uncertainty: ['u']
};
const result = gate.validateDecomposition(d, evidence, { analysisMode: 'llm' });
if (result.ok) throw new Error('7 components unexpectedly passed');
if (!result.errors.join('\n').includes('7/8')) throw new Error(`unexpected errors: ${result.errors.join('; ')}`);
NODE

check "server forces strict ingest env" bash -lc "grep -q \"AEGISFLOW_STRICT_NO_FALLBACK: '1'\" server.js && grep -q \"AEGISFLOW_ALLOW_DEV_FALLBACK: '0'\" server.js"

echo ""
echo "verify_no_fallback_gate: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
