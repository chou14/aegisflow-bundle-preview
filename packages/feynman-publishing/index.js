const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const YAML = require('yaml');

function nowIso() {
  return new Date().toISOString();
}

function dateKey(input) {
  return String(input || nowIso()).slice(0, 10);
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function readText(filePath, fallback = '') {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (_) {
    return fallback;
  }
}

function writeText(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, value.endsWith('\n') ? value : `${value}\n`);
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function writeJson(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + '\n');
}

function relative(root, target) {
  return path.relative(root, target).replace(/\\/g, '/');
}

function sha(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function slug(value, fallback = 'feynman-output') {
  const cleaned = String(value || '')
    .normalize('NFKD')
    .replace(/[^\w\s.-]/g, '')
    .trim()
    .replace(/[\s_.]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 80);
  if (cleaned) return cleaned;
  return `${fallback}-${sha(value || fallback).slice(0, 8)}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseMarkdown(filePath) {
  const raw = readText(filePath, '');
  const match = raw.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!match) {
    return { frontmatter: {}, body: raw, raw };
  }
  let frontmatter = {};
  try {
    frontmatter = YAML.parse(match[1]) || {};
  } catch (_) {
    frontmatter = {};
  }
  return {
    frontmatter,
    body: raw.slice(match[0].length),
    raw
  };
}

function renderFrontmatter(fields) {
  return `---\n${YAML.stringify(fields).trim()}\n---\n\n`;
}

function titleFromMarkdown(filePath, raw) {
  const parsed = parseMarkdown(filePath);
  if (parsed.frontmatter.title) return String(parsed.frontmatter.title);
  const title = (raw.match(/^#\s+(.+)$/m) || [])[1];
  return title ? title.trim() : path.basename(filePath, path.extname(filePath));
}

function listFiles(root, predicate, depth = 0, maxDepth = 6) {
  if (!fs.existsSync(root) || depth > maxDepth) return [];
  const out = [];
  for (const name of fs.readdirSync(root)) {
    const fullPath = path.join(root, name);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      out.push(...listFiles(fullPath, predicate, depth + 1, maxDepth));
    } else if (!predicate || predicate(fullPath, stat)) {
      out.push(fullPath);
    }
  }
  return out;
}

function appendJsonl(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.appendFileSync(filePath, JSON.stringify(value) + '\n');
}

class FeynmanPublishingEngine {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
    this.baseRoot = path.join(this.root, 'knowledge', 'feynman');
    this.taskRoot = path.join(this.baseRoot, 'tasks');
    this.draftRoot = path.join(this.baseRoot, 'drafts');
    this.reviewedRoot = path.join(this.baseRoot, 'reviewed');
    this.publishedRoot = path.join(this.baseRoot, 'published');
    this.feedbackRoot = path.join(this.baseRoot, 'feedback');
    this.runtimeDryRunRoot = path.join(this.root, 'runtime', 'feishu-dryrun');
    this.publicOutputRoot = path.join(this.root, 'knowledge', 'outputs', 'public-blog');
    this.publicSiteRoot = path.join(this.root, 'public-site');
    this.publicContentRoot = path.join(this.publicSiteRoot, 'content');
    this.publicDistRoot = path.join(this.publicSiteRoot, 'dist');
    this.eventLog = path.join(this.baseRoot, 'events.jsonl');
    this.ensureLayout();
  }

  ensureLayout() {
    [
      this.baseRoot,
      this.taskRoot,
      this.draftRoot,
      this.reviewedRoot,
      this.publishedRoot,
      this.feedbackRoot,
      this.runtimeDryRunRoot,
      this.publicOutputRoot,
      path.join(this.publicOutputRoot, 'feynman'),
      path.join(this.publicOutputRoot, 'engineering-decomposition'),
      path.join(this.publicOutputRoot, 'product-thinking'),
      path.join(this.publicOutputRoot, 'ai-tooling'),
      path.join(this.publicOutputRoot, 'embodied-terminal-service'),
      this.publicSiteRoot,
      this.publicContentRoot,
      this.publicDistRoot,
      path.join(this.publicContentRoot, 'posts'),
      path.join(this.publicContentRoot, 'maps'),
      path.join(this.publicContentRoot, 'projects'),
      path.join(this.publicContentRoot, 'feynman'),
      path.join(this.publicContentRoot, 'engineering-decomposition')
    ].forEach(ensureDir);
    this.ensurePublicBasePages();
  }

  ensurePublicBasePages() {
    const pages = {
      'index.md': [
        '---',
        'title: "AegisFlow Public Knowledge Blog"',
        'type: public_home',
        'publish: true',
        'sensitivity: public',
        'source_refs:',
        '  - "public-site/content"',
        '---',
        '',
        '# AegisFlow Public Knowledge Blog',
        '',
        '公开站只同步通过发布门禁的知识拆解、费曼输出和项目复盘。',
        ''
      ].join('\n'),
      'about.md': [
        '---',
        'title: "About"',
        'type: public_about',
        'publish: true',
        'sensitivity: public',
        'source_refs:',
        '  - "public-site/content"',
        '---',
        '',
        '# About',
        '',
        '这是一个由 Personal OS 输出闭环驱动的公开知识拆解站。',
        ''
      ].join('\n'),
      'projects.md': [
        '---',
        'title: "Projects"',
        'type: public_projects',
        'publish: true',
        'sensitivity: public',
        'source_refs:',
        '  - "public-site/content"',
        '---',
        '',
        '# Projects',
        '',
        '这里索引可公开的工程项目复盘。',
        ''
      ].join('\n'),
      'maps.md': [
        '---',
        'title: "Knowledge Maps"',
        'type: public_maps',
        'publish: true',
        'sensitivity: public',
        'source_refs:',
        '  - "public-site/content"',
        '---',
        '',
        '# Knowledge Maps',
        '',
        '这里索引可公开的知识地图和 Mermaid DAG。',
        ''
      ].join('\n')
    };

    for (const [name, content] of Object.entries(pages)) {
      const filePath = path.join(this.publicContentRoot, name);
      if (!fs.existsSync(filePath)) writeText(filePath, content);
    }
  }

  collectSourceCandidates(limit = 50) {
    const roots = [
      { type: 'daily_reading', root: path.join(this.root, 'knowledge', 'daily-reading') },
      { type: 'engineering_component', root: path.join(this.root, 'knowledge', 'engineering-components') },
      { type: 'learning_system', root: path.join(this.root, 'knowledge', 'learning-system') },
      { type: 'knowledge_base', root: path.join(this.root, 'knowledge-base', 'content') }
    ];
    const files = [];
    for (const item of roots) {
      for (const filePath of listFiles(item.root, (p) => p.endsWith('.md') && !p.includes('/feynman/'))) {
        const stat = fs.statSync(filePath);
        const raw = readText(filePath, '');
        files.push({
          type: item.type,
          title: titleFromMarkdown(filePath, raw),
          path: relative(this.root, filePath),
          updatedAt: stat.mtime.toISOString(),
          size: stat.size,
          hasMermaid: /```mermaid\n/i.test(raw),
          excerpt: raw.replace(/^---\n[\s\S]*?\n---\n?/, '').replace(/\s+/g, ' ').trim().slice(0, 220)
        });
      }
    }
    files.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    return files.slice(0, limit);
  }

  generateOutputTask(input = {}) {
    const day = dateKey(input.date);
    const candidates = this.collectSourceCandidates(80);
    const preferredPath = input.sourceRef || input.source || input.sourcePath;
    const source = preferredPath
      ? candidates.find((candidate) => candidate.path === preferredPath) || {
        type: 'manual',
        path: preferredPath,
        title: input.topic || path.basename(preferredPath, path.extname(preferredPath)),
        updatedAt: nowIso(),
        hasMermaid: false,
        excerpt: ''
      }
      : candidates[0];

    if (!source) {
      throw new Error('No source knowledge card found for Feynman output task');
    }

    const topic = String(input.topic || source.title || 'Feynman output').trim();
    const task = {
      id: `feynman_task_${day}_${sha(`${topic}:${source.path}`).slice(0, 8)}`,
      date: day,
      topic,
      status: 'ready',
      output_type: 'feynman_output',
      source_refs: [source.path],
      target_audience: input.audience || '普通 Java 程序员',
      required_sections: [
        '问题',
        '重要性',
        '第一性原理',
        'Mermaid 图',
        '工程例子',
        '不确定点',
        '实践动作'
      ],
      publish: false,
      sensitivity: 'internal',
      createdAt: nowIso(),
      recommendation: `把「${topic}」讲成一个能被普通 Java 程序员复述的工程故事。`,
      candidate: source,
      debt_signals: this.outputDebt({ write: false }).summary
    };

    const taskPath = path.join(this.taskRoot, `${day}-${slug(topic, 'task')}.json`);
    writeJson(taskPath, task);
    appendJsonl(this.eventLog, { type: 'feynman.task.generated', id: task.id, path: relative(this.root, taskPath), at: nowIso() });
    if (input.dryRun) {
      return { ok: true, dryRun: true, task, taskPath: relative(this.root, taskPath), candidates: candidates.slice(0, 8) };
    }
    return { ok: true, task, taskPath: relative(this.root, taskPath), candidates: candidates.slice(0, 8) };
  }

  createDraft(input = {}) {
    const day = dateKey(input.date);
    const taskResult = input.task
      ? { task: input.task }
      : this.generateOutputTask({
        date: day,
        topic: input.topic,
        sourceRef: input.sourceRef || input.sourcePath,
        audience: input.audience
      });
    const task = taskResult.task;
    const sourceRef = (input.sourceRefs && input.sourceRefs[0]) || (task.source_refs && task.source_refs[0]);
    const sourcePath = sourceRef ? path.join(this.root, sourceRef) : '';
    const sourceRaw = sourcePath ? readText(sourcePath, '') : '';
    const sourceExcerpt = sourceRaw
      .replace(/^---\n[\s\S]*?\n---\n?/, '')
      .split(/\n/)
      .filter((line) => line.trim() && !line.trim().startsWith('```'))
      .slice(0, 8)
      .join(' ')
      .replace(/\s+/g, ' ')
      .slice(0, 600);
    const title = String(input.title || `用费曼方法讲清楚：${task.topic}`).trim();
    const draftId = `feynman_${day}_${sha(`${title}:${sourceRef}`).slice(0, 8)}`;
    const draftPath = path.join(this.draftRoot, `${day}-${slug(title, 'feynman')}.md`);
    const frontmatter = renderFrontmatter({
      title,
      type: 'feynman_output',
      status: 'draft',
      publish: false,
      sensitivity: 'internal',
      created: day,
      source_refs: task.source_refs,
      tags: ['feynman', 'learning-output'],
      audience: task.target_audience,
      draft_id: draftId
    });
    const body = [
      `# ${title}`,
      '',
      '## 我今天试图讲清楚什么',
      '',
      task.recommendation,
      '',
      '## 这个问题为什么重要',
      '',
      `如果「${task.topic}」只能停留在收藏或摘要里，它就没有进入可迁移的工程判断。费曼输出要求我把它讲到别人能复述、能质疑、能拿去改一个真实系统。`,
      '',
      '## 第一性原理',
      '',
      '- 输入不是知识，能被解释、预测和使用的结构才是知识。',
      '- 一个概念要落地，必须同时回答：它解决什么问题、约束是什么、失败时会怎样。',
      '- 输出默认保持私有，只有通过 source_refs、敏感扫描和 publish gate 才能公开。',
      '',
      '## Mermaid 图',
      '',
      '```mermaid',
      'flowchart TD',
      '  A[原始知识卡] --> B[提炼问题]',
      '  B --> C[第一性原理]',
      '  C --> D[工程例子]',
      '  D --> E[实践动作]',
      '  E --> F[反馈回写]',
      '```',
      '',
      '## 工程/产品例子',
      '',
      sourceExcerpt
        ? `参考来源里最有价值的线索是：${sourceExcerpt}`
        : `把「${task.topic}」放到 Personal OS 里，它至少要能影响一个任务、一个页面或一个验收脚本。`,
      '',
      '## 我原来哪里没懂',
      '',
      '- 容易把“读过”误判成“理解”。',
      '- 容易跳过边界条件、失败路径和真实验收。',
      '',
      '## 现在能讲清楚到什么程度',
      '',
      `我可以把「${task.topic}」讲成：从一个具体问题出发，找到底层机制，画出数据/行动流，再落到一个可验收的工程动作。`,
      '',
      '## 仍然不确定的点',
      '',
      '- 哪些细节需要更多真实项目数据验证。',
      '- 这套解释在不同读者背景下是否足够清晰。',
      '',
      '## 是否适合公开',
      '',
      '- 当前状态：不适合直接公开。',
      '- 公开前必须改为 `publish:true`、`sensitivity: public`，并通过敏感信息扫描。',
      '',
      '## 下一步实践',
      '',
      `把这个解释压缩成一张面向「${task.target_audience}」的知识卡，并找一个真实任务验证它是否能指导行动。`,
      ''
    ].join('\n');

    writeText(draftPath, frontmatter + body);
    appendJsonl(this.eventLog, { type: 'feynman.draft.created', id: draftId, path: relative(this.root, draftPath), at: nowIso() });
    return {
      ok: true,
      draft: {
        id: draftId,
        title,
        date: day,
        path: relative(this.root, draftPath),
        source_refs: task.source_refs,
        publish: false,
        sensitivity: 'internal'
      },
      task
    };
  }

  listDrafts() {
    return this.listMarkdownWithMeta(this.draftRoot);
  }

  listReviewed() {
    return this.listMarkdownWithMeta(this.reviewedRoot);
  }

  listPublished() {
    return this.listMarkdownWithMeta(this.publishedRoot);
  }

  listMarkdownWithMeta(dirPath) {
    return listFiles(dirPath, (p) => p.endsWith('.md')).map((filePath) => {
      const parsed = parseMarkdown(filePath);
      const stat = fs.statSync(filePath);
      const title = parsed.frontmatter.title || titleFromMarkdown(filePath, parsed.raw);
      return {
        title,
        status: parsed.frontmatter.status || 'unknown',
        publish: parsed.frontmatter.publish === true,
        sensitivity: parsed.frontmatter.sensitivity || 'internal',
        source_refs: Array.isArray(parsed.frontmatter.source_refs) ? parsed.frontmatter.source_refs : [],
        path: relative(this.root, filePath),
        updatedAt: stat.mtime.toISOString(),
        ageDays: Math.max(0, Math.floor((Date.now() - stat.mtimeMs) / 86400000)),
        hasMermaid: /```mermaid\n/i.test(parsed.raw)
      };
    }).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  }

  outputDebt(options = {}) {
    const candidates = this.collectSourceCandidates(30);
    const drafts = this.listDrafts();
    const reviewed = this.listReviewed();
    const published = this.listPublished();
    const usedSources = new Set([...drafts, ...reviewed, ...published].flatMap((item) => item.source_refs || []));
    const openCandidates = candidates
      .filter((candidate) => !usedSources.has(candidate.path))
      .slice(0, 10)
      .map((candidate) => ({
        ...candidate,
        debtDays: Math.max(0, Math.floor((Date.now() - new Date(candidate.updatedAt).getTime()) / 86400000)),
        suggestedAction: candidate.hasMermaid ? '生成费曼草稿并保留 Mermaid 解释链路' : '先补一张 Mermaid 机制图，再生成费曼草稿'
      }));
    const stuckDrafts = drafts.filter((draft) => draft.ageDays >= 3 || draft.status === 'draft');
    const latestPublishedAt = published[0]?.updatedAt || null;
    const daysSincePublished = latestPublishedAt
      ? Math.max(0, Math.floor((Date.now() - new Date(latestPublishedAt).getTime()) / 86400000))
      : null;
    const summary = {
      candidateCount: openCandidates.length,
      draftCount: drafts.length,
      reviewedCount: reviewed.length,
      publishedCount: published.length,
      stuckDraftCount: stuckDrafts.length,
      daysSincePublished,
      nextAction: openCandidates[0]
        ? `今天讲清楚：${openCandidates[0].title}`
        : stuckDrafts[0]
          ? `复审卡住的草稿：${stuckDrafts[0].title}`
          : '没有明显输出债务'
    };
    const debt = {
      ok: true,
      generatedAt: nowIso(),
      summary,
      candidates: openCandidates,
      drafts,
      reviewed,
      published,
      stuckDrafts
    };
    if (options.write !== false) {
      writeJson(path.join(this.baseRoot, 'output-debt.json'), debt);
      writeText(path.join(this.baseRoot, 'output-debt.md'), this.renderOutputDebtMarkdown(debt));
    }
    return debt;
  }

  renderOutputDebtMarkdown(debt) {
    const lines = [
      renderFrontmatter({
        title: 'Feynman Output Debt',
        type: 'feynman_output_debt',
        status: 'active',
        publish: false,
        sensitivity: 'internal',
        source_refs: ['knowledge/daily-reading', 'knowledge/engineering-components', 'knowledge/learning-system'],
        generated: debt.generatedAt
      }).trim(),
      '',
      '# Feynman Output Debt',
      '',
      `- Candidate topics: ${debt.summary.candidateCount}`,
      `- Drafts: ${debt.summary.draftCount}`,
      `- Reviewed: ${debt.summary.reviewedCount}`,
      `- Published: ${debt.summary.publishedCount}`,
      `- Stuck drafts: ${debt.summary.stuckDraftCount}`,
      `- Next action: ${debt.summary.nextAction}`,
      '',
      '## 待输出主题',
      '',
      ...(debt.candidates.length ? debt.candidates.map((item) => `- ${item.title} (${item.path}) -> ${item.suggestedAction}`) : ['- 暂无待输出主题。']),
      '',
      '## 卡住的草稿',
      '',
      ...(debt.stuckDrafts.length ? debt.stuckDrafts.map((item) => `- ${item.title} (${item.path}) -> 复审或改写`) : ['- 暂无卡住草稿。']),
      ''
    ];
    return lines.join('\n');
  }

  scanSensitiveContent(input = {}) {
    const targets = [];
    if (input.content != null) {
      targets.push({ label: input.label || 'inline-content', content: String(input.content) });
    }
    for (const p of input.paths || []) {
      const abs = path.isAbsolute(p) ? p : path.join(this.root, p);
      if (!fs.existsSync(abs)) continue;
      const stat = fs.statSync(abs);
      if (stat.isDirectory()) {
        for (const filePath of listFiles(abs, (candidate) => /\.(md|json|yaml|yml|txt)$/i.test(candidate))) {
          targets.push({ label: relative(this.root, filePath), content: readText(filePath, '') });
        }
      } else {
        targets.push({ label: path.isAbsolute(p) ? p : relative(this.root, abs), content: readText(abs, '') });
      }
    }
    if (!targets.length) {
      targets.push({ label: 'knowledge/feynman', content: listFiles(this.baseRoot, (p) => /\.(md|json)$/i.test(p)).map((p) => readText(p, '')).join('\n') });
    }

    const patterns = [
      { type: 'api_key', pattern: /(?:api[_-]?key|secret|password)\s*[:=]\s*["']?[^"'\s]{8,}/i },
      { type: 'openai_key', pattern: /sk-[A-Za-z0-9_-]{30,}/ },
      { type: 'aws_access_key', pattern: /AKIA[0-9A-Z]{16}/ },
      { type: 'private_key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
      { type: 'customer_private_data', pattern: /客户(姓名|手机号|身份证|合同|报价)|customer[_ -]?(secret|private|phone|id)/i },
      { type: 'intranet_detail', pattern: /\b(?:10|172\.(?:1[6-9]|2\d|3[0-1])|192\.168)\.\d{1,3}\.\d{1,3}\b|内网地址|堡垒机/ },
      { type: 'private_health', pattern: /病历|诊断结果|处方|private_health/i },
      { type: 'team_negative_signal', pattern: /态度差|不靠谱|没责任心|能力不行|team_negative_signal/i }
    ];
    const violations = [];
    for (const target of targets) {
      for (const item of patterns) {
        const match = target.content.match(item.pattern);
        if (match) {
          violations.push({
            target: target.label,
            type: item.type,
            sample: String(match[0]).slice(0, 80)
          });
        }
      }
    }
    return {
      ok: violations.length === 0,
      scanned: targets.length,
      violations
    };
  }

  reviewDraft(input = {}) {
    const relPath = input.path || input.draftPath;
    if (!relPath) throw new Error('draft path is required');
    const absPath = path.isAbsolute(relPath) ? relPath : path.join(this.root, relPath);
    const parsed = parseMarkdown(absPath);
    const scan = this.scanSensitiveContent({ paths: [absPath] });
    const review = {
      reviewedAt: nowIso(),
      draft: path.isAbsolute(relPath) ? absPath : relative(this.root, absPath),
      readyForPublic: scan.ok && parsed.frontmatter.publish === true && parsed.frontmatter.sensitivity === 'public',
      checks: {
        hasSourceRefs: Array.isArray(parsed.frontmatter.source_refs) && parsed.frontmatter.source_refs.length > 0,
        hasMermaid: /```mermaid\n/i.test(parsed.raw),
        publishGate: parsed.frontmatter.publish === true && parsed.frontmatter.sensitivity === 'public',
        sensitiveScanPassed: scan.ok
      },
      scan,
      publish: false
    };
    const reviewPath = path.join(this.feedbackRoot, `${dateKey()}-${slug(path.basename(absPath, '.md'), 'review')}.json`);
    writeJson(reviewPath, review);
    return { ok: review.readyForPublic || scan.ok, review, reviewPath: relative(this.root, reviewPath) };
  }

  promoteToPublic(input = {}) {
    const relPath = input.path || input.draftPath;
    if (!relPath) throw new Error('draft path is required');
    const absPath = path.isAbsolute(relPath) ? relPath : path.join(this.root, relPath);
    const parsed = parseMarkdown(absPath);
    const fm = {
      ...parsed.frontmatter,
      status: input.status || 'reviewed',
      publish: input.publish === true || parsed.frontmatter.publish === true,
      sensitivity: input.sensitivity || parsed.frontmatter.sensitivity || 'internal',
      reviewed_at: nowIso()
    };
    if (input.approvePublic === true) {
      fm.publish = true;
      fm.sensitivity = 'public';
      fm.status = 'reviewed';
    }
    if (!Array.isArray(fm.source_refs) || !fm.source_refs.length) {
      throw new Error('publish gate requires source_refs');
    }
    const nextRaw = renderFrontmatter(fm) + parsed.body.trim() + '\n';
    const scan = this.scanSensitiveContent({ content: nextRaw, label: relPath });
    if (!scan.ok) {
      return { ok: false, promoted: false, reason: 'sensitive_scan_failed', scan };
    }
    const targetRoot = fm.publish === true && fm.sensitivity === 'public' ? this.publishedRoot : this.reviewedRoot;
    const targetPath = path.join(targetRoot, path.basename(absPath));
    writeText(targetPath, nextRaw);
    appendJsonl(this.eventLog, { type: 'feynman.draft.promoted', path: relative(this.root, targetPath), public: fm.publish === true && fm.sensitivity === 'public', at: nowIso() });
    return {
      ok: true,
      promoted: true,
      publicReady: fm.publish === true && fm.sensitivity === 'public',
      path: relative(this.root, targetPath),
      scan
    };
  }

  eligibleForPublish(filePath) {
    const parsed = parseMarkdown(filePath);
    const fm = parsed.frontmatter;
    const allowedTypes = new Set(['feynman_output', 'engineering_decomposition', 'product_thinking', 'public_project_review']);
    const sourceRefs = Array.isArray(fm.source_refs) ? fm.source_refs : [];
    const scan = this.scanSensitiveContent({ paths: [filePath] });
    const eligible = fm.publish === true
      && fm.sensitivity === 'public'
      && sourceRefs.length > 0
      && allowedTypes.has(String(fm.type || ''))
      && scan.ok;
    return {
      eligible,
      reason: eligible
        ? 'publishable'
        : !scan.ok
          ? 'sensitive_scan_failed'
          : fm.publish !== true
            ? 'publish_not_true'
            : fm.sensitivity !== 'public'
              ? 'sensitivity_not_public'
              : !sourceRefs.length
                ? 'missing_source_refs'
                : 'type_not_allowed',
      frontmatter: fm,
      scan
    };
  }

  syncPublishableNotes() {
    this.ensureLayout();
    const sources = [
      this.reviewedRoot,
      this.publishedRoot,
      path.join(this.publicOutputRoot, 'feynman'),
      path.join(this.publicOutputRoot, 'engineering-decomposition'),
      path.join(this.publicOutputRoot, 'product-thinking'),
      path.join(this.publicOutputRoot, 'ai-tooling'),
      path.join(this.publicOutputRoot, 'embodied-terminal-service')
    ];
    const files = sources.flatMap((dir) => listFiles(dir, (p) => p.endsWith('.md')));
    const targetDir = path.join(this.publicContentRoot, 'feynman');
    ensureDir(targetDir);
    for (const existing of listFiles(targetDir, (p) => p.endsWith('.md'))) {
      fs.unlinkSync(existing);
    }
    const copied = [];
    const skipped = [];
    for (const filePath of files) {
      const gate = this.eligibleForPublish(filePath);
      if (!gate.eligible) {
        skipped.push({ path: relative(this.root, filePath), reason: gate.reason });
        continue;
      }
      const parsed = parseMarkdown(filePath);
      const name = `${slug(gate.frontmatter.title || path.basename(filePath, '.md'), 'post')}.md`;
      const targetPath = path.join(targetDir, name);
      writeText(targetPath, parsed.raw);
      copied.push({
        source: relative(this.root, filePath),
        target: relative(this.root, targetPath),
        title: gate.frontmatter.title || path.basename(filePath, '.md')
      });
    }
    const manifest = {
      ok: true,
      generatedAt: nowIso(),
      copied,
      skipped,
      policy: {
        require_publish_true: true,
        require_sensitivity_public: true,
        require_source_refs: true,
        require_sensitive_scan: true
      }
    };
    writeJson(path.join(this.publicSiteRoot, 'sync-manifest.json'), manifest);
    return manifest;
  }

  buildPublicSite() {
    this.ensureLayout();
    const scan = this.scanSensitiveContent({ paths: [this.publicContentRoot] });
    if (!scan.ok) {
      return { ok: false, built: false, reason: 'sensitive_scan_failed', scan };
    }
    const pages = listFiles(this.publicContentRoot, (p) => p.endsWith('.md'));
    const built = [];
    for (const filePath of pages) {
      const parsed = parseMarkdown(filePath);
      const rel = relative(this.publicContentRoot, filePath);
      const outRel = rel.replace(/\.md$/, '.html');
      const outPath = path.join(this.publicDistRoot, outRel);
      writeText(outPath, this.renderHtmlPage(parsed.frontmatter.title || path.basename(filePath, '.md'), parsed.body, rel));
      built.push({ source: relative(this.root, filePath), output: relative(this.root, outPath) });
    }
    const posts = built.filter((item) => item.source.includes('/feynman/') || item.source.includes('/posts/'));
    writeText(path.join(this.publicDistRoot, 'index.html'), this.renderHomePage(posts));
    const manifest = {
      ok: true,
      built: true,
      generatedAt: nowIso(),
      pages: built,
      postCount: posts.length,
      scan
    };
    writeJson(path.join(this.publicDistRoot, 'build-manifest.json'), manifest);
    return manifest;
  }

  renderMarkdownBody(markdown) {
    const lines = String(markdown || '').split(/\r?\n/);
    const html = [];
    let inCode = false;
    let codeLang = '';
    for (const line of lines) {
      const codeMatch = line.match(/^```(\w+)?/);
      if (codeMatch) {
        if (!inCode) {
          inCode = true;
          codeLang = codeMatch[1] || '';
          html.push(`<pre class="code ${escapeHtml(codeLang)}"><code>`);
        } else {
          inCode = false;
          html.push('</code></pre>');
        }
        continue;
      }
      if (inCode) {
        html.push(escapeHtml(line));
      } else if (/^#\s+/.test(line)) {
        html.push(`<h1>${escapeHtml(line.replace(/^#\s+/, ''))}</h1>`);
      } else if (/^##\s+/.test(line)) {
        html.push(`<h2>${escapeHtml(line.replace(/^##\s+/, ''))}</h2>`);
      } else if (/^-\s+/.test(line)) {
        html.push(`<p class="list-item">- ${escapeHtml(line.replace(/^-\s+/, ''))}</p>`);
      } else if (line.trim()) {
        html.push(`<p>${escapeHtml(line)}</p>`);
      }
    }
    return html.join('\n');
  }

  renderHtmlPage(title, markdown, sourceRel) {
    return [
      '<!doctype html>',
      '<html lang="zh-CN">',
      '<head>',
      '  <meta charset="utf-8" />',
      '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
      `  <title>${escapeHtml(title)}</title>`,
      '  <link rel="stylesheet" href="/site.css" />',
      '</head>',
      '<body>',
      '  <header class="site-header"><a href="/index.html">AegisFlow Public Knowledge</a></header>',
      '  <main class="site-main">',
      this.renderMarkdownBody(markdown),
      `  <p class="source">Source: ${escapeHtml(sourceRel)}</p>`,
      '  </main>',
      '</body>',
      '</html>'
    ].join('\n');
  }

  renderHomePage(posts) {
    writeText(path.join(this.publicDistRoot, 'site.css'), [
      'body{font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:0;background:#f7f8f5;color:#1f2a2e;}',
      '.site-header{padding:20px 28px;border-bottom:1px solid #d9ded8;background:#fff;}',
      '.site-header a{color:#173b40;text-decoration:none;font-weight:700;}',
      '.site-main{max-width:860px;margin:0 auto;padding:32px 20px 64px;}',
      'h1{font-size:34px;line-height:1.15;margin:0 0 16px;}',
      'h2{font-size:22px;margin-top:28px;}',
      'p{line-height:1.7;}',
      '.post-list{display:grid;gap:12px;margin-top:24px;}',
      '.post-item{display:block;padding:14px 16px;border:1px solid #d9ded8;background:#fff;border-radius:8px;text-decoration:none;color:#173b40;}',
      'pre{overflow:auto;background:#182226;color:#edf7f2;padding:14px;border-radius:8px;}',
      '.source{margin-top:32px;color:#627073;font-size:13px;}'
    ].join('\n'));
    return [
      '<!doctype html>',
      '<html lang="zh-CN">',
      '<head>',
      '  <meta charset="utf-8" />',
      '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
      '  <title>AegisFlow Public Knowledge Blog</title>',
      '  <link rel="stylesheet" href="/site.css" />',
      '</head>',
      '<body>',
      '  <header class="site-header"><a href="/index.html">AegisFlow Public Knowledge</a></header>',
      '  <main class="site-main">',
      '    <h1>AegisFlow Public Knowledge Blog</h1>',
      '    <p>这里只有通过 publish gate 的公开知识输出。私有 inbox、团队风险、健康隐私、客户信息、API key 和内网细节不会进入这里。</p>',
      '    <section class="post-list">',
      posts.length
        ? posts.map((post) => `      <a class="post-item" href="/${escapeHtml(post.output.replace(/^public-site\/dist\//, ''))}">${escapeHtml(post.source.replace(/^public-site\/content\//, ''))}</a>`).join('\n')
        : '      <p>暂无公开文章。</p>',
      '    </section>',
      '  </main>',
      '</body>',
      '</html>'
    ].join('\n');
  }

  writeFeishuDryRun(type, payload) {
    const day = dateKey();
    const filePath = path.join(this.runtimeDryRunRoot, `${day}-feynman-${type}.json`);
    const card = {
      type: `feynman_${type}`,
      title: payload.title || 'Feynman Output',
      elements: payload.elements || [],
      payload,
      publish: false,
      generatedAt: nowIso()
    };
    writeJson(filePath, card);
    return { ok: true, dryRun: true, file: relative(this.root, filePath), card };
  }

  handleCommand(command) {
    const action = String(command.action || 'today').toLowerCase();
    if (action === 'draft') {
      const draft = this.createDraft({ topic: command.args?.join(' ') || undefined });
      const report = this.writeFeishuDryRun('draft', {
        title: 'Feynman 草稿已生成',
        draft: draft.draft,
        elements: [
          `草稿：${draft.draft.title}`,
          `路径：${draft.draft.path}`,
          '默认 publish:false，公开前需要敏感扫描和发布门禁。'
        ]
      });
      return { handled: true, action, ...draft, feishu: report };
    }
    if (action === 'debt') {
      const debt = this.outputDebt();
      const report = this.writeFeishuDryRun('debt', {
        title: 'Feynman 输出债务',
        summary: debt.summary,
        elements: [
          `待输出：${debt.summary.candidateCount}`,
          `草稿：${debt.summary.draftCount}`,
          `下一步：${debt.summary.nextAction}`
        ]
      });
      return { handled: true, action, debt, feishu: report };
    }
    const task = this.generateOutputTask({});
    const report = this.writeFeishuDryRun('today', {
      title: '今日 Feynman 输出任务',
      task: task.task,
      elements: [
        `主题：${task.task.topic}`,
        `来源：${task.task.source_refs.join(', ')}`,
        task.task.recommendation
      ]
    });
    return { handled: true, action: 'today', ...task, feishu: report };
  }

  dashboard() {
    const debt = this.outputDebt({ write: false });
    const syncManifest = readJson(path.join(this.publicSiteRoot, 'sync-manifest.json'), null);
    const buildManifest = readJson(path.join(this.publicDistRoot, 'build-manifest.json'), null);
    return {
      ok: true,
      debt,
      counts: {
        candidates: debt.summary.candidateCount,
        drafts: debt.summary.draftCount,
        reviewed: debt.summary.reviewedCount,
        published: debt.summary.publishedCount,
        publicPosts: syncManifest?.copied?.length || 0
      },
      latestDrafts: debt.drafts.slice(0, 5),
      latestPublished: debt.published.slice(0, 5),
      publicSite: {
        contentRoot: relative(this.root, this.publicContentRoot),
        distRoot: relative(this.root, this.publicDistRoot),
        lastSync: syncManifest?.generatedAt || null,
        lastBuild: buildManifest?.generatedAt || null,
        builtPages: buildManifest?.pages?.length || 0
      }
    };
  }
}

module.exports = {
  FeynmanPublishingEngine,
  parseMarkdown,
  renderFrontmatter
};
