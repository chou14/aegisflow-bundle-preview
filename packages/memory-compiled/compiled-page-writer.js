// §7 gbrain P0-1: Compiled Truth + Timeline 写入格式
// 源自 gbrain compiled truth page 模型（上半部分: 当前最佳理解, 下半部分: evidence timeline）
// 不改动任何现有代码，作为独立模块供知识卡生成流程调用

const fs = require('fs');
const path = require('path');

/**
 * 生成或更新 compiled truth page
 * @param {string} compiledDir - knowledge/compiled/ 目录路径
 * @param {string} topic - 主题名（用作文件名）
 * @param {string} currentUnderstanding - 当前最佳理解内容
 * @returns {{ filePath: string, isNew: boolean }}
 */
function writeCompiledPage(compiledDir, topic, currentUnderstanding) {
  const safeName = topic.replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]/g, '_');
  const filePath = path.join(compiledDir, `${safeName}.md`);
  const isNew = !fs.existsSync(filePath);

  const now = new Date().toISOString().slice(0, 10);
  const page = isNew
    ? `# ${topic}: 当前最佳理解\n\n${currentUnderstanding}\n\n---\n\n# Evidence Timeline\n\n> 尚无证据追加\n`
    : updateUnderstanding(filePath, currentUnderstanding);

  fs.mkdirSync(compiledDir, { recursive: true });
  fs.writeFileSync(filePath, page, 'utf-8');
  return { filePath, isNew };
}

function updateUnderstanding(filePath, newUnderstanding) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const parts = content.split('\n---\n');
  const timeline = parts.length > 1 ? parts.slice(1).join('\n---\n') : '\n# Evidence Timeline\n';
  return `# ${parts[0].split('\n')[0]}\n\n${newUnderstanding}\n\n---\n${timeline}`;
}

/**
 * 读取 compiled truth page
 * @returns {{ topic: string, understanding: string, timeline: string } | null}
 */
function readCompiledPage(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const content = fs.readFileSync(filePath, 'utf-8');
  const parts = content.split('\n---\n');
  const topic = parts[0].split('\n')[0].replace(/^# /, '').split(':')[0].trim();
  return {
    topic,
    understanding: parts[0].replace(/^# .+\n\n/, ''),
    timeline: parts.slice(1).join('\n---\n') || ''
  };
}

module.exports = { writeCompiledPage, readCompiledPage };
