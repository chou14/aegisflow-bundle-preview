const URL_PATTERN = /https?:\/\/[^\s<>"')\]]+/gi;
const GITHUB_REPO_PATTERN = /^https?:\/\/github\.com\/([^/\s#?]+)\/([^/\s#?.]+)(?:[/?#].*)?$/i;
const COMMAND_PATTERN = /(?:^|\s)\/([a-zA-Z][a-zA-Z0-9_-]*)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/;

function unique(values) {
  return Array.from(new Set((values || []).filter(Boolean)));
}

function trimTrailingPunctuation(value) {
  return String(value || '').replace(/[，。！？；、,.!?:;]+$/g, '');
}

function normalizeGithubRepoUrl(url) {
  const clean = trimTrailingPunctuation(url);
  const match = clean.match(GITHUB_REPO_PATTERN);
  if (!match) return '';
  const owner = match[1].replace(/\.git$/i, '');
  const repo = match[2].replace(/\.git$/i, '');
  if (!owner || !repo) return '';
  return `https://github.com/${owner}/${repo}`;
}

function extractUrls(text) {
  return unique((String(text || '').match(URL_PATTERN) || []).map(trimTrailingPunctuation));
}

function parseSlashCommand(text) {
  const clean = String(text || '').trim();
  const match = clean.match(COMMAND_PATTERN);
  if (!match) return null;
  return {
    raw: `/${String(match[1] || '').toLowerCase()} ${String(match[2] || '').trim()}`.trim(),
    command: String(match[1] || '').toLowerCase(),
    args: String(match[2] || '').trim()
  };
}

function textFromEvent(event) {
  if (typeof event?.raw?.text === 'string') return event.raw.text;
  if (typeof event?.text === 'string') return event.text;
  if (typeof event?.message === 'string') return event.message;
  return '';
}

function extractMessage(event = {}) {
  const text = textFromEvent(event);
  const explicitLinks = Array.isArray(event?.extracted?.links) ? event.extracted.links : [];
  const links = unique([...explicitLinks, ...extractUrls(text)]);
  const githubRepos = unique(links.map(normalizeGithubRepoUrl).filter(Boolean));
  const explicitCommands = Array.isArray(event?.extracted?.commands) ? event.extracted.commands : [];
  const slashCommand = parseSlashCommand(text);
  const commands = unique([
    ...explicitCommands.map((item) => String(item || '').trim()).filter(Boolean),
    slashCommand?.raw
  ]);
  const mentionsBot = Boolean(event?.extracted?.mentionsBot || /@(aegisflow|personal\s*os|bot|机器人)/i.test(text));
  const question = /[?？]|\b(why|how|what|should|can)\b/i.test(text) || /(怎么|如何|是否|为什么|方案|建议)/.test(text);

  return {
    text,
    links,
    githubRepos,
    commands,
    slashCommand,
    mentionsBot,
    question
  };
}

module.exports = {
  extractMessage,
  extractUrls,
  normalizeGithubRepoUrl,
  parseSlashCommand
};
