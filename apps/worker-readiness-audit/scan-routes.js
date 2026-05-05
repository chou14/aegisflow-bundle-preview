const fs = require('fs');
const path = require('path');

function readText(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (_) {
    return '';
  }
}

function scanRoutes(root) {
  const server = readText(path.join(root, 'server.js'));
  const publicJs = readText(path.join(root, 'public', 'personal-os.js'));
  const publicHtml = readText(path.join(root, 'public', 'personal-os.html'));
  const sources = [server, publicJs, publicHtml].join('\n');
  const required = [
    '/personal-os/readiness',
    '/personal-os/selfhost',
    '/personal-os/codex-autopilot',
    '/personal-os/plugins',
    '/api/personal-os/readiness',
    '/api/personal-os/selfhost',
    '/api/personal-os/codex-autopilot',
    '/api/personal-os/plugins'
  ];

  return required.map((route) => ({
    route,
    exists: sources.includes(route)
  }));
}

module.exports = {
  scanRoutes
};
