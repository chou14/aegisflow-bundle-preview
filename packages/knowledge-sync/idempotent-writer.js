// §1.1.C gbrain P0-3: 幂等写入器
// 同一内容哈希下重复写入 no-op，避免多个 agent/定时任务重复写

const fs = require('fs');
const path = require('path');
const { hash } = require('./content-hash');

/**
 * @param {string} filePath
 * @param {string} content
 * @returns {{ written: boolean, hash: string, reason?: string }}
 */
function writeIfChanged(filePath, content) {
  const newHash = hash(content);

  if (fs.existsSync(filePath)) {
    const existingHash = hash(fs.readFileSync(filePath, 'utf-8'));
    if (existingHash === newHash) {
      return { written: false, hash: newHash, reason: 'content unchanged' };
    }
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf-8');
  return { written: true, hash: newHash };
}

module.exports = { writeIfChanged };
