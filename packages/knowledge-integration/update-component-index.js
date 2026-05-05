const fs = require('fs');
const path = require('path');

/**
 * 更新工程组件索引
 * 以 append-only 方式更新 related-repos.md 和相关 README
 */
function updateComponentIndex(sourceCard, classification, options = {}) {
  const { root } = options;
  const updated = [];

  const targets = [classification.primary, ...classification.secondary];

  for (const target of targets) {
    if (!target.startsWith('engineering-components/')) continue;

    const dirPath = path.join(root, 'knowledge', target);
    fs.mkdirSync(dirPath, { recursive: true });

    // 确保 README.md 存在
    const readmePath = path.join(dirPath, 'README.md');
    if (!fs.existsSync(readmePath)) {
      const dirName = path.basename(target);
      fs.writeFileSync(readmePath, `# ${dirName}\n\n`, 'utf8');
    }

    // 追加到 related-repos.md
    const reposPath = path.join(dirPath, 'related-repos.md');
    let content = '';
    try {
      content = fs.readFileSync(reposPath, 'utf8');
    } catch (_) {
      content = '# Related Repositories\n\n';
    }

    const title = sourceCard.title || path.basename(sourceCard.path || '', '.md');
    const entry = `- [${title}](${sourceCard.path || ''})\n`;
    if (!content.includes(sourceCard.path || '')) {
      content += entry;
      fs.writeFileSync(reposPath, content, 'utf8');
      updated.push(`${target}/related-repos.md`);
    }
  }

  return { updated };
}

module.exports = { updateComponentIndex };
