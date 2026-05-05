#!/usr/bin/env node
/**
 * Founder Learning - 创建学习目标
 */
const fs = require('fs');
const path = require('path');
const yaml = require('yaml');

const ROOT = path.resolve(__dirname, '..', '..');
const TARGETS_DIR = path.join(ROOT, 'knowledge', 'founder-learning', 'progress');

function main() {
  // 读取命令行 JSON 参数
  let targetData = {};
  try {
    const rawArg = process.argv.find(a => a.startsWith('{'));
    if (rawArg) targetData = JSON.parse(rawArg);
  } catch (_) {}

  const target = {
    owner: 'founder_only',
    title: targetData.title || 'Untitled Target',
    category: targetData.category || 'product',
    priority: targetData.priority || 'P1',
    source_type: targetData.source_type || 'book',
    source_name: targetData.source_name || '',
    source_url: targetData.source_url || '',
    local_file_path: targetData.local_file_path || '',
    why_learn: targetData.why_learn || '',
    linked_product_problem: targetData.linked_product_problem || '',
    expected_output: targetData.expected_output || ['knowledge_card', 'feynman_output', 'practice_task'],
    daily_minutes: targetData.daily_minutes || 30,
    target_days: targetData.target_days || 14,
    mastery_goal: targetData.mastery_goal || 0.7,
    publish: false,
    created: new Date().toISOString(),
    status: 'active'
  };

  fs.mkdirSync(TARGETS_DIR, { recursive: true });

  const slug = target.title.replace(/[^a-zA-Z0-9\u4e00-\u9fff]/g, '-').substring(0, 50);
  const targetFile = path.join(TARGETS_DIR, `${slug}.yaml`);

  fs.writeFileSync(targetFile, yaml.stringify(target), 'utf8');
  console.log(`学习目标已创建: ${targetFile}`);
}

main();
