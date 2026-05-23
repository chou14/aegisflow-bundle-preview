#!/usr/bin/env node
const { TeamOpsEngine } = require('../../packages/teamops');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new TeamOpsEngine({ root: process.cwd() });

try {
  if (process.argv.includes('--record')) {
    engine.recordStandup({
      date: arg('date'),
      member: arg('member', 'leader'),
      yesterday: arg('yesterday', '完成 Product Loop 核心脚本'),
      today: arg('today', '补齐 TeamOps 验收和页面'),
      blockers: arg('blockers', '')
    });
  }
  const result = engine.generateStandupCard({ date: arg('date') });
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
