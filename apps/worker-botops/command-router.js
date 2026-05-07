const { parseSlashCommand, normalizeGithubRepoUrl, extractUrls } = require('./message-extractor');

const COMMAND_ROUTES = {
  save: 'knowledge_save',
  digest: 'digest_request',
  repo: 'repo_decomposition',
  deeprepo: 'repo_decomposition_deep',
  trend: 'trend_collect',
  ask: 'ask_queue',
  consensus: 'consensus_queue',
  status: 'status_report',
  inbox: 'inbox_query',
  kb: 'knowledge_base',
  team: 'teamops',
  codex: 'codex_autopilot',
  learn: 'learning_engine',
  feynman: 'feynman_engine'
};

function normalizeCommandName(value) {
  const clean = String(value || '').replace(/^\//, '').trim().toLowerCase();
  return COMMAND_ROUTES[clean] ? clean : 'unknown';
}

function routeCommand(input = {}) {
  const parsed = input.command
    ? { command: normalizeCommandName(input.command), args: String(input.args || '').trim(), raw: input.raw || `/${input.command} ${input.args || ''}`.trim() }
    : parseSlashCommand(input.text || input.raw || '');
  const command = normalizeCommandName(parsed?.command);
  const args = String(parsed?.args || input.args || '').trim();
  const urls = extractUrls(args || input.text || input.raw || '');
  const repoUrl = urls.map(normalizeGithubRepoUrl).find(Boolean) || normalizeGithubRepoUrl(args);

  return {
    command,
    args,
    raw: parsed?.raw || input.raw || '',
    routing: COMMAND_ROUTES[command] || 'unsupported',
    repoUrl,
    dryRun: input.dryRun !== false,
    publish: false,
    supported: command !== 'unknown'
  };
}

function commandResponseHint(route) {
  if (route.command === 'repo') {
    return route.repoUrl
      ? `已进入 repo_decomposition 队列：${route.repoUrl}`
      : '请使用 /repo <github_url>';
  }
  if (route.command === 'deeprepo') {
    return route.repoUrl
      ? `已进入深度拆解队列（20 分钟超时）：${route.repoUrl}`
      : '请使用 /deeprepo <github_url>';
  }
  if (route.command === 'consensus') return '已进入 consensus_queue；严格模式下缺少任一模型会直接报错。';
  if (route.command === 'trend') return '已进入 trend_collect，可用 dry-run 先写入 inbox。';
  if (route.command === 'status') return '返回 BotOps 状态摘要。';
  if (!route.supported) return '未知命令，已记录但不会自动执行。';
  return `已路由到 ${route.routing}`;
}

module.exports = {
  COMMAND_ROUTES,
  routeCommand,
  commandResponseHint
};
