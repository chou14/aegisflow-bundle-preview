/**
 * Mermaid normalizer — 将不标准的 Mermaid 文本规范化。
 * 确保 agent 输出的 Mermaid 代码能被正确渲染。
 */
'use strict';

const MERMAID_TYPES = ['flowchart', 'graph', 'sequenceDiagram', 'mindmap', 'stateDiagram', 'classDiagram', 'gantt', 'pie', 'erDiagram'];

/**
 * 从一段文本中检测 Mermaid 图表类型。
 * 返回检测到的类型，默认 'flowchart'。
 */
function detectMermaidType(source) {
  if (!source || typeof source !== 'string') return 'flowchart';
  for (const t of MERMAID_TYPES) {
    if (source.trimStart().startsWith(t)) {
      return t === 'graph' ? 'flowchart' : t;
    }
  }
  return 'flowchart';
}

/**
 * 规范化 Mermaid 源码：
 * - 统一 flowchart/graph 为 flowchart TD
 * - 确保 direction 声明存在
 */
function normalize(source) {
  if (!source || typeof source !== 'string') {
    return { source: '', type: 'flowchart' };
  }

  let cleaned = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const type = detectMermaidType(cleaned);

  if (type === 'flowchart') {
    // 确保有方向声明
    const firstLine = cleaned.split('\n')[0].trim();
    if (/^flowchart\s*$/i.test(firstLine) || /^graph\s*$/i.test(firstLine)) {
      cleaned = cleaned.replace(/^(flowchart|graph)\s*$/im, 'flowchart TD');
    } else if (!/^flowchart\s+(TB|TD|BT|RL|LR)/i.test(firstLine) && !/^graph\s+(TB|TD|BT|RL|LR)/i.test(firstLine)) {
      cleaned = 'flowchart TD\n' + cleaned;
    }
  }

  return { source: cleaned, type };
}

module.exports = { detectMermaidType, normalize, MERMAID_TYPES };
