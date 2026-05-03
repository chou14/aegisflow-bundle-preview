/**
 * ReactFlow transformer — 将 DiagramSpec 的 nodes/edges 数组转换为 React Flow 可用格式。
 * （当前前端为 vanilla JS，此模块为 P1 预留，输出标准 JSON 供未来 React 组件使用。）
 */
'use strict';

const DEFAULT_NODE_TYPES = {
  stage: { color: '#5f96de', shape: 'rounded' },
  agent: { color: '#50af95', shape: 'default' },
  decision: { color: '#d59b48', shape: 'diamond' },
  artifact: { color: '#9a7bd7', shape: 'output' },
  risk: { color: '#d86f86', shape: 'default' },
  task: { color: '#dc8c55', shape: 'default' }
};

/**
 * 将 DiagramSpec 内的 nodes/edges 转换为 React Flow 标准格式。
 */
function transformNodesEdges(spec) {
  const nodes = Array.isArray(spec.nodes) ? spec.nodes : [];
  const edges = Array.isArray(spec.edges) ? spec.edges : [];

  const rfNodes = nodes.map((n, index) => {
    const nodeType = DEFAULT_NODE_TYPES[n.type] || DEFAULT_NODE_TYPES.stage;
    return {
      id: n.id || String(index),
      type: n.type || 'stage',
      position: { x: 0, y: index * 80 },
      data: {
        label: n.label || n.id || 'Node ' + index,
        color: nodeType.color,
        shape: nodeType.shape,
        ...n.data
      }
    };
  });

  const rfEdges = edges.map((e, index) => ({
    id: e.id || `e-${index}`,
    source: e.source,
    target: e.target,
    label: e.label || '',
    animated: e.animated !== false,
    style: { stroke: '#666' },
    ...e.data
  }));

  return { nodes: rfNodes, edges: rfEdges };
}

module.exports = { transformNodesEdges, DEFAULT_NODE_TYPES };
