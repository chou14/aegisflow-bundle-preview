#!/usr/bin/env node
/**
 * Founder Learning - 更新学习进度
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const PROGRESS_DIR = path.join(ROOT, 'knowledge', 'founder-learning', 'progress');

function main() {
  const dateStr = new Date().toISOString().slice(0, 10);
  const progressFile = path.join(PROGRESS_DIR, `progress-${dateStr}.json`);

  fs.mkdirSync(PROGRESS_DIR, { recursive: true });

  const progress = {
    date: dateStr,
    updatedAt: new Date().toISOString(),
    categories: {
      product: { lessonsCompleted: 0, cardsGenerated: 0, feynmanCompleted: 0, mastery: 0.0 },
      dataEngineering: { lessonsCompleted: 0, cardsGenerated: 0, feynmanCompleted: 0, mastery: 0.0 },
      deviceApi: { lessonsCompleted: 0, cardsGenerated: 0, feynmanCompleted: 0, mastery: 0.0 },
      agentRetrieval: { lessonsCompleted: 0, cardsGenerated: 0, feynmanCompleted: 0, mastery: 0.0 },
      legalPrivacy: { lessonsCompleted: 0, cardsGenerated: 0, feynmanCompleted: 0, mastery: 0.0 },
      finance: { lessonsCompleted: 0, cardsGenerated: 0, feynmanCompleted: 0, mastery: 0.0 }
    },
    totalMinutesToday: 0,
    streakDays: 0
  };

  // 读取已有进度
  if (fs.existsSync(progressFile)) {
    try {
      const existing = JSON.parse(fs.readFileSync(progressFile, 'utf8'));
      Object.assign(progress, existing);
    } catch (_) {}
  }

  fs.writeFileSync(progressFile, JSON.stringify(progress, null, 2), 'utf8');
  console.log(`学习进度已更新: ${progressFile}`);
}

main();
