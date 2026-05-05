/**
 * Memory Alignment Engine 主入口
 * 完成一张新拆解卡和历史知识的纵向对比全流程
 */
const { MemoryIndexLoader } = require('./load-memory-index');
const { buildEvidencePack } = require('./build-evidence-pack');
const { compareWithHistory } = require('./compare-with-history');
const { generateDeltaReport, writeDeltaReport } = require('./generate-delta-report');
const { updateMemoryLinks } = require('./update-memory-links');
const fs = require('fs');
const path = require('path');

class MemoryAlignmentEngine {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
    this.indexLoader = new MemoryIndexLoader({ root: this.root });
  }

  /**
   * 执行一次完整的 Memory Alignment
   * @param {Object} sourceCard - { path, content, frontmatter, title }
   * @returns {Object} { deltaReport, results, writtenPath }
   */
  align(sourceCard) {
    // 1. 加载 Memory Index
    this.indexLoader.loadAll();

    // 2. 构建 Evidence Pack
    const keywords = this._extractKeywords(sourceCard);
    const historicalCards = this.indexLoader.findRelated(keywords, 5);
    const evidencePack = buildEvidencePack({
      sourceCard,
      sourceCardPath: sourceCard.path,
      historicalCards,
      root: this.root
    });

    // 3. 执行纵向对比
    const results = compareWithHistory(evidencePack);

    // 4. 生成 Delta Report
    const deltaContent = generateDeltaReport(sourceCard, results, { root: this.root });

    // 5. 写入 Delta Report
    const written = writeDeltaReport(deltaContent, { root: this.root });

    // 6. 更新记忆链接
    updateMemoryLinks({
      sourceCardPath: sourceCard.path,
      sourceTitle: sourceCard.title || '',
      deltaPath: written.path,
      componentUpdates: results.componentUpdates,
      mocBacklinks: results.mocBacklinks
    }, { root: this.root });

    return {
      deltaReport: deltaContent,
      results,
      writtenPath: written.path,
      evidencePack
    };
  }

  _extractKeywords(sourceCard) {
    const words = [];
    const text = (sourceCard.content || '') + ' ' + (sourceCard.title || '');
    const patterns = [/\w{4,}/g];
    for (const p of patterns) {
      const matches = text.match(p);
      if (matches) words.push(...matches);
    }
    return [...new Set(words)].slice(0, 15);
  }

  getStats() {
    return this.indexLoader.getStats();
  }
}

module.exports = { MemoryAlignmentEngine };
