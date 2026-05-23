#!/usr/bin/env node
const { LearningRoadmapEngine } = require('../../packages/learning-roadmap');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const engine = new LearningRoadmapEngine({ root: process.cwd() });

try {
  const result = engine.generateTeamTrainingCard({
    date: arg('date'),
    topicId: arg('topic', 'control-loop-basics')
  });
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
