const fs = require('fs');
const path = require('path');

/**
 * 更新卡片索引（cards-index.json）
 */
function updateCardsIndex(sourceCard, classification, options = {}) {
  const { root } = options;
  const indexPath = path.join(root, 'knowledge', 'index', 'cards-index.json');
  const indexDir = path.dirname(indexPath);
  fs.mkdirSync(indexDir, { recursive: true });

  let cards = [];
  try {
    cards = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  } catch (_) {
    cards = [];
  }

  const title = sourceCard.title || path.basename(sourceCard.path || '', '.md');
  const existing = cards.find(c => c.path === sourceCard.path);

  if (!existing) {
    cards.push({
      path: sourceCard.path || '',
      title,
      primaryCategory: classification.primary,
      secondaryCategories: classification.secondary || [],
      addedAt: new Date().toISOString(),
      status: 'inbox',
      publish: false
    });
  } else {
    existing.primaryCategory = existing.primaryCategory || classification.primary;
    existing.secondaryCategories = existing.secondaryCategories || classification.secondary || [];
    existing.updatedAt = new Date().toISOString();
  }

  fs.writeFileSync(indexPath, JSON.stringify(cards, null, 2), 'utf8');
  return { updated: true, totalCards: cards.length };
}

module.exports = { updateCardsIndex };
