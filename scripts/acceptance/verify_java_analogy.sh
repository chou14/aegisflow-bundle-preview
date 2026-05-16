#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0

check() {
  local label="$1"
  shift
  echo -n "[java-analogy] ${label} ... "
  if "$@" >/tmp/aegisflow-ja.out 2>&1; then
    echo "PASS"
    PASS=$((PASS + 1))
  else
    echo "FAIL"
    cat /tmp/aegisflow-ja.out
    FAIL=$((FAIL + 1))
  fi
}

check "mapAnalogy rejects empty concept" bash -lc "
  node -e \"
    const { mapAnalogy } = require('./packages/java-analogy-mapper');
    try { mapAnalogy({}); process.exit(1); } catch (e) {
      if (e.code === 'MISSING_CONCEPT') { console.log('ok'); process.exit(0); }
      process.exit(1);
    }
  \"
"

check "mapAnalogy returns preset for Nacos" bash -lc "
  node -e \"
    const { mapAnalogy } = require('./packages/java-analogy-mapper');
    const card = mapAnalogy({ concept: 'Nacos' });
    if (!card || card.source !== 'preset' || card.concept !== 'Nacos') process.exit(1);
    if (!card.javaEquivalent || !card.boundaryDiff || !card.evolutionReason) process.exit(1);
    console.log(JSON.stringify(card));
  \"
"

check "mapAnalogy returns preset for Sentinel" bash -lc "
  node -e \"
    const { mapAnalogy } = require('./packages/java-analogy-mapper');
    const card = mapAnalogy({ concept: 'Sentinel' });
    if (!card || card.source !== 'preset' || card.concept !== 'Sentinel') process.exit(1);
    if (!card.codeExample || !card.failureCase) process.exit(1);
    console.log('has codeExample:', Boolean(card.codeExample), 'has failureCase:', Boolean(card.failureCase));
  \"
"

check "mapAnalogy returns preset for Docker" bash -lc "
  node -e \"
    const { mapAnalogy } = require('./packages/java-analogy-mapper');
    const card = mapAnalogy({ concept: 'Docker' });
    if (!card || card.source !== 'preset' || card.concept !== 'Docker') process.exit(1);
    console.log('javaEquivalent:', card.javaEquivalent);
  \"
"

check "mapAnalogy returns preset for Kubernetes" bash -lc "
  node -e \"
    const { mapAnalogy } = require('./packages/java-analogy-mapper');
    const card = mapAnalogy({ concept: 'Kubernetes' });
    if (!card || card.source !== 'preset' || card.concept !== 'Kubernetes') process.exit(1);
    console.log('problem:', card.problem.slice(0, 50));
  \"
"

check "mapAnalogy returns preset for React" bash -lc "
  node -e \"
    const { mapAnalogy } = require('./packages/java-analogy-mapper');
    const card = mapAnalogy({ concept: 'React' });
    if (!card || card.source !== 'preset' || !card.codeExample) process.exit(1);
    console.log('category:', card.category);
  \"
"

check "mapAnalogy returns placeholder for unknown concept" bash -lc "
  node -e \"
    const { mapAnalogy } = require('./packages/java-analogy-mapper');
    const card = mapAnalogy({ concept: 'UnknownTech', category: 'custom' });
    if (!card || card.source !== 'placeholder' || card.concept !== 'UnknownTech') process.exit(1);
    if (!card.problem.includes('[待填充]')) process.exit(1);
    console.log('source:', card.source);
  \"
"

check "getAnalogyChain returns all 7 stages" bash -lc "
  node -e \"
    const { getAnalogyChain } = require('./packages/java-analogy-mapper');
    const chain = getAnalogyChain();
    if (!Array.isArray(chain) || chain.length !== 7) process.exit(1);
    const stages = chain.map(s => s.stage);
    if (!stages.includes('spring_mvc') || !stages.includes('springboot') || !stages.includes('nacos')) process.exit(1);
    console.log('stages:', stages.join(', '));
  \"
"

check "registerAnalogy adds custom mapping" bash -lc "
  node -e \"
    const { registerAnalogy, mapAnalogy } = require('./packages/java-analogy-mapper');
    const added = registerAnalogy('MyTool', { javaEquivalent: 'Spring batch', problem: 'data processing' });
    if (!added) process.exit(1);
    const card = mapAnalogy({ concept: 'MyTool' });
    if (card.javaEquivalent !== 'Spring batch') process.exit(1);
    console.log('registered custom mapping');
  \"
"

check "mapBatch processes multiple concepts" bash -lc "
  node -e \"
    const { mapBatch } = require('./packages/java-analogy-mapper');
    const cards = mapBatch([
      { concept: 'Nacos' },
      { concept: 'Sentinel' },
      { concept: 'Vite' }
    ]);
    if (cards.length !== 3) process.exit(1);
    if (cards[0].source !== 'preset') process.exit(1);
    if (cards[2].source !== 'preset') process.exit(1);
    console.log('cards:', cards.length);
  \"
"

check "CLI --chain outputs chain data" bash -lc "
  node packages/java-analogy-mapper/cli.js --chain | grep -q 'spring_mvc'
"

check "CLI --concept Nacos outputs card" bash -lc "
  node packages/java-analogy-mapper/cli.js --concept Nacos | grep -q 'Eureka'
"

echo ""
echo "verify_java_analogy: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ] || exit 1
