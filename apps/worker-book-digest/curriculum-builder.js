/**
 * 从 chunks/snakes 生成 Curriculum DAG 元数据（JSON）。
 * 用于 Learning Engine 接入。
 *
 * 边类型说明：
 * - sequential: 章节顺序（默认）
 * - snake_flow: 知识链内顺序
 * - concept_dependency: 概念级依赖（A 的理解依赖 B 的掌握）
 * - prerequisite: 前置知识要求（学习 A 之前必须先学 B）
 * - cross_reference: 跨章节交叉引用（A 和 B 互相参考，非严格依赖）
 */
'use strict';

const fs = require('fs');
const path = require('path');
const logger = require('./logger');

/**
 * 从 chunks 的 concepts 字段中提取概念依赖和前置关系。
 * 规则：
 * 1. 如果 chunk.concepts 中某个概念在之前的 chunk 中也出现，生成 concept_dependency 边
 * 2. 如果 chunk.prerequisites 显式标注了前置单元，生成 prerequisite 边
 * 3. 如果 chunk.cross_refs 或 chunk.related 标注了关联单元，生成 cross_reference 边
 */
function extractSemanticEdges(bookId, chunks) {
  const edges = [];
  const conceptToNode = new Map();

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const nodeId = `node_${bookId}_${i}`;
    const concepts = chunk.concepts || chunk.keywords || [];

    // 记录当前节点的概念
    for (const concept of concepts) {
      const conceptName = typeof concept === 'string' ? concept : concept.name || String(concept);
      if (!conceptToNode.has(conceptName)) {
        conceptToNode.set(conceptName, nodeId);
      }
    }

    // 检查当前 chunk 的概念是否在之前的 chunk 中出现过
    for (const concept of concepts) {
      const conceptName = typeof concept === 'string' ? concept : concept.name || String(concept);
      const firstOccurrence = conceptToNode.get(conceptName);
      if (firstOccurrence && firstOccurrence !== nodeId) {
        // 只在概念首次出现的节点与当前节点之间建立依赖
        const alreadyExists = edges.some(
          e => e.from === firstOccurrence && e.to === nodeId && e.type === 'concept_dependency'
        );
        if (!alreadyExists) {
          edges.push({
            from: firstOccurrence,
            to: nodeId,
            type: 'concept_dependency',
            concept: conceptName
          });
        }
      }
    }

    // 处理显式前置知识（prerequisites）
    const prerequisites = chunk.prerequisites || [];
    for (const prereq of prerequisites) {
      const prereqIndex = typeof prereq === 'number' ? prereq : parseInt(prereq, 10);
      if (!isNaN(prereqIndex) && prereqIndex >= 0 && prereqIndex < i) {
        edges.push({
          from: `node_${bookId}_${prereqIndex}`,
          to: nodeId,
          type: 'prerequisite'
        });
      } else if (typeof prereq === 'string') {
        // 按标题匹配
        const matchIndex = chunks.findIndex((c, idx) => idx < i && (c.title || c.name) === prereq);
        if (matchIndex >= 0) {
          edges.push({
            from: `node_${bookId}_${matchIndex}`,
            to: nodeId,
            type: 'prerequisite'
          });
        }
      }
    }

    // 处理交叉引用（cross_refs / related）
    const crossRefs = chunk.cross_refs || chunk.related || [];
    for (const ref of crossRefs) {
      const refIndex = typeof ref === 'number' ? ref : parseInt(ref, 10);
      if (!isNaN(refIndex) && refIndex >= 0 && refIndex !== i) {
        const alreadyExists = edges.some(
          e => e.from === `node_${bookId}_${refIndex}` && e.to === nodeId && e.type === 'cross_reference'
        );
        if (!alreadyExists) {
          edges.push({
            from: `node_${bookId}_${refIndex}`,
            to: nodeId,
            type: 'cross_reference'
          });
        }
      } else if (typeof ref === 'string') {
        const matchIndex = chunks.findIndex((c, idx) => idx !== i && (c.title || c.name) === ref);
        if (matchIndex >= 0) {
          const alreadyExists = edges.some(
            e => e.from === `node_${bookId}_${matchIndex}` && e.to === nodeId && e.type === 'cross_reference'
          );
          if (!alreadyExists) {
            edges.push({
              from: `node_${bookId}_${matchIndex}`,
              to: nodeId,
              type: 'cross_reference'
            });
          }
        }
      }
    }
  }

  return edges;
}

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
function buildCurriculumDAG({ root, bookId, title, chunks = [], snakes = [], traceId = '' }) {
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

  // 提取语义边（concept_dependency, prerequisite, cross_reference）
  const semanticEdges = extractSemanticEdges(bookId, chunks);
  edges.push(...semanticEdges);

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

  // 统计各类型边数量
  const edgeTypeCounts = {};
  for (const edge of edges) {
    edgeTypeCounts[edge.type] = (edgeTypeCounts[edge.type] || 0) + 1;
  }

  const dag = {
    book_id: bookId,
    title,
    nodes,
    edges,
    meta: {
      total_units: nodes.length,
      total_edges: edges.length,
      edge_types: edgeTypeCounts,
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
    traceId,
    extra: { nodes_count: nodes.length, edges_count: edges.length, edge_types: edgeTypeCounts, dag_path: path.relative(root, dagPath) }
  });

  return dag;
}

module.exports = { buildCurriculumDAG };
