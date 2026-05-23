const fs = require('fs');
const path = require('path');
const yaml = require('yaml');

/**
 * 生成 Integration Report
 */
function generateIntegrationReport(sourceCard, classification, updateResults, options = {}) {
  const now = new Date();
  const title = sourceCard.title || 'Unknown';

  const frontmatter = {
    title: `知识归档报告: ${title}`,
    type: 'knowledge_integration_report',
    source_card: sourceCard.path || '',
    status: 'inbox',
    publish: false,
    created: now.toISOString()
  };

  const lines = ['---'];
  lines.push(yaml.stringify(frontmatter).trim());
  lines.push('---');
  lines.push('');
  lines.push('# 分类结果');
  lines.push('');
  lines.push(`## 主要分类`);
  lines.push(`- \`${classification.primary}\``);
  lines.push('');
  lines.push('## 次级分类');
  if (classification.secondary && classification.secondary.length > 0) {
    for (const s of classification.secondary) {
      lines.push(`- \`${s}\``);
    }
  } else {
    lines.push('- 无');
  }
  lines.push('');

  // 分类分数
  if (classification.allScores && Object.keys(classification.allScores).length > 0) {
    lines.push('## 分类分数');
    lines.push('');
    lines.push('| 分类 | 分数 |');
    lines.push('|------|------|');
    for (const [cat, score] of Object.entries(classification.allScores)) {
      lines.push(`| ${cat} | ${score} |`);
    }
    lines.push('');
  }

  // 应更新文件
  lines.push('# 应更新文件');
  lines.push('');

  const allUpdated = [
    ...(updateResults.componentIndex || {}).updated || [],
    ...(updateResults.mocBacklinks || {}).updated || [],
    ...(updateResults.conceptSuggestions || {}).suggestions || []
  ];

  if (allUpdated.length > 0) {
    lines.push('| 文件 | 说明 |');
    lines.push('|------|------|');
    for (const f of allUpdated) {
      lines.push(`| \`${f}\` | 自动更新 |`);
    }
  } else {
    lines.push('无文件需要更新。');
  }
  lines.push('');

  // 不进入正式知识库的内容
  lines.push('# 不进入正式知识库的内容');
  lines.push('');
  lines.push('自动生成内容均为 `publish: false`，未人工确认前不公开。');
  lines.push('');

  // 需要人工确认的内容
  lines.push('# 需要人工确认的内容');
  lines.push('');
  lines.push(`- 分类「${classification.primary}」是否正确`);
  lines.push('- 是否存在与已有知识冲突的内容');
  lines.push('- 是否应转为 publish:true');
  lines.push('');

  return lines.join('\n');
}

function writeIntegrationReport(content, options = {}) {
  const { root } = options;
  const reportDir = path.join(root, 'knowledge', 'integration-reports');
  const dateStr = new Date().toISOString().slice(0, 10);
  const timestamp = Date.now();
  const filename = `${dateStr}-integration-${timestamp}.md`;
  const filepath = path.join(reportDir, filename);

  fs.mkdirSync(reportDir, { recursive: true });
  fs.writeFileSync(filepath, content, 'utf8');

  return { path: `knowledge/integration-reports/${filename}`, absolutePath: filepath };
}

module.exports = { generateIntegrationReport, writeIntegrationReport };
