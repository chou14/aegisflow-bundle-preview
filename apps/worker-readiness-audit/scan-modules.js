const fs = require('fs');
const path = require('path');

function exists(root, relativePath) {
  return fs.existsSync(path.join(root, relativePath));
}

const MODULES = [
  {
    id: 'selfhost_git',
    title: 'Self-hosted Git',
    requiredFiles: [
      'deploy/vps/docker-compose.yml',
      'deploy/vps/scripts/init-gitea-repos.sh',
      'docs/SELFHOST-GIT.md',
      'policies/selfhost_policy.yaml',
      'scripts/acceptance/verify_selfhost_git.sh'
    ],
    acceptance: ['bash scripts/acceptance/verify_selfhost_git.sh'],
    nextTask: 'p0-selfhost-gitea-001'
  },
  {
    id: 'vps_deploy',
    title: 'VPS Deployment',
    requiredFiles: [
      'deploy/vps/Caddyfile',
      'deploy/vps/.env.example',
      'deploy/vps/systemd/aegisflow.service',
      'deploy/vps/systemd/aegisflow-scheduler.service',
      'deploy/vps/systemd/aegisflow-scheduler.timer',
      'deploy/vps/scripts/backup.sh',
      'deploy/vps/scripts/restore.sh',
      'deploy/vps/scripts/healthcheck.sh',
      'scripts/acceptance/verify_vps_deploy.sh'
    ],
    acceptance: ['bash scripts/acceptance/verify_vps_deploy.sh'],
    nextTask: 'p0-vps-deploy-001'
  },
  {
    id: 'daily_reading',
    title: 'Daily Reading',
    requiredFiles: [
      'scripts/daily-reading/run-daily-reading.js',
      'scripts/daily-reading/sources.example.json',
      'scripts/acceptance/verify_scheduler.sh'
    ],
    acceptance: ['bash scripts/acceptance/verify_scheduler.sh'],
    nextTask: 'p0-daily-reading-001'
  },
  {
    id: 'engineering_decomposition',
    title: 'Engineering Decomposition',
    requiredFiles: [
      'scripts/ingest/run-ingest.js',
      'prompts/ingest/github-engineering-decomposition.md',
      'scripts/acceptance/verify_engineering_decomposition.sh',
      'packages/memory-alignment/index.js',
      'packages/knowledge-integration/index.js'
    ],
    acceptance: ['bash scripts/acceptance/verify_engineering_decomposition.sh'],
    nextTask: 'p0-fix-engineering-decomposition-001'
  },
  {
    id: 'memory_alignment',
    title: 'Memory Alignment',
    requiredFiles: [
      'packages/memory-alignment/index.js',
      'packages/memory-alignment/generate-delta-report.js',
      'scripts/acceptance/verify_memory_alignment.sh'
    ],
    acceptance: ['bash scripts/acceptance/verify_memory_alignment.sh'],
    nextTask: 'p0-memory-alignment-001'
  },
  {
    id: 'knowledge_integration',
    title: 'Knowledge Integration',
    requiredFiles: [
      'packages/knowledge-integration/index.js',
      'packages/knowledge-integration/generate-integration-report.js',
      'scripts/acceptance/verify_knowledge_integration.sh'
    ],
    acceptance: ['bash scripts/acceptance/verify_knowledge_integration.sh'],
    nextTask: 'p0-knowledge-integration-001'
  },
  {
    id: 'founder_learning',
    title: 'Founder Learning',
    requiredFiles: [
      'scripts/founder-learning/import-source.js',
      'scripts/acceptance/verify_founder_learning_today.sh',
      'docs/personal-os/11-实施路线图.md'
    ],
    acceptance: ['bash scripts/acceptance/verify_founder_learning_today.sh'],
    nextTask: 'p1-founder-learning-001'
  },
  {
    id: 'teamops',
    title: 'TeamOps',
    requiredFiles: [
      'packages/teamops/index.js',
      'scripts/acceptance/verify_teamops_dashboard.sh',
      'scripts/acceptance/verify_teamops_feishu_commands.sh'
    ],
    acceptance: ['bash scripts/acceptance/verify_teamops_dashboard.sh'],
    nextTask: 'p1-teamops-001'
  },
  {
    id: 'botops',
    title: 'BotOps and WeChat Command',
    requiredFiles: [
      'apps/worker-botops/index.js',
      'integrations/astrbot/personal-os-bridge/main.py',
      'integrations/astrbot/personal-os-bridge/config.example.yaml',
      'scripts/acceptance/verify_bot_inbox.sh',
      'scripts/acceptance/verify_wechat_pending.sh'
    ],
    acceptance: [
      'bash scripts/acceptance/verify_bot_inbox.sh',
      'bash scripts/acceptance/verify_wechat_pending.sh'
    ],
    nextTask: 'p0-botops-wechat-001'
  },
  {
    id: 'feynman_publishing',
    title: 'Feynman Publishing',
    requiredFiles: [
      'packages/feynman-publishing/index.js',
      'scripts/acceptance/verify_feynman_engine.sh',
      'scripts/acceptance/verify_publish_gate.sh'
    ],
    acceptance: ['bash scripts/acceptance/verify_feynman_engine.sh'],
    nextTask: 'p1-feynman-publishing-001'
  },
  {
    id: 'codex_autopilot',
    title: 'Codex Autopilot',
    requiredFiles: [
      'apps/worker-codex-autopilot/index.js',
      'apps/worker-codex-autopilot/codex-runner.js',
      'packages/codex-contracts/StepSpec.schema.json',
      'policies/codex_policy.yaml',
      'scripts/acceptance/verify_codex_autopilot_queue.sh',
      'scripts/acceptance/verify_codex_autopilot_resume.sh'
    ],
    acceptance: [
      'bash scripts/acceptance/verify_codex_autopilot_queue.sh',
      'bash scripts/acceptance/verify_codex_autopilot_resume.sh'
    ],
    nextTask: 'p0-codex-autopilot-001'
  },
  {
    id: 'visualization_engine',
    title: 'Visualization Engine',
    requiredFiles: [
      'apps/worker-visualization/index.js',
      'packages/visualization-core/kroki-client.js',
      'scripts/acceptance/verify_visualization_kroki.sh'
    ],
    acceptance: ['bash scripts/acceptance/verify_visualization_kroki.sh'],
    nextTask: 'p1-visualization-engine-001'
  },
  {
    id: 'plugin_registry',
    title: 'Plugin Registry',
    requiredFiles: [
      'plugins/registry.yaml',
      'docs/PLUGIN-REGISTRY.md',
      'scripts/acceptance/verify_plugin_registry.sh'
    ],
    acceptance: ['bash scripts/acceptance/verify_plugin_registry.sh'],
    nextTask: 'p0-plugin-registry-001'
  },
  {
    id: 'source_collectors',
    title: 'Source Collectors',
    requiredFiles: [
      'policies/source_collection_policy.yaml',
      'apps/worker-botops/trend-scheduler.js',
      'apps/worker-botops/x-daily-adapter.js',
      'scripts/acceptance/verify_source_collectors.sh'
    ],
    acceptance: ['bash scripts/acceptance/verify_source_collectors.sh'],
    nextTask: 'p0-source-collectors-001'
  },
  {
    id: 'no_fallback_quality_gate',
    title: 'No-Fallback Quality Gate',
    requiredFiles: [
      'policies/no_fallback_policy.yaml',
      'packages/ingest/quality-gate.js',
      'scripts/acceptance/verify_no_fallback_gate.sh',
      'scripts/acceptance/verify_no_fallback_global.sh'
    ],
    acceptance: [
      'bash scripts/acceptance/verify_no_fallback_gate.sh',
      'bash scripts/acceptance/verify_no_fallback_global.sh'
    ],
    nextTask: 'p0-no-fallback-global-001'
  },
  {
    id: 'acceptance_scripts',
    title: 'Acceptance Scripts',
    requiredFiles: [
      'scripts/verify_all.sh',
      'scripts/acceptance/run_acceptance.sh',
      'docs/acceptance/ACCEPTANCE_MATRIX.md'
    ],
    acceptance: ['bash scripts/verify_all.sh'],
    nextTask: 'p0-acceptance-matrix-001'
  },
  {
    id: 'multi_agent_workflow',
    title: 'Multi-Agent Workflow',
    requiredFiles: [
      'policies/multi_agent_workflow.yaml',
      'scripts/acceptance/verify_multi_agent_workflow.sh',
      'docs/SELFHOST-AUTONOMOUS-AEGISFLOW.md'
    ],
    acceptance: ['bash scripts/acceptance/verify_multi_agent_workflow.sh'],
    nextTask: 'p0-multi-agent-workflow-001'
  }
];

function moduleStatus(module, missing) {
  if (!missing.length) return 'complete';
  if (missing.length === module.requiredFiles.length) return 'missing';
  return 'partial';
}

function scanModules(root) {
  return MODULES.map((module) => {
    const fileResults = module.requiredFiles.map((file) => ({ file, exists: exists(root, file) }));
    const missing = fileResults.filter((item) => !item.exists).map((item) => item.file);
    return {
      module: module.id,
      title: module.title,
      status: moduleStatus(module, missing),
      required_files: module.requiredFiles,
      missing,
      acceptance: module.acceptance,
      next_codex_tasks: missing.length ? [module.nextTask] : []
    };
  });
}

module.exports = {
  MODULES,
  scanModules
};
