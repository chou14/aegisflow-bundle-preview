// §1.1.C gbrain P0-3: 重复内容检测
// 检测 knowledge/ 目录下内容哈希相同的文件对

const fs = require('fs');
const path = require('path');
const { hash } = require('./content-hash');
const { isSyncable } = require('./syncable-filter');

/**
 * @param {string} knowledgeDir
 * @returns {{ file1: string, file2: string, hash: string }[]}
 */
function findDuplicates(knowledgeDir) {
  const hashMap = new Map(); // hash -> filePath
  const duplicates = [];

  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); }
      else if (entry.name.endsWith('.md')) {
        const rel = path.relative(knowledgeDir, full);
        if (!isSyncable(rel)) continue;
        const h = hash(fs.readFileSync(full, 'utf-8'));
        if (hashMap.has(h)) {
          duplicates.push({ file1: hashMap.get(h), file2: rel, hash: h });
        } else {
          hashMap.set(h, rel);
        }
      }
    }
  }

  walk(knowledgeDir);
  return duplicates;
}

module.exports = { findDuplicates };
