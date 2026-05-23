// §1.1.C gbrain P0-3: Syncable Filter
// gbrain 只索引 syncable markdown 文件，排除 .git/ .raw/ ops/ README.md index.md schema.md log.md

const EXCLUDE_DIRS = ['.git', '.raw', 'ops', 'node_modules', 'backups'];
const EXCLUDE_FILES = ['README.md', 'index.md', 'schema.md', 'log.md', 'package.json', '.gitkeep'];

/**
 * @param {string} filePath - 相对于 knowledge/ 的文件路径
 * @returns {boolean} 该文件是否应该被同步
 */
function isSyncable(filePath) {
  const parts = filePath.replace(/\\/g, '/').split('/');
  const fileName = parts[parts.length - 1];

  // 排除特定目录
  if (parts.some(p => EXCLUDE_DIRS.includes(p))) return false;

  // 排除特定文件名
  if (EXCLUDE_FILES.includes(fileName)) return false;

  // 只同步 .md .json .yaml .jsonl 文件
  const ext = fileName.split('.').pop();
  if (!['md', 'json', 'yaml', 'yml', 'jsonl'].includes(ext)) return false;

  return true;
}

module.exports = { isSyncable, EXCLUDE_DIRS, EXCLUDE_FILES };
