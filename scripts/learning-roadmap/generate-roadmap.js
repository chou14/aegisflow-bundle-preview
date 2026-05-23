#!/usr/bin/env node
const { LearningRoadmapEngine } = require('../../packages/learning-roadmap');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new LearningRoadmapEngine({ root: process.cwd() });

try {
  const audience = arg('audience', 'personal');
  const result = audience === 'both'
    ? { personal: engine.generateRoadmap({ audience: 'personal' }), team: engine.generateRoadmap({ audience: 'team' }) }
    : engine.generateRoadmap({ audience });
  console.log(JSON.stringify({ ok: true, result }, null, 2));
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
