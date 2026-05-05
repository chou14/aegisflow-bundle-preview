/**
 * Knowledge Integration Engine 主入口
 * 完成一张新拆解卡的分类、索引更新、反链生成全流程
 */
const { classifyCard } = require('./classify-card');
const { updateComponentIndex } = require('./update-component-index');
const { generateConceptPatchSuggestion } = require('./update-concept-pages');
const { updateMocBacklinks } = require('./update-moc');
const { updateCardsIndex } = require('./update-backlinks');
const { generateIntegrationReport, writeIntegrationReport } = require('./generate-integration-report');
const fs = require('fs');
const path = require('path');

class KnowledgeIntegrationEngine {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
  }

  /**
   * 执行一次完整的 Knowledge Integration
   * @param {Object} sourceCard - { path, content, frontmatter, title }
   * @returns {Object} { classification, report, writtenPath, updated }
   */
  integrate(sourceCard) {
    // 1. 分类
    const classification = classifyCard(sourceCard);

    // 2. 更新组件索引 (append-only)
    const componentIndex = updateComponentIndex(sourceCard, classification, { root: this.root });

    // 3. 生成概念页补丁建议 (suggestion_only)
    const conceptSuggestions = generateConceptPatchSuggestion(sourceCard, classification, { root: this.root });

    // 4. 更新 MOC 待确认链接 (append-only)
    const mocBacklinks = updateMocBacklinks(sourceCard, classification, { root: this.root });

    // 5. 更新 cards-index.json (append-only)
    const cardsIndex = updateCardsIndex(sourceCard, classification, { root: this.root });

    // 6. 生成 Integration Report
    const reportContent = generateIntegrationReport(sourceCard, classification, {
      componentIndex,
      conceptSuggestions,
      mocBacklinks,
      cardsIndex
    }, { root: this.root });

    // 7. 写入 Integration Report
    const written = writeIntegrationReport(reportContent, { root: this.root });

    return {
      classification,
      report: reportContent,
      writtenPath: written.path,
      updated: {
        componentIndex,
        conceptSuggestions,
        mocBacklinks,
        cardsIndex
      }
    };
  }
}

module.exports = { KnowledgeIntegrationEngine };
