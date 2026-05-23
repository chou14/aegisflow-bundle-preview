const fs = require('fs');
const path = require('path');

/**
 * 生成概念页 Patch Suggestion
 * 不覆盖现有概念页，只生成 .suggestions/ 补丁文件
 */
function generateConceptPatchSuggestion(sourceCard, classification, options = {}) {
  const { root } = options;
  const suggestions = [];

  const targets = [classification.primary, ...classification.secondary];

  for (const target of targets) {
    if (!target.startsWith('concepts/')) continue;

    const conceptDir = path.join(root, 'knowledge', target);
    fs.mkdirSync(conceptDir, { recursive: true });

    const conceptName = path.basename(target);
    const conceptPath = path.join(conceptDir, `${conceptName}.md`);

    // 确保概念页存在
    if (!fs.existsSync(conceptPath)) {
      const initContent = [
        `# ${conceptName.replace(/-/g, ' ')}`,
        '',
        '## 定义',
        '',
        '## 相关项目',
        '',
        '## 知识卡',
        '',
        '## 待确认新增链接',
        ''
      ].join('\n');
      fs.writeFileSync(conceptPath, initContent, 'utf8');
    }

    // 生成 patch suggestion
    const dateStr = new Date().toISOString().slice(0, 10);
    const suggestionDir = path.join(conceptDir, '.suggestions');
    fs.mkdirSync(suggestionDir, { recursive: true });

    const slug = (sourceCard.title || 'untitled').replace(/[^a-zA-Z0-9\u4e00-\u9fff]/g, '-').substring(0, 40);
    const suggestionFile = `${dateStr}-${slug}.patch.md`;
    const suggestionPath = path.join(suggestionDir, suggestionFile);

    const suggestionContent = [
      `# Patch Suggestion: ${sourceCard.title || 'Untitled'}`,
      '',
      `源卡: \`${sourceCard.path || ''}\``,
      `目标概念: \`${target}\``,
      `生成时间: ${new Date().toISOString()}`,
      '',
      '## 建议追加内容',
      '',
      `在「知识卡」节追加:`,
      '',
      `- [${sourceCard.title || ''}](${sourceCard.path || ''})`,
      '',
      sourceCard.summary ? `## 摘要\n\n${sourceCard.summary}\n` : ''
    ].join('\n');

    fs.writeFileSync(suggestionPath, suggestionContent, 'utf8');
    suggestions.push(`${target}/.suggestions/${suggestionFile}`);
  }

  return { suggestions };
}

module.exports = { generateConceptPatchSuggestion };
