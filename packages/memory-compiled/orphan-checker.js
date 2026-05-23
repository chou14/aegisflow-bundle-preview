// §7 gbrain P0-2: 孤立页面检测
// 找出 knowledge/ 下没有任何 typed link 指向的页面

const fs = require('fs');
const path = require('path');
const { extractLinks } = require('./typed-link-extractor');

/**
 * @param {string} knowledgeDir
 * @returns {{ allFiles: string[], orphans: string[], linked: string[] }}
 */
function findOrphans(knowledgeDir) {
  const mdFiles = [];
  const incomingRefs = new Set();

  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); }
      else if (entry.name.endsWith('.md')) {
        const rel = path.relative(knowledgeDir, full);
        mdFiles.push(rel);
        const links = extractLinks(fs.readFileSync(full, 'utf-8'));
        for (const l of links) incomingRefs.add(l.to);
      }
    }
  }

  walk(knowledgeDir);

  const orphans = mdFiles.filter(f => !incomingRefs.has(f));
  const linked = mdFiles.filter(f => incomingRefs.has(f));

  return { allFiles: mdFiles, orphans, linked };
}

module.exports = { findOrphans };
