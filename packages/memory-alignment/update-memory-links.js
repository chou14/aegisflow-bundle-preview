const fs = require('fs');
const path = require('path');

/**
 * 更新记忆链接
 * 将 delta report 的建议写入索引文件
 */
function updateMemoryLinks(deltaResults, options = {}) {
  const { root } = options;
  const updated = [];

  // 更新 cards-index
  if (deltaResults.sourceCardPath) {
    const cardsIndexPath = path.join(root, 'knowledge', 'index', 'cards-index.json');
    try {
      const cards = JSON.parse(fs.readFileSync(cardsIndexPath, 'utf8'));
      const existing = cards.find(c => c.path === deltaResults.sourceCardPath);
      if (!existing) {
        cards.push({
          path: deltaResults.sourceCardPath,
          title: deltaResults.sourceTitle || '',
          addedAt: new Date().toISOString(),
          hasDelta: true,
          deltaPath: deltaResults.deltaPath
        });
        fs.writeFileSync(cardsIndexPath, JSON.stringify(cards, null, 2), 'utf8');
        updated.push('cards-index.json');
      }
    } catch (_) {
      // ignore
    }
  }

  // 更新组件 related-repos.md
  if (deltaResults.componentUpdates) {
    for (const cu of deltaResults.componentUpdates) {
      const filePath = path.join(root, cu.file);
      const dir = path.dirname(filePath);
      fs.mkdirSync(dir, { recursive: true });

      let content = '';
      try {
        content = fs.readFileSync(filePath, 'utf8');
      } catch (_) {
        content = '# Related Repositories\n\n';
      }

      const entry = `- [${deltaResults.sourceTitle || 'Untitled'}](${deltaResults.sourceCardPath || ''}) — Delta: ${deltaResults.deltaPath || ''}\n`;
      if (!content.includes(deltaResults.sourceCardPath || '')) {
        content += entry;
        fs.writeFileSync(filePath, content, 'utf8');
        updated.push(cu.file);
      }
    }
  }

  return { updated };
}

module.exports = { updateMemoryLinks };
