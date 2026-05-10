/**
 * 工程拆解质量门禁。
 *
 * 目标：阻止 fallback、空证据、低质量 LLM 输出进入长期知识库。
 * 失败时调用方必须报错，不得写入 knowledge/daily-reading/repo-cards。
 */

const MIN_COMPONENTS = Number(process.env.AEGISFLOW_MIN_COMPONENTS || 8);
const MIN_THOUGHTS = Number(process.env.AEGISFLOW_MIN_THOUGHTS || 6);
const MIN_CODEX_FILES = Number(process.env.AEGISFLOW_MIN_CODEX_FILES || 5);

const PLACEHOLDER_PATTERNS = [
  /需要\s*LLM\s*分析/i,
  /fallback/i,
  /未分析/,
  /待补充/,
  /无法生成/,
  /TODO\b/i
];

function textOf(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value); } catch (_) { return String(value); }
}

function hasPlaceholder(value) {
  const text = textOf(value);
  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(text));
}

function arrayOf(value) {
  return Array.isArray(value) ? value : [];
}

function countMermaid(mermaid) {
  const m = mermaid || {};
  return ['component_dag', 'runtime_sequence', 'data_flow'].filter((key) => String(m[key] || '').trim().length > 20).length;
}

function evidenceCoverage(evidence) {
  const rootTree = arrayOf(evidence?.root_tree);
  const packageManifests = evidence?.package_manifests || {};
  const docsFiles = arrayOf(evidence?.docs_summary?.files);
  const examplesFiles = arrayOf(evidence?.examples_summary?.files);
  const workflows = arrayOf(evidence?.workflows);
  return {
    hasMeta: !!evidence?.meta,
    hasReadme: String(evidence?.readme || '').trim().length >= 120,
    hasRootTree: rootTree.length >= 3,
    hasPackageManifest: Object.keys(packageManifests).length > 0,
    hasDocsOrExamples: docsFiles.length > 0 || examplesFiles.length > 0,
    hasLicense: !!evidence?.license,
    hasWorkflows: workflows.length > 0,
    evidenceErrors: arrayOf(evidence?.errors).length
  };
}

function validateEvidence(evidence, options = {}) {
  const errors = [];
  const warnings = [];
  const coverage = evidenceCoverage(evidence);

  if (!coverage.hasMeta) errors.push('证据不足：缺少 repo meta。');
  if (!coverage.hasReadme) errors.push('证据不足：README 为空或过短。');
  if (!coverage.hasRootTree) errors.push('证据不足：根目录结构为空或过少。');
  if (!coverage.hasPackageManifest && options.requirePackageManifest !== false) {
    warnings.push('未读取到 package manifest，运行时和依赖判断可信度降低。');
  }
  if (coverage.evidenceErrors > 0) {
    warnings.push(`证据采集存在 ${coverage.evidenceErrors} 条错误，必须在卡片中披露。`);
  }

  return { ok: errors.length === 0, errors, warnings, coverage };
}

function validateDecomposition(decomposition, evidence, resultMeta = {}, options = {}) {
  const errors = [];
  const warnings = [];
  const strict = options.strict !== false;
  const analysisMode = String(resultMeta.analysisMode || decomposition?.analysis_mode || '').trim();

  if (analysisMode !== 'llm') {
    errors.push(`禁止低质量拆解入库：analysis_mode=${analysisMode || 'empty'}，必须为 llm。`);
  }

  const evidenceResult = validateEvidence(evidence, options);
  errors.push(...evidenceResult.errors);
  warnings.push(...evidenceResult.warnings);

  if (!decomposition || typeof decomposition !== 'object') {
    errors.push('LLM 输出不是对象。');
    return { ok: false, errors, warnings, coverage: evidenceResult.coverage, metrics: {} };
  }

  const components = arrayOf(decomposition.engineering_components);
  const thoughts = arrayOf(decomposition.engineering_thoughts);
  const codexFiles = arrayOf(decomposition.codex_deep_read?.files_to_read);
  const mermaidCount = countMermaid(decomposition.mermaid);
  const uncertainty = arrayOf(decomposition.uncertainty);

  if (components.length < MIN_COMPONENTS) errors.push(`工程组件数量不足：${components.length}/${MIN_COMPONENTS}。`);
  if (thoughts.length < MIN_THOUGHTS) errors.push(`工程思想数量不足：${thoughts.length}/${MIN_THOUGHTS}。`);
  if (mermaidCount < 3) errors.push(`Mermaid 图数量不足：${mermaidCount}/3，必须包含 component_dag/runtime_sequence/data_flow。`);
  if (codexFiles.length < MIN_CODEX_FILES) errors.push(`Codex 深读文件不足：${codexFiles.length}/${MIN_CODEX_FILES}。`);

  const requiredTop = ['problem', 'constraints', 'architecture_flow', 'personal_os_mapping', 'codex_deep_read'];
  for (const key of requiredTop) {
    if (!decomposition[key]) errors.push(`缺少必要字段：${key}。`);
  }

  const placeholderSections = [];
  for (const key of ['problem', 'constraints', 'engineering_components', 'architecture_flow', 'engineering_thoughts', 'personal_os_mapping', 'mermaid', 'codex_deep_read']) {
    if (hasPlaceholder(decomposition[key])) placeholderSections.push(key);
  }
  if (placeholderSections.length) {
    errors.push(`存在 fallback/占位内容：${placeholderSections.join(', ')}。`);
  }

  const missingEvidence = components.filter((comp) => !String(comp?.evidence || '').trim()).slice(0, 5).map((comp) => comp?.name || 'unknown');
  if (missingEvidence.length) errors.push(`部分工程组件缺少证据字段：${missingEvidence.join(', ')}。`);

  if (!uncertainty.length) warnings.push('uncertainty 为空。证据不足或推断边界建议显式写出。');

  const metrics = {
    components: components.length,
    thoughts: thoughts.length,
    mermaidCount,
    codexFiles: codexFiles.length,
    uncertainty: uncertainty.length
  };

  return {
    ok: errors.length === 0,
    strict,
    errors,
    warnings,
    coverage: evidenceResult.coverage,
    metrics
  };
}

function assertQuality(decomposition, evidence, resultMeta = {}, options = {}) {
  const result = validateDecomposition(decomposition, evidence, resultMeta, options);
  if (!result.ok) {
    const error = new Error(`工程拆解质量门禁失败：${result.errors.join('；')}`);
    error.code = 'DECOMPOSITION_QUALITY_TOO_LOW';
    error.qualityGate = result;
    throw error;
  }
  return result;
}

/**
 * 非抛异常版质量门禁：始终返回结果对象，调用方自行决定降级保存还是拒绝。
 * result.ok === false 时按 llm_subpar 保存，保留所有 errors/warnings 供用户查看。
 */
function checkQuality(decomposition, evidence, resultMeta = {}, options = {}) {
  return validateDecomposition(decomposition, evidence, resultMeta, options);
}

module.exports = {
  validateEvidence,
  validateDecomposition,
  assertQuality,
  checkQuality,
  evidenceCoverage
};
