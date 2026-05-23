// §1.1.C gbrain P0-3: 内容哈希，用于幂等同步
// gbrain live-sync 承诺：相同 commit/content hash 下并发 sync 会 no-op

const crypto = require('crypto');

/**
 * @param {string} content
 * @param {'sha256'|'md5'} [algo='sha256']
 * @returns {string} hex hash
 */
function hash(content, algo = 'sha256') {
  return crypto.createHash(algo).update(content, 'utf-8').digest('hex');
}

/**
 * 短哈希（用于注释嵌入）
 * @returns {string} 12 字符 hex
 */
function shortHash(content) {
  return hash(content).slice(0, 12);
}

module.exports = { hash, shortHash };
