#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const storePath = path.join(root, 'data', 'store.json');
const outputRoot = path.join(root, 'knowledge');
const bestPracticeRoot = path.join(outputRoot, 'best-practices');
const corpusRoot = path.join(outputRoot, 'corpus');

function safeReadJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function compactText(value, limit = 220) {
  const normalized = String(value || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return '无';
  return normalized.length > limit ? normalized.slice(0, limit - 1) + '…' : normalized;
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'practice';
}

function topTurns(session) {
  return (session.rounds || [])
    .flatMap((round) => round.turns || [])
    .filter((turn) => turn && turn.message)
    .slice(0, 6);
}

function extractPractice(session) {
  const rounds = session.rounds || [];
  const latestRound = rounds[rounds.length - 1] || null;
  const turns = topTurns(session);
  const implementerTurn = turns.find((turn) => turn.role === 'implementer') || null;
  const reviewerTurn = turns.find((turn) => turn.role === 'reviewer') || null;
  const riskTurn = turns.find((turn) => turn.role === 'riskExposerPlus' || turn.role === 'risk') || null;

  return {
    id: session.id,
    topic: session.topic,
    projectId: session.projectId,
    status: session.status,
    roundMode: session.roundMode || 'fixed',
    rounds: rounds.length,
    generatedAt: new Date().toISOString(),
    keyTakeaway: compactText(implementerTurn?.message || reviewerTurn?.message || riskTurn?.message || latestRound?.turns?.[0]?.message || '无明确结论'),
    bestPractice: compactText(reviewerTurn?.message || implementerTurn?.message || '无'),
    riskGuardrail: compactText(riskTurn?.message || '无'),
    evidence: turns.map((turn) => ({
      role: turn.role,
      roleLabel: turn.roleLabel,
      providerRef: turn.providerRef,
      message: compactText(turn.message, 280)
    }))
  };
}

function renderPracticeMarkdown(practice) {
  return [
    `# ${practice.topic}`,
    '',
    `- Session: ${practice.id}`,
    `- Project: ${practice.projectId}`,
    `- Status: ${practice.status}`,
    `- Round Mode: ${practice.roundMode}`,
    `- Rounds: ${practice.rounds}`,
    `- Generated At: ${practice.generatedAt}`,
    '',
    '## Key Takeaway',
    practice.keyTakeaway,
    '',
    '## Best Practice',
    practice.bestPractice,
    '',
    '## Risk Guardrail',
    practice.riskGuardrail,
    '',
    '## Evidence Digest',
    ...practice.evidence.map((item) => `- ${item.roleLabel || item.role} (${item.providerRef || 'unknown'}): ${item.message}`)
  ].join('\n');
}

function main() {
  const store = safeReadJson(storePath, { sessions: [] });
  const sessions = (store.sessions || []).filter((session) => Array.isArray(session.rounds) && session.rounds.length);
  ensureDir(bestPracticeRoot);
  ensureDir(corpusRoot);

  const practices = sessions.map(extractPractice);
  practices.forEach((practice) => {
    const name = `${slugify(practice.topic)}-${practice.id.slice(0, 8)}.md`;
    fs.writeFileSync(path.join(bestPracticeRoot, name), renderPracticeMarkdown(practice));
  });

  fs.writeFileSync(
    path.join(outputRoot, 'index.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), total: practices.length, practices }, null, 2)
  );

  const corpus = [
    '# Forge Knowledge Corpus',
    '',
    `Generated At: ${new Date().toISOString()}`,
    '',
    ...practices.flatMap((practice) => [
      `## ${practice.topic}`,
      `- Session: ${practice.id}`,
      `- Best Practice: ${practice.bestPractice}`,
      `- Risk Guardrail: ${practice.riskGuardrail}`,
      `- Key Takeaway: ${practice.keyTakeaway}`,
      ''
    ])
  ].join('\n');

  fs.writeFileSync(path.join(corpusRoot, 'forge-practice-corpus.md'), corpus);
  console.log(`Built ${practices.length} practices into ${outputRoot}`);
}

main();
