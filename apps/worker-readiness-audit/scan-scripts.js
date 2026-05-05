const fs = require('fs');
const path = require('path');

function exists(root, relativePath) {
  return fs.existsSync(path.join(root, relativePath));
}

function scanScripts(root) {
  const required = [
    'scripts/acceptance/verify_selfhost_git.sh',
    'scripts/acceptance/verify_vps_deploy.sh',
    'scripts/acceptance/verify_gitea_repos.sh',
    'scripts/acceptance/verify_git_backup.sh',
    'scripts/acceptance/verify_readiness_audit.sh',
    'scripts/acceptance/verify_codex_autopilot_queue.sh',
    'scripts/acceptance/verify_codex_autopilot_resume.sh',
    'scripts/acceptance/verify_plugin_registry.sh',
    'scripts/acceptance/verify_source_collectors.sh',
    'scripts/acceptance/verify_multi_agent_workflow.sh',
    'scripts/acceptance/verify_no_fallback_global.sh'
  ];

  return required.map((script) => ({
    script,
    exists: exists(root, script)
  }));
}

module.exports = {
  scanScripts
};
