#!/usr/bin/env node
/**
 * create-learning-target.js — 创建学习目标，生成 curriculum DAG。
 * 用法:
 *   node scripts/learning/create-learning-target.js --type domain --name 控制论
 *   node scripts/learning/create-learning-target.js --type book --name "设计模式"
 */
const { PersonalOsRuntime } = require('../../packages/personal-os-runtime');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');

function main() {
  const args = process.argv.slice(2);
  const type = args.includes('--type') ? args[args.indexOf('--type') + 1] : 'domain';
  const name = args.includes('--name') ? args[args.indexOf('--name') + 1] : '';

  if (!name) {
    console.error('用法: node scripts/learning/create-learning-target.js --type domain --name <名称>');
    process.exit(1);
  }

  const runtime = new PersonalOsRuntime({ root: ROOT });
  const target = runtime.importLearningTarget({
    title: name,
    goal: `系统性学习 ${name}（${type === 'book' ? '书籍' : '学科'}），持续产出学习笔记与实践项目。`,
    days: type === 'book' ? 14 : 30,
    modules: type === 'book'
      ? [`${name} 导论`, `${name} 核心概念`, `${name} 应用实践`, `${name} 总结回顾`]
      : [`${name} 基础`, `${name} 核心理论`, `${name} 工程应用`, `${name} 前沿拓展`]
  });

  const lesson = runtime.generateLesson({ targetId: target.id, day: 1 });

  const output = {
    ok: true,
    type,
    target: {
      id: target.id,
      title: target.title,
      days: target.days,
      created: target.createdAt
    },
    curriculum_mermaid: target.curriculum.mermaid,
    firstLesson: {
      id: lesson.id,
      day: lesson.day,
      path: lesson.content_markdown
    },
    progress: `knowledge-base/content/lessons/`
  };

  console.log(JSON.stringify(output, null, 2));
}

main();
