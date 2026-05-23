const fs = require('fs');
const path = require('path');

/**
 * 更新 MOC 待确认链接
 * 以 append-only 方式在 MOC 末尾追加待确认链接
 */
function updateMocBacklinks(sourceCard, classification, options = {}) {
  const { root } = options;
  const updated = [];

  const targets = [classification.primary, ...classification.secondary];

  for (const target of targets) {
    if (!target.startsWith('maps/')) continue;

    const mapsDir = path.join(root, 'knowledge', 'maps');
    fs.mkdirSync(mapsDir, { recursive: true });

    const mocName = path.basename(target);
    const mocPath = path.join(mapsDir, `${mocName}.md`);

    // 确保 MOC 文件存在
    if (!fs.existsSync(mocPath)) {
      const initContent = [
        `# ${mocName.replace(/^MOC-/, '').replace(/-/g, ' ')}`,
        '',
        '## 核心页面',
        '',
        '## 待确认新增链接',
        ''
      ].join('\n');
      fs.writeFileSync(mocPath, initContent, 'utf8');
    }

    // 追加待确认链接
    let content = fs.readFileSync(mocPath, 'utf8');
    const title = sourceCard.title || path.basename(sourceCard.path || '', '.md');
    const entry = `- [${title}](${sourceCard.path || ''}) — 自动分类，待确认\n`;

    // 追加到「待确认新增链接」节
    if (content.includes('## 待确认新增链接')) {
      if (!content.includes(sourceCard.path || '')) {
        content += entry;
      }
    } else {
      content += '\n## 待确认新增链接\n\n' + entry;
    }

    fs.writeFileSync(mocPath, content, 'utf8');
    updated.push(`${target}.md`);
  }

  return { updated };
}

module.exports = { updateMocBacklinks };
