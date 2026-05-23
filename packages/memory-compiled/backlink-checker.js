// §7 gbrain P0-2: Backlink 完整性检查
// 校验所有 typed link 的 target 是否存在对应的知识文件

const fs = require('fs');
const path = require('path');
const { extractLinks } = require('./typed-link-extractor');

/**
 * @param {string} knowledgeDir - knowledge/ 根目录
 * @returns {{ valid: object[], broken: object[], orphans: string[] }}
 */
function checkBacklinks(knowledgeDir) {
  const allLinks = [];
  const fileNames = new Set();

  // 收集所有 markdown 文件的 links
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); }
      else if (entry.name.endsWith('.md')) {
        const rel = path.relative(knowledgeDir, full);
        fileNames.add(rel);
        const links = extractLinks(fs.readFileSync(full, 'utf-8'));
        for (const l of links) allLinks.push({ ...l, sourceFile: rel });
      }
    }
  }

  walk(knowledgeDir);

  // 找出 broken links（to 指向的文件不存在）
  const valid = [];
  const broken = [];
  for (const link of allLinks) {
    if (fileNames.has(link.to) || fileNames.has(link.to + '.md')) {
      valid.push(link);
    } else {
      broken.push(link);
    }
  }

  // 找出孤立页面（没有入链的 .md 文件）
  const hasIncoming = new Set(allLinks.map(l => l.to));
  const orphans = [...fileNames].filter(f => !hasIncoming.has(f));

  return { valid, broken, orphans };
}

module.exports = { checkBacklinks };
