const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * Memory Index 加载器
 * 加载知识库中所有索引文件，构建可检索的历史知识图谱
 */
class MemoryIndexLoader {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
    this.indexes = {};
    this.cards = [];
  }

  /**
   * 加载全部索引
   */
  loadAll() {
    this.loadCardsIndex();
    this.loadConceptsIndex();
    this.loadComponentsIndex();
    this.loadMapsIndex();
    return this;
  }

  loadCardsIndex() {
    const p = path.join(this.root, 'knowledge', 'index', 'cards-index.json');
    try {
      this.indexes.cards = JSON.parse(fs.readFileSync(p, 'utf8'));
      this.cards = Array.isArray(this.indexes.cards) ? this.indexes.cards : [];
    } catch (_) {
      this.indexes.cards = [];
      this.cards = [];
    }
    return this;
  }

  loadConceptsIndex() {
    const p = path.join(this.root, 'knowledge', 'memory', 'index', 'concepts-index.json');
    try {
      this.indexes.concepts = JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (_) {
      this.indexes.concepts = [];
    }
    return this;
  }

  loadComponentsIndex() {
    const p = path.join(this.root, 'knowledge', 'memory', 'index', 'components-index.json');
    try {
      this.indexes.components = JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (_) {
      this.indexes.components = [];
    }
    return this;
  }

  loadMapsIndex() {
    const p = path.join(this.root, 'knowledge', 'memory', 'index', 'repos-index.json');
    try {
      this.indexes.repos = JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (_) {
      this.indexes.repos = [];
    }
    return this;
  }

  /**
   * 按关键词检索相关历史卡片
   */
  findRelated(keywords, limit = 5) {
    const results = [];
    const kwLower = (keywords || []).map(k => k.toLowerCase());

    for (const card of this.cards) {
      let score = 0;
      const title = (card.title || '').toLowerCase();
      const tags = (card.tags || []).map(t => t.toLowerCase());
      const desc = (card.description || '').toLowerCase();

      for (const kw of kwLower) {
        if (title.includes(kw)) score += 3;
        if (tags.some(t => t.includes(kw))) score += 2;
        if (desc.includes(kw)) score += 1;
      }

      if (score > 0) {
        results.push({ ...card, relevanceScore: score });
      }
    }

    results.sort((a, b) => b.relevanceScore - a.relevanceScore);
    return results.slice(0, limit);
  }

  /**
   * 按分类检索相关卡片
   */
  findByCategory(category, limit = 10) {
    return this.cards
      .filter(c => c.category === category || (c.categories || []).includes(category))
      .slice(0, limit);
  }

  getStats() {
    return {
      totalCards: this.cards.length,
      totalConcepts: (this.indexes.concepts || []).length,
      totalComponents: (this.indexes.components || []).length
    };
  }
}

module.exports = { MemoryIndexLoader };
