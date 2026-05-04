const fs = require('fs');
const path = require('path');
const { listInbox, listCommands, listErrors } = require('./inbox-router');

function countJsonlLines(filePath) {
  if (!fs.existsSync(filePath)) return 0;
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  return raw ? raw.split(/\r?\n/).length : 0;
}

function countToday(root, relativeDir) {
  const today = new Date().toISOString().slice(0, 10);
  const dir = path.join(root, relativeDir);
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const p = path.join(current, entry.name);
      if (entry.isDirectory()) walk(p);
      if (entry.isFile() && entry.name === `${today}.jsonl`) count += countJsonlLines(p);
    }
  }
  walk(dir);
  return count;
}

function botStatus(root) {
  const inbox = listInbox(root, { limit: 20 });
  const commands = listCommands(root, { limit: 20 });
  const errors = listErrors(root, { limit: 20 });
  const pendingWechat = inbox.filter((entry) => entry.platform === 'wechat' && entry.status === 'pending').length;
  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    counts: {
      todayMessages: countToday(root, 'knowledge/inbox/channels'),
      todayCommands: countToday(root, 'runtime/botops/command-runs'),
      todayErrors: countToday(root, 'runtime/botops/errors'),
      pendingWechat,
      inboxVisible: inbox.length,
      commandRuns: commands.length
    },
    channels: Array.from(new Set(inbox.map((entry) => entry.platform).filter(Boolean))).sort(),
    latestInbox: inbox.slice(0, 8),
    latestCommands: commands.slice(0, 8),
    latestErrors: errors.slice(0, 8),
    policy: {
      noFallback: true,
      autoPublish: false,
      wechatDefault: 'pending',
      astrBotRole: 'message bridge only'
    }
  };
}

module.exports = {
  botStatus
};
