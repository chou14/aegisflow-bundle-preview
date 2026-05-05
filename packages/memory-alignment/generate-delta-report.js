const fs = require('fs');
const path = require('path');
const yaml = require('yaml');

/**
 * 生成 Knowledge Delta Report
 */
function generateDeltaReport(sourceCard, comparisonResults, options = {}) {
  const { root } = options;
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const title = sourceCard.title || 'Unknown';

  const frontmatter = {
    title: `知识增量对比: ${title}`,
    type: 'knowledge_delta',
    source_card: sourceCard.path || '',
    status: 'inbox',
    publish: false,
    created: now.toISOString()
  };

  const lines = ['---'];
  lines.push(yaml.stringify(frontmatter).trim());
  lines.push('---');
  lines.push('');
  lines.push(`# 对比对象`);
  lines.push('');
  lines.push(`来源卡: \`${sourceCard.path || ''}\``);
  lines.push(`标题: ${sourceCard.title || ''}`);
  lines.push(`生成时间: ${now.toISOString()}`);
  lines.push('');

  // 已有相关知识
  lines.push('# 已有相关知识');
  lines.push('');
  if (comparisonResults.existingKnowledge && comparisonResults.existingKnowledge.length > 0) {
    for (const ek of comparisonResults.existingKnowledge) {
      lines.push(`- [${ek.title}](${ek.path}) 相关度: ${ek.relevanceScore}`);
    }
  } else {
    lines.push('无相关历史知识。');
  }
  lines.push('');

  // 新增知识
  lines.push('# 新增知识');
  lines.push('');
  if (comparisonResults.newKnowledge && comparisonResults.newKnowledge.length > 0) {
    for (const nk of comparisonResults.newKnowledge) {
      lines.push(`- [${nk.type}] ${nk.description}`);
    }
  } else {
    lines.push('未检出明显新增知识。');
  }
  lines.push('');

  // 重复内容
  lines.push('# 重复内容');
  lines.push('');
  if (comparisonResults.duplicates && comparisonResults.duplicates.length > 0) {
    for (const dup of comparisonResults.duplicates) {
      lines.push(`- [${dup.type}] ${dup.note}`);
      if (dup.relatedCards) {
        for (const rc of dup.relatedCards) {
          lines.push(`  - ${rc}`);
        }
      }
    }
  } else {
    lines.push('未检出重复内容。');
  }
  lines.push('');

  // 冲突
  lines.push('# 与历史知识冲突');
  lines.push('');
  if (comparisonResults.conflicts && comparisonResults.conflicts.length > 0) {
    for (const c of comparisonResults.conflicts) {
      lines.push(`- ${c.description}`);
    }
  } else {
    lines.push('未检出冲突。');
  }
  lines.push('');

  // 不足点
  lines.push('# 不足点');
  lines.push('');
  if (comparisonResults.gaps && comparisonResults.gaps.length > 0) {
    for (const g of comparisonResults.gaps) {
      lines.push(`- [${g.dimension}] ${g.description}`);
    }
  } else {
    lines.push('未检出明显不足。');
  }
  lines.push('');

  // 可归档位置
  lines.push('# 可归档位置');
  lines.push('');
  if (comparisonResults.archiveSuggestions && comparisonResults.archiveSuggestions.length > 0) {
    for (const as of comparisonResults.archiveSuggestions) {
      lines.push(`- \`${as.target}\` — ${as.reason}`);
    }
  }
  lines.push('');

  // 应更新的组件页
  lines.push('# 应更新的组件页');
  lines.push('');
  if (comparisonResults.componentUpdates && comparisonResults.componentUpdates.length > 0) {
    lines.push('| 文件 | 更新类型 | 原因 |');
    lines.push('|------|----------|------|');
    for (const cu of comparisonResults.componentUpdates) {
      lines.push(`| ${cu.file} | ${cu.updateType} | ${cu.reason} |`);
    }
  } else {
    lines.push('无需更新现有组件页。');
  }
  lines.push('');

  // 新增反链
  lines.push('# 应新增的反链');
  lines.push('');
  if (comparisonResults.mocBacklinks && comparisonResults.mocBacklinks.length > 0) {
    for (const bl of comparisonResults.mocBacklinks) {
      lines.push(`- ${bl.target}: ${bl.reason}`);
    }
  } else {
    lines.push('无需新增反链。');
  }
  lines.push('');

  // 后续行动
  lines.push('# 后续行动');
  lines.push('');
  if (comparisonResults.followUpActions && comparisonResults.followUpActions.length > 0) {
    for (const fa of comparisonResults.followUpActions) {
      lines.push(`- [${fa.priority}] [${fa.type}] ${fa.description}`);
    }
  } else {
    lines.push('无特殊后续行动。');
  }
  lines.push('');

  return lines.join('\n');
}

function writeDeltaReport(content, options = {}) {
  const { root } = options;
  const dateStr = new Date().toISOString().slice(0, 10);
  const deltaDir = path.join(root, 'knowledge', 'memory', 'deltas');
  const timestamp = Date.now();
  const filename = `${dateStr}-delta-${timestamp}.md`;
  const filepath = path.join(deltaDir, filename);

  fs.mkdirSync(deltaDir, { recursive: true });
  fs.writeFileSync(filepath, content, 'utf8');

  return { path: `knowledge/memory/deltas/${filename}`, absolutePath: filepath };
}

module.exports = { generateDeltaReport, writeDeltaReport };
