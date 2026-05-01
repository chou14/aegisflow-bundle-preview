/**
 * 仓库结构地图构建模块。
 *
 * 从采集到的证据包构建简化的结构地图，用于 LLM prompt 上下文。
 * 输出是 Markdown 格式的摘要文本，可直接嵌入 prompt。
 */

/**
 * 构建 LLM 可用的证据摘要文本。
 */
function buildEvidenceSummary(evidence) {
  const sections = [];

  // 1. 基本信息
  sections.push('## Repo 基本信息');
  if (evidence.meta) {
    const m = evidence.meta;
    sections.push(`- 全名：${m.full_name}`);
    sections.push(`- 描述：${m.description || '无'}`);
    sections.push(`- 语言：${m.language || '未知'}`);
    sections.push(`- Stars：${m.stargazers_count}`);
    sections.push(`- Topics：${(m.topics || []).join(', ') || '无'}`);
    sections.push(`- 最近更新：${m.pushed_at}`);
    sections.push(`- 许可证：${evidence.license || '未检测'}`);
    sections.push('');
  }

  // 2. 根目录结构
  sections.push('## 根目录结构');
  for (const item of (evidence.root_tree || [])) {
    const prefix = item.type === 'dir' ? '📁' : '📄';
    sections.push(`- ${prefix} ${item.name}${item.type === 'file' ? ` (${item.size || 0} bytes)` : ''}`);
  }
  sections.push('');

  // 3. 包清单
  if (Object.keys(evidence.package_manifests || {}).length > 0) {
    sections.push('## 依赖清单');
    for (const [name, content] of Object.entries(evidence.package_manifests)) {
      sections.push(`### ${name}`);
      if (content) {
        sections.push('```');
        sections.push(content.slice(0, 2000));
        sections.push('```');
      } else {
        sections.push('(无法读取)');
      }
      sections.push('');
    }
  }

  // 4. 关键目录
  if (evidence.docs_summary?.total > 0 || evidence.examples_summary?.total > 0 || evidence.src_summary?.total > 0) {
    sections.push('## 关键目录');

    if (evidence.src_summary?.total > 0) {
      const s = evidence.src_summary;
      sections.push(`### ${s.dir} (${s.total} files)`);
      sections.push(`- 文件：${s.files.slice(0, 15).join(', ') || '无'}`);
      sections.push(`- 子目录：${s.dirs.join(', ') || '无'}`);
      sections.push('');
    }

    if (evidence.docs_summary?.total > 0) {
      const d = evidence.docs_summary;
      sections.push(`### ${d.dir} (${d.total} files)`);
      sections.push(`- 文件：${d.files.slice(0, 15).join(', ') || '无'}`);
      sections.push(`- 子目录：${d.dirs.join(', ') || '无'}`);
      sections.push('');
    }

    if (evidence.examples_summary?.total > 0) {
      const e = evidence.examples_summary;
      sections.push(`### ${e.dir} (${e.total} files)`);
      sections.push(`- 文件：${e.files.slice(0, 15).join(', ') || '无'}`);
      sections.push(`- 子目录：${e.dirs.join(', ') || '无'}`);
      sections.push('');
    }
  }

  // 5. README 摘要
  if (evidence.readme) {
    sections.push('## README (前 2000 字符)');
    sections.push('```');
    sections.push(evidence.readme.slice(0, 2000));
    sections.push('```');
    sections.push('');
  }

  // 6. CI/CD
  if ((evidence.workflows || []).length > 0) {
    sections.push('## CI/CD Workflows');
    for (const wf of evidence.workflows) {
      sections.push(`- ${wf}`);
    }
    sections.push('');
  }

  // 7. 错误
  if ((evidence.errors || []).length > 0) {
    sections.push('## 采集错误');
    for (const err of evidence.errors) {
      sections.push(`- ${err.source}: ${err.error}`);
    }
    sections.push('');
  }

  return sections.join('\n');
}

/**
 * 构建用于 LLM prompt 的完整上下文。
 */
function buildPromptContext(evidence) {
  const summary = buildEvidenceSummary(evidence);
  return `以下是从 GitHub 仓库 ${evidence.target.repo} 采集的证据：

${summary}

请基于以上证据进行工程拆解分析。如果证据不足以做出判断，请在 uncertainty 中明确标注。
`;
}

/**
 * 生成初始 Mermaid DAG（fallback 用，当无法调用 LLM 时）。
 * 这不是硬编码模板——它根据实际采集到的目录结构和包清单动态生成。
 */
function generateFallbackDag(evidence) {
  const lines = ['flowchart TD'];
  const repoLabel = evidence.meta?.full_name || evidence.target?.repo || 'Repo';

  lines.push(`  Repo["${repoLabel}"] --> Readme["README"]`);

  // 入口文件
  const entryFiles = (evidence.root_tree || [])
    .filter((f) => f.type === 'file' && /^(index|main|app|server|cli)\b/i.test(f.name))
    .slice(0, 3);
  if (entryFiles.length > 0) {
    const entryNames = entryFiles.map((f) => f.name).join('/');
    lines.push(`  Readme --> Entry["${entryNames}"]`);
  } else {
    lines.push(`  Readme --> Entry["入口文件"]`);
  }

  // 关键目录
  const dirs = (evidence.root_tree || [])
    .filter((f) => f.type === 'dir')
    .slice(0, 8);
  dirs.forEach((d, i) => {
    lines.push(`  Entry --> D${i}["${d.name}"]`);
  });

  // 工程组件分类（基于目录和包清单）
  const manifestKeys = Object.keys(evidence.package_manifests || {});
  if (manifestKeys.length > 0) {
    lines.push(`  Entry --> Deps["${manifestKeys.join('/')}"]`);
    lines.push(`  Deps --> Tech["技术栈分析"]`);
  }

  // 工程思想
  lines.push(`  D0 --> Thoughts["工程思想"]`);
  lines.push(`  Thoughts --> Transfer["可迁移模式"]`);
  lines.push(`  Transfer --> PersonalOS["Personal OS 映射"]`);

  lines.push(`  PersonalOS --> Codex["Codex 深读问题"]`);
  lines.push(`  Thoughts --> Uncertainty["不确定点"]`);

  return lines.join('\n');
}

module.exports = {
  buildEvidenceSummary,
  buildPromptContext,
  generateFallbackDag
};
