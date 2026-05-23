const fs = require('fs');
const path = require('path');
const yaml = require('yaml');

/* ── 加载策略 ── */
function loadYaml(filePath) {
  return yaml.parse(fs.readFileSync(filePath, 'utf8'));
}

const POLICIES_DIR = path.join(__dirname, '..', '..', 'policies');

let _cache = null;
function loadPolicies() {
  if (_cache) return _cache;
  _cache = {
    collection: loadYaml(path.join(POLICIES_DIR, 'collection_policy.yaml')),
    sandbox: loadYaml(path.join(POLICIES_DIR, 'sandbox_policy.yaml')),
    memory: loadYaml(path.join(POLICIES_DIR, 'memory_policy.yaml')),
    retrieval: loadYaml(path.join(POLICIES_DIR, 'retrieval_policy.yaml')),
    personal: loadYaml(path.join(POLICIES_DIR, 'personal_policy.yaml'))
  };
  return _cache;
}

function reloadPolicies() {
  _cache = null;
  return loadPolicies();
}

/* ── 资源采集准入 ── */
function checkCollectionAccess(url) {
  const p = loadPolicies().collection;
  const defaultCfg = p.default || {};

  for (const rule of (p.sources || [])) {
    if (rule.access_mode === 'public' || rule.access_mode === 'public_api') {
      if (rule.respect_robots !== false) {
        continue;
      }
    }
  }

  const forbidden = (p.forbidden || []).map(String);
  const lower = String(url || '').toLowerCase();

  if (forbidden.some((f) => lower.includes(f.replace(/_/g, '')))) {
    return { allowed: false, reason: `matches forbidden pattern in collection_policy` };
  }

  return {
    allowed: true,
    stopOn403: defaultCfg.stop_on_403 !== false,
    stopOn429: defaultCfg.stop_on_429 !== false,
    retryMaxAttempts: Number(defaultCfg.retry_max_attempts || 3),
    globalConcurrency: Number(defaultCfg.global_concurrency || 3),
    perDomainConcurrency: Number(defaultCfg.per_domain_concurrency || 1)
  };
}

/* ── 沙箱操作准入 ── */
const LOW_RISK_AUTO = [
  'create_sandbox', 'generate_docs', 'read_public_repo',
  'run_tests', 'build_preview'
];

const REQUIRE_HUMAN = [
  'push_main', 'public_publish', 'read_private_dirs',
  'send_external_message', 'high_budget_calls'
];

function checkSandboxAction(action, context = {}) {
  const p = loadPolicies().sandbox;
  const denyList = (p.deny || []).map(String);
  const requireApproval = (p.require_approval || []).map(String);
  const allowedDomains = p.allow_domains || [];

  if (denyList.some((d) => String(action).includes(d))) {
    return { allowed: false, reason: `action "${action}" is denied by sandbox_policy` };
  }

  if (requireApproval.some((d) => String(action).includes(d))) {
    return {
      allowed: true,
      requiresApproval: true,
      reason: `action "${action}" requires human approval per sandbox_policy`
    };
  }

  if (context.domain && allowedDomains.length) {
    const isAllowed = allowedDomains.some((d) => context.domain.endsWith(d) || context.domain === d);
    if (!isAllowed) {
      return {
        allowed: false,
        reason: `domain "${context.domain}" not in sandbox allow_domains`
      };
    }
  }

  return { allowed: true, requiresApproval: false };
}

/* ── 个人自治限额 ── */
function checkAutonomyLimits(context = {}) {
  const p = loadPolicies().personal;
  const autonomy = p.autonomy || {};
  const riskGate = p.risk_gate || {};
  const lowRiskAuto = riskGate.low_risk_auto_execute || LOW_RISK_AUTO;
  const requireHuman = riskGate.require_human_approval || REQUIRE_HUMAN;

  const result = {
    allowed: true,
    requiresApproval: false,
    limits: {
      maxDailyCostUsd: Number(autonomy.max_daily_cost_usd || 5),
      maxTaskHours: Number(autonomy.max_task_hours || 6),
      maxRetryCount: Number(autonomy.max_retry_count || 3),
      autoMerge: !!autonomy.auto_merge,
      autoPublish: !!autonomy.auto_publish,
      autoSendExternal: !!autonomy.auto_send_external_message
    }
  };

  const action = context.action || '';
  if (requireHuman.some((h) => String(action).includes(h))) {
    result.requiresApproval = true;
    result.reason = `action "${action}" requires human approval per personal_policy risk_gate`;
  }

  if (context.estimatedCostUsd !== undefined && context.estimatedCostUsd > result.limits.maxDailyCostUsd) {
    result.allowed = false;
    result.reason = `estimated cost $${context.estimatedCostUsd} exceeds daily limit $${result.limits.maxDailyCostUsd}`;
    result.requiresApproval = true;
  }

  return result;
}

/* ── 检索策略 ── */
function retrievalSettings(override = {}) {
  const p = loadPolicies().retrieval;
  return {
    mode: override.mode || p.default_mode || 'hybrid',
    engines: { ...(p.engines || {}), ...(override.engines || {}) },
    rerank: {
      factors: p.rerank?.factors || ['relevance'],
      ...(override.rerank || {})
    },
    explain: {
      ...(p.explain || {}),
      ...(override.explain || {})
    }
  };
}

/* ── 记忆策略 ── */
function memorySettings() {
  const p = loadPolicies().memory;
  return {
    canonicalStore: p.canonical_store || 'markdown_git',
    markdown: { ...(p.markdown || {}) },
    openviking: { ...(p.openviking || {}) },
    claimLifecycle: { ...(p.claim_lifecycle || {}) },
    sync: { ...(p.sync || {}) }
  };
}

/* ── 全量风险评估 ── */
function assessRisk(request) {
  const collection = checkCollectionAccess(request.url || '');
  const sandbox = checkSandboxAction(request.action || '', { domain: request.domain });
  const autonomy = checkAutonomyLimits({
    action: request.action,
    estimatedCostUsd: request.estimatedCostUsd
  });

  return {
    allowed: collection.allowed && sandbox.allowed && autonomy.allowed,
    requiresApproval: sandbox.requiresApproval || autonomy.requiresApproval,
    checks: { collection, sandbox, autonomy },
    summary: []
      .concat(!collection.allowed ? [`collection: ${collection.reason}`] : [])
      .concat(!sandbox.allowed ? [`sandbox: ${sandbox.reason}`] : [])
      .concat(!autonomy.allowed ? [`autonomy: ${autonomy.reason}`] : [])
      .concat(sandbox.requiresApproval ? [`sandbox approval: ${sandbox.reason}`] : [])
      .concat(autonomy.requiresApproval ? [`autonomy approval: ${autonomy.reason}`] : [])
  };
}

module.exports = {
  loadPolicies,
  reloadPolicies,
  checkCollectionAccess,
  checkSandboxAction,
  checkAutonomyLimits,
  retrievalSettings,
  memorySettings,
  assessRisk
};
