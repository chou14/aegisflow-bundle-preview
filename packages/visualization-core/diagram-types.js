/**
 * Visualization Core — 图类型定义与引擎能力映射
 * 根据 DiagramSpec 中的 engine + diagram_type 判断可用渲染路径。
 */
'use strict';

const SUPPORTED_ENGINES = ['mermaid', 'plantuml', 'd2', 'graphviz', 'reactflow', 'comfyui'];

const ENGINE_CAPABILITIES = {
  mermaid: {
    types: ['flowchart', 'sequence', 'mindmap', 'state', 'dataflow', 'validation_dag'],
    frontend: true,
    kroki: true,
    formats: ['svg', 'png', 'pdf']
  },
  plantuml: {
    types: ['flowchart', 'sequence', 'mindmap', 'component', 'deployment', 'state', 'dataflow'],
    frontend: false,
    kroki: true,
    formats: ['svg', 'png', 'pdf']
  },
  d2: {
    types: ['flowchart', 'component', 'dataflow', 'deployment'],
    frontend: false,
    kroki: true,
    formats: ['svg', 'png', 'pdf']
  },
  graphviz: {
    types: ['flowchart', 'dataflow'],
    frontend: false,
    kroki: true,
    formats: ['svg', 'png', 'pdf']
  },
  reactflow: {
    types: ['interactive_dag'],
    frontend: true,
    kroki: false,
    formats: ['html']
  },
  comfyui: {
    types: ['visual_asset'],
    frontend: false,
    kroki: false,
    formats: ['png', 'mp4']
  }
};

const DIAGRAM_INTENT_MAP = {
  engineering_decomposition: {
    default_engine: 'mermaid',
    default_type: 'flowchart',
    recommended: ['flowchart', 'sequence', 'dataflow']
  },
  learning_progress: {
    default_engine: 'mermaid',
    default_type: 'mindmap',
    recommended: ['mindmap', 'flowchart']
  },
  task_dependency: {
    default_engine: 'mermaid',
    default_type: 'flowchart',
    recommended: ['flowchart', 'interactive_dag']
  },
  teamops_status: {
    default_engine: 'reactflow',
    default_type: 'interactive_dag',
    recommended: ['interactive_dag', 'flowchart']
  },
  feynman_output: {
    default_engine: 'mermaid',
    default_type: 'mindmap',
    recommended: ['mindmap', 'flowchart']
  },
  project_factory: {
    default_engine: 'mermaid',
    default_type: 'flowchart',
    recommended: ['flowchart', 'sequence', 'interactive_dag']
  },
  codex_autopilot: {
    default_engine: 'mermaid',
    default_type: 'flowchart',
    recommended: ['flowchart', 'sequence']
  },
  public_blog: {
    default_engine: 'mermaid',
    default_type: 'flowchart',
    recommended: ['flowchart', 'sequence', 'mindmap']
  }
};

/**
 * 判断 engine + type 是否在能力表中可用。
 */
function isTypeSupported(engine, diagramType) {
  const capabilities = ENGINE_CAPABILITIES[engine];
  if (!capabilities) return false;
  return capabilities.types.includes(diagramType);
}

/**
 * 根据 intent 返回推荐配置。
 */
function intentDefaults(intent) {
  const mapping = DIAGRAM_INTENT_MAP[intent] || {};
  return {
    engine: mapping.default_engine || 'mermaid',
    diagramType: mapping.default_type || 'flowchart',
    recommendedTypes: mapping.recommended || ['flowchart']
  };
}

/**
 * 根据 engine 和 type 列出可用输出格式。
 */
function availableFormats(engine, diagramType) {
  const capabilities = ENGINE_CAPABILITIES[engine];
  if (!capabilities) return ['svg'];
  if (!capabilities.types.includes(diagramType)) return ['svg'];
  return capabilities.formats;
}

module.exports = {
  SUPPORTED_ENGINES,
  ENGINE_CAPABILITIES,
  DIAGRAM_INTENT_MAP,
  isTypeSupported,
  intentDefaults,
  availableFormats
};
