/**
 * 从 chunks/snakes 生成 Curriculum DAG 元数据（JSON）。
 * 用于 Learning Engine 接入。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const logger = require('./logger');

/**
 * 生成 Curriculum DAG。
 * @param {object} options
 * @param {string} options.root - 项目根目录
 * @param {string} options.bookId
 * @param {string} options.title
 * @param {object[]} options.chunks
 * @param {object[]} options.snakes
 * @returns {{ nodes: object[], edges: object[], meta: object }}
 */
function buildCurriculumDAG({ root, bookId, title, chunks = [], snakes = [] }) {
  const nodes = [];
  const edges = [];

  // 从 chunks 生成节点
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const nodeId = `node_${bookId}_${i}`;
    nodes.push({
      id: nodeId,
      type: 'knowledge_unit',
      title: chunk.title || chunk.name || `知识单元 ${i + 1}`,
      chapter: chunk.chapter || chunk.section || null,
      concepts: chunk.concepts || chunk.keywords || [],
      mastery: 0,
      order: i
    });
    if (i > 0) {
      edges.push({
        from: `node_${bookId}_${i - 1}`,
        to: nodeId,
        type: 'sequential'
      });
    }
  }

  // 从 snakes 添加跨章节边
  for (let i = 0; i < snakes.length; i++) {
    const snake = snakes[i];
    const snakeId = `snake_${bookId}_${i}`;
    nodes.push({
      id: snakeId,
      type: 'knowledge_snake',
      title: snake.title || snake.name || `知识链 ${i + 1}`,
      mastery: 0,
      order: chunks.length + i
    });
    if (i > 0) {
      edges.push({
        from: `snake_${bookId}_${i - 1}`,
        to: snakeId,
        type: 'snake_flow'
      });
    }
  }

  const dag = {
    book_id: bookId,
    title,
    nodes,
    edges,
    meta: {
      total_units: nodes.length,
      total_edges: edges.length,
      generated_at: new Date().toISOString()
    }
  };

  // 持久化
  const dagDir = path.join(root, 'knowledge', 'daily-reading', 'books');
  fs.mkdirSync(dagDir, { recursive: true });
  const dagPath = path.join(dagDir, `${bookId}-curriculum-dag.json`);
  fs.writeFileSync(dagPath, JSON.stringify(dag, null, 2), 'utf8');

  logger.log({
    root,
    op: 'curriculum.build',
    bookId,
    status: 'ok',
    extra: { nodes_count: nodes.length, edges_count: edges.length, dag_path: path.relative(root, dagPath) }
  });

  return dag;
}

module.exports = { buildCurriculumDAG };
