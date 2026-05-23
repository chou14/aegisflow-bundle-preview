// §7 gbrain P0-1: Evidence Timeline 追加写入
// 每次新增事实追加到 compiled truth page 下半部分的 evidence timeline
// 幂等：同一来源+同一事实哈希不会重复追加

const fs = require('fs');
const crypto = require('crypto');

/**
 * @param {string} filePath - compiled truth page 路径
 * @param {{ source: string, fact: string, credibility: string, related: string[] }} evidence
 * @returns {{ appended: boolean, hash: string }}
 */
function appendEvidence(filePath, evidence) {
  if (!fs.existsSync(filePath)) return { appended: false, hash: '', error: 'file not found' };

  const hash = crypto.createHash('sha256')
    .update(`${evidence.source}|${evidence.fact}`)
    .digest('hex').slice(0, 12);

  const content = fs.readFileSync(filePath, 'utf-8');
  if (content.includes(`<!-- evidence-hash: ${hash} -->`)) {
    return { appended: false, hash, reason: 'duplicate' };
  }

  const now = new Date().toISOString().slice(0, 10);
  const related = evidence.related ? evidence.related.map(r => `  - ${r}`).join('\n') : '';
  const entry = [
    '',
    `<!-- evidence-hash: ${hash} -->`,
    `## ${now}：来自 ${evidence.source}`,
    `- 新增事实：${evidence.fact}`,
    `- 可信度：${evidence.credibility || '未标注'}`,
    related ? `- 关联：\n${related}` : '',
    ''
  ].filter(Boolean).join('\n');

  fs.appendFileSync(filePath, entry, 'utf-8');
  return { appended: true, hash };
}

module.exports = { appendEvidence };
