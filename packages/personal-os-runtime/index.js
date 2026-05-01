const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const AdmZip = require('adm-zip');

function nowIso() {
  return new Date().toISOString();
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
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
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2));
}

function writeText(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, value);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function slugify(value, fallback = 'untitled') {
  const cleaned = String(value || '')
    .normalize('NFKD')
    .replace(/[^\w\s.-]/g, '')
    .trim()
    .replace(/[\s_.]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return cleaned || fallback;
}

function relative(root, target) {
  return path.relative(root, target).replace(/\\/g, '/');
}

function listFiles(root, predicate = () => true) {
  if (!fs.existsSync(root)) return [];
  const files = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const fullPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFiles(fullPath, predicate));
    } else if (predicate(fullPath)) {
      files.push(fullPath);
    }
  }
  return files;
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function titleFromContent(content, fallback) {
  const htmlTitle = String(content || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (htmlTitle && htmlTitle[1]) return stripHtml(htmlTitle[1]).slice(0, 120);
  const firstHeading = String(content || '').match(/^#\s+(.+)$/m);
  if (firstHeading && firstHeading[1]) return firstHeading[1].trim().slice(0, 120);
  const firstLine = stripHtml(content).split(/[.!?\n]/).find(Boolean);
  return String(firstLine || fallback || 'Untitled Source').trim().slice(0, 120);
}

function yamlList(values, indent = 2) {
  const pad = ' '.repeat(indent);
  const list = Array.isArray(values) && values.length ? values : [];
  return list.map((item) => `${pad}- ${String(item).replace(/\n/g, ' ')}`).join('\n');
}

function markdownFrontmatter(fields) {
  const lines = ['---'];
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      lines.push(`${key}:`);
      lines.push(yamlList(value));
    } else if (typeof value === 'boolean' || typeof value === 'number') {
      lines.push(`${key}: ${value}`);
    } else {
      lines.push(`${key}: "${String(value ?? '').replace(/"/g, '\\"')}"`);
    }
  }
  lines.push('---', '');
  return lines.join('\n');
}

function parseFrontmatter(raw) {
  const match = String(raw || '').match(/^---\n([\s\S]*?)\n---\n?/);
  if (!match) return {};
  const out = {};
  const lines = match[1].split(/\r?\n/);
  let activeArray = null;
  for (const line of lines) {
    const arrayItem = line.match(/^\s*-\s+(.+)$/);
    if (activeArray && arrayItem) {
      out[activeArray].push(arrayItem[1].replace(/^"|"$/g, ''));
      continue;
    }
    const pair = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!pair) continue;
    activeArray = null;
    const key = pair[1];
    const value = pair[2];
    if (value === '') {
      out[key] = [];
      activeArray = key;
    } else if (value === 'true' || value === 'false') {
      out[key] = value === 'true';
    } else if (/^-?\d+(\.\d+)?$/.test(value)) {
      out[key] = Number(value);
    } else {
      out[key] = value.replace(/^"|"$/g, '').replace(/\\"/g, '"');
    }
  }
  return out;
}

function summarizeText(text, maxLength = 900) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength).trim()}...`;
}

function scoreDocument(query, document) {
  const terms = String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!terms.length) return 0;
  const haystack = [document.title, document.tags?.join(' '), document.text]
    .join(' ')
    .toLowerCase();
  let score = 0;
  for (const term of terms) {
    const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
    const matches = haystack.match(re);
    if (matches) score += matches.length;
  }
  if (String(document.status || '').toLowerCase() === 'reviewed') score += 2;
  if (String(document.type || '').toLowerCase() === 'lesson') score += 1;
  return score;
}

class PersonalOsRuntime {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
    this.dataRoot = path.join(this.root, 'data', 'personal-os');
    this.rawRoot = path.join(this.dataRoot, 'raw');
    this.metaRoot = path.join(this.dataRoot, 'metadata');
    this.indexRoot = path.join(this.dataRoot, 'index');
    this.openVikingRoot = path.join(this.dataRoot, 'openviking');
    this.learningRoot = path.join(this.dataRoot, 'learning');
    this.projectsRoot = path.join(this.dataRoot, 'projects');
    this.checkpointsRoot = path.join(this.dataRoot, 'checkpoints');
    this.backupsRoot = path.join(this.root, 'exports', 'personal-os', 'backups');
    this.knowledgeRoot = path.join(this.root, 'knowledge-base');
    this.contentRoot = path.join(this.knowledgeRoot, 'content');
    this.skillRoot = path.join(this.knowledgeRoot, 'skills');
    this.agentRoot = path.join(this.knowledgeRoot, 'agents');
    this.sandboxRoot = path.join(this.root, 'sandboxes', 'workspaces');
    this.siteRoot = path.join(this.root, 'services', 'quartz', 'dist');
    this.ensureLayout();
  }

  ensureLayout() {
    [
      this.dataRoot,
      this.rawRoot,
      this.metaRoot,
      this.indexRoot,
      this.openVikingRoot,
      this.learningRoot,
      this.projectsRoot,
      this.checkpointsRoot,
      this.contentRoot,
      path.join(this.contentRoot, 'drafts'),
      path.join(this.contentRoot, 'lessons'),
      path.join(this.contentRoot, 'project-reports'),
      this.skillRoot,
      this.agentRoot,
      this.sandboxRoot,
      this.siteRoot
    ].forEach(ensureDir);
  }

  status() {
    const index = readJson(path.join(this.indexRoot, 'search-index.json'), { documents: [] });
    const openviking = readJson(path.join(this.openVikingRoot, 'resources.json'), { resources: [] });
    return {
      ok: true,
      phaseCoverage: {
        phase0: 'contracts-and-layout',
        phase1: 'raw-to-wiki',
        phase2: 'local-retrieval-and-openviking-adapter',
        phase3: 'learning-engine-mvp',
        phase4: 'project-factory-mvp',
        phase5: 'durable-checkpoints-and-human-gate',
        phase6: 'closed-loop-writeback-and-skill-extraction',
        phase7: 'static-quartz-pagefind-adapter',
        phase8: 'backup-and-restore-scripts'
      },
      documentsIndexed: index.documents.length,
      openVikingResources: openviking.resources.length,
      roots: {
        data: relative(this.root, this.dataRoot),
        knowledge: relative(this.root, this.knowledgeRoot),
        sandboxes: relative(this.root, this.sandboxRoot),
        site: relative(this.root, this.siteRoot)
      }
    };
  }

  orchestrationGraph() {
    return {
      id: 'personal-os-project-factory-mvp',
      durable: true,
      nodes: [
        'task-created',
        'context-bundle',
        'plan-ready',
        'human-gate',
        'sandbox-created',
        'artifact-written',
        'task-finished',
        'knowledge-writeback'
      ],
      edges: [
        ['task-created', 'context-bundle'],
        ['context-bundle', 'plan-ready'],
        ['plan-ready', 'human-gate'],
        ['human-gate', 'sandbox-created'],
        ['sandbox-created', 'artifact-written'],
        ['artifact-written', 'task-finished'],
        ['task-finished', 'knowledge-writeback']
      ],
      checkpointStore: relative(this.root, this.checkpointsRoot),
      retryPolicy: {
        maxAttempts: 3,
        backoff: 'exponential'
      },
      humanGate: {
        actions: ['pause', 'resume', 'retry', 'rollback']
      }
    };
  }

  async ingestSource(input = {}) {
    const url = String(input.url || '').trim();
    let content = String(input.content || '');
    let contentType = input.contentType || 'text/plain';
    if (!content && url) {
      const response = await fetch(url, {
        headers: {
          'user-agent': 'AegisFlow-Personal-OS/0.1'
        }
      });
      if (!response.ok) {
        throw new Error(`source fetch failed ${response.status} ${response.statusText}`);
      }
      contentType = response.headers.get('content-type') || contentType;
      content = await response.text();
    }
    if (!content) {
      throw new Error('content or url required');
    }

    const sourceId = `raw_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}_${sha256(`${url}\n${content}`).slice(0, 12)}`;
    const ext = /html/i.test(contentType) || /<html|<body|<title/i.test(content) ? 'html' : 'txt';
    const rawPath = path.join(this.rawRoot, `${sourceId}.${ext}`);
    writeText(rawPath, content);

    const extracted = this.extractSource({ sourceId, content, url, title: input.title });
    const metadata = {
      id: sourceId,
      source_type: url ? 'url' : 'note',
      uri: url || `inline:${sourceId}`,
      content_hash: sha256(content),
      collected_at: nowIso(),
      storage_path: relative(this.root, rawPath),
      content_type: contentType,
      title: extracted.title,
      excerpt: summarizeText(extracted.text, 280),
      metadata: input.metadata || {}
    };
    writeJson(path.join(this.metaRoot, `${sourceId}.json`), metadata);

    const wiki = this.compileWikiPage({ metadata, extracted, tags: input.tags });
    this.rebuildIndex();
    this.syncOpenViking();
    return { source: metadata, extracted, wiki };
  }

  extractSource({ sourceId, content, url, title }) {
    const extractedTitle = String(title || titleFromContent(content, url || sourceId)).trim();
    const text = stripHtml(content);
    const claims = text
      .split(/(?<=[.!?])\s+/)
      .map((item) => item.trim())
      .filter((item) => item.length > 40)
      .slice(0, 5)
      .map((claim, index) => ({
        id: `${sourceId}_claim_${index + 1}`,
        claim,
        confidence: 0.72,
        source_ref: sourceId
      }));
    return { title: extractedTitle, text, claims };
  }

  compileWikiPage({ metadata, extracted, tags = [] }) {
    const slug = slugify(extracted.title, metadata.id);
    const targetPath = path.join(this.contentRoot, 'drafts', `${slug}.md`);
    const claimPath = path.join(this.metaRoot, `${metadata.id}.claims.json`);
    const frontmatter = markdownFrontmatter({
      title: extracted.title,
      page_type: 'wiki',
      status: 'draft',
      publish: false,
      tags: Array.from(new Set(['ingested', ...tags.map(String)])),
      source_refs: [metadata.id],
      confidence: 0.72,
      last_verified_at: nowIso().slice(0, 10)
    });
    const body = [
      frontmatter,
      `# ${extracted.title}`,
      '',
      '## Summary',
      '',
      summarizeText(extracted.text, 700),
      '',
      '## Claims',
      '',
      ...(extracted.claims.length
        ? extracted.claims.map((claim) => `- ${claim.claim}`)
        : ['- No durable claims extracted yet.']),
      '',
      '## Source',
      '',
      `- ${metadata.uri}`,
      ''
    ].join('\n');
    writeText(targetPath, body);
    writeJson(claimPath, extracted.claims);
    return {
      path: relative(this.root, targetPath),
      claimsPath: relative(this.root, claimPath),
      status: 'draft',
      sourceRef: metadata.id
    };
  }

  writeKnowledgePage(input = {}) {
    const title = String(input.title || 'Untitled Page').trim();
    const status = input.status === 'reviewed' ? 'reviewed' : 'draft';
    const type = String(input.page_type || input.type || 'wiki');
    const dir = status === 'reviewed' ? 'reviewed' : type === 'project' ? 'project-reports' : 'drafts';
    const targetPath = path.join(this.contentRoot, dir, `${slugify(title)}.md`);
    const frontmatter = markdownFrontmatter({
      title,
      page_type: type,
      status,
      publish: !!input.publish,
      tags: Array.isArray(input.tags) ? input.tags : [],
      source_refs: Array.isArray(input.source_refs) ? input.source_refs : [],
      confidence: Number(input.confidence || 0.7),
      last_verified_at: nowIso().slice(0, 10)
    });
    writeText(targetPath, `${frontmatter}# ${title}\n\n${String(input.body || '').trim()}\n`);
    this.rebuildIndex();
    this.syncOpenViking();
    return { path: relative(this.root, targetPath), status };
  }

  rebuildIndex() {
    const markdownFiles = listFiles(this.contentRoot, (file) => file.endsWith('.md'));
    const skillFiles = listFiles(this.skillRoot, (file) => file.endsWith('.md'));
    const agentFiles = listFiles(this.agentRoot, (file) => file.endsWith('.md') || file.endsWith('.json'));
    const documents = [...markdownFiles, ...skillFiles, ...agentFiles].map((filePath) => {
      const raw = fs.readFileSync(filePath, 'utf8');
      const frontmatter = parseFrontmatter(raw);
      const text = raw.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
      const rel = relative(this.root, filePath);
      const type = frontmatter.page_type || (rel.includes('/lessons/') ? 'lesson' : rel.includes('/skills/') ? 'skill' : 'wiki');
      return {
        id: sha256(rel).slice(0, 16),
        type,
        title: frontmatter.title || path.basename(filePath, path.extname(filePath)),
        status: frontmatter.status || 'draft',
        tags: Array.isArray(frontmatter.tags) ? frontmatter.tags : [],
        path: rel,
        text,
        updatedAt: nowIso()
      };
    });
    const index = {
      version: 1,
      generatedAt: nowIso(),
      documents
    };
    writeJson(path.join(this.indexRoot, 'search-index.json'), index);
    writeJson(path.join(this.indexRoot, 'pagefind-index.json'), {
      generatedAt: index.generatedAt,
      documents: documents.map(({ id, title, type, path: docPath, text }) => ({
        id,
        title,
        type,
        path: docPath,
        excerpt: summarizeText(text, 220)
      }))
    });
    return index;
  }

  search(input = {}) {
    const index = readJson(path.join(this.indexRoot, 'search-index.json'), null) || this.rebuildIndex();
    const query = String(input.query || '').trim();
    const scope = Array.isArray(input.scope) && input.scope.length ? input.scope : ['wiki', 'learning', 'projects'];
    const limit = Math.max(1, Math.min(50, Number(input.limit || 10)));
    const documents = index.documents
      .filter((document) => {
        if (scope.includes('learning') && document.type === 'lesson') return true;
        if (scope.includes('projects') && document.type === 'project') return true;
        if (scope.includes('wiki') && !['lesson', 'project'].includes(document.type)) return true;
        return scope.includes(document.type);
      })
      .map((document) => ({
        ...document,
        score: scoreDocument(query, document)
      }))
      .filter((document) => !query || document.score > 0)
      .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
      .slice(0, limit)
      .map((document) => ({
        id: document.id,
        type: document.type,
        title: document.title,
        status: document.status,
        path: document.path,
        score: document.score,
        excerpt: summarizeText(document.text, 220),
        trace: {
          router: 'local-retrieval-router',
          adapters: ['local-index', 'pagefind-json', 'openviking-json'],
          explain: !!input.explain
        }
      }));
    return {
      query,
      mode: input.mode || 'hybrid',
      results: documents,
      trace: {
        searchedAt: nowIso(),
        indexSize: index.documents.length
      }
    };
  }

  syncOpenViking() {
    const index = readJson(path.join(this.indexRoot, 'search-index.json'), null) || this.rebuildIndex();
    const resources = index.documents.map((document) => ({
      id: `ov_${document.id}`,
      kind: document.type,
      title: document.title,
      path: document.path,
      tags: document.tags,
      summary: summarizeText(document.text, 320),
      syncedAt: nowIso()
    }));
    const payload = {
      generatedAt: nowIso(),
      adapter: 'openviking-local-json',
      resources
    };
    writeJson(path.join(this.openVikingRoot, 'resources.json'), payload);
    return payload;
  }

  contextBundle(input = {}) {
    const search = this.search({
      query: input.query,
      scope: input.scope || ['wiki', 'learning', 'projects'],
      explain: true,
      limit: input.limit || 5
    });
    const openviking = readJson(path.join(this.openVikingRoot, 'resources.json'), { resources: [] });
    return {
      id: `ctx_${sha256(JSON.stringify(input)).slice(0, 10)}`,
      createdAt: nowIso(),
      query: input.query || '',
      searchResults: search.results,
      resources: openviking.resources
        .filter((resource) => search.results.some((result) => result.path === resource.path))
        .slice(0, input.limit || 5)
    };
  }

  importLearningTarget(input = {}) {
    const title = String(input.title || input.topic || 'Personal OS Learning Target').trim();
    const targetId = `learn_${sha256(`${title}:${nowIso()}`).slice(0, 12)}`;
    const days = Math.max(1, Math.min(90, Number(input.days || 30)));
    const seeds = Array.isArray(input.modules) && input.modules.length
      ? input.modules.map(String)
      : [
          `${title} foundations`,
          `${title} concepts`,
          `${title} applied practice`,
          `${title} review and synthesis`
        ];
    const nodes = Array.from({ length: days }, (_, index) => {
      const moduleName = seeds[index % seeds.length];
      return {
        id: `day_${index + 1}`,
        day: index + 1,
        title: `${moduleName} ${Math.floor(index / seeds.length) + 1}`,
        depends_on: index === 0 ? [] : [`day_${index}`],
        mastery: 0
      };
    });
    const mermaid = ['flowchart TD', ...nodes.map((node) => {
      const label = `D${node.day}[Day ${node.day}: ${node.title.replace(/[\[\]]/g, '')}]`;
      return node.depends_on.length ? `  ${node.depends_on[0]} --> ${label}` : `  ${label}`;
    })].join('\n');
    const target = {
      id: targetId,
      title,
      goal: String(input.goal || `Build durable mastery of ${title}`),
      days,
      createdAt: nowIso(),
      curriculum: { nodes, mermaid },
      mastery: {
        completedLessons: 0,
        averageScore: 0,
        updatedAt: nowIso()
      }
    };
    writeJson(path.join(this.learningRoot, `${targetId}.json`), target);
    return target;
  }

  getLearningTarget(targetId) {
    return readJson(path.join(this.learningRoot, `${targetId}.json`), null);
  }

  generateLesson(input = {}) {
    const target = this.getLearningTarget(input.targetId);
    if (!target) throw new Error('learning target not found');
    const day = Math.max(1, Math.min(target.days, Number(input.day || 1)));
    const node = target.curriculum.nodes.find((item) => item.day === day) || target.curriculum.nodes[day - 1];
    const lessonId = `${target.id}_day_${day}`;
    const objectives = [
      `Explain the core idea behind ${node.title}.`,
      'Connect the idea to an existing Personal OS note.',
      'Produce one small practice artifact.'
    ];
    const progressMermaid = [
      'flowchart LR',
      ...target.curriculum.nodes.slice(0, Math.min(target.days, 14)).map((item) => {
        const shape = item.day === day ? `D${item.day}((Day ${item.day}))` : `D${item.day}[Day ${item.day}]`;
        return item.day === 1 ? `  ${shape}` : `  D${item.day - 1} --> ${shape}`;
      })
    ].join('\n');
    const markdown = [
      markdownFrontmatter({
        title: `${target.title} - Day ${day}`,
        page_type: 'lesson',
        status: 'draft',
        publish: false,
        tags: ['learning', slugify(target.title)],
        source_refs: [target.id],
        confidence: 0.8,
        last_verified_at: nowIso().slice(0, 10)
      }),
      `# ${target.title} - Day ${day}`,
      '',
      '## Objectives',
      '',
      ...objectives.map((objective) => `- ${objective}`),
      '',
      '## Lesson',
      '',
      `Study ${node.title}. Start with a concise explanation, then map it to a feedback loop in your own workflow.`,
      '',
      '## Practice',
      '',
      `Create a tiny note or task that applies ${node.title} to a current project.`,
      '',
      '## Progress',
      '',
      '```mermaid',
      progressMermaid,
      '```',
      ''
    ].join('\n');
    const lessonPath = path.join(this.contentRoot, 'lessons', `${lessonId}.md`);
    writeText(lessonPath, markdown);
    const lesson = {
      id: lessonId,
      target_id: target.id,
      day,
      title: `${target.title} - Day ${day}`,
      objectives,
      content_markdown: relative(this.root, lessonPath),
      progress_mermaid: progressMermaid,
      review_items: [
        {
          prompt: `Explain ${node.title} in your own words.`,
          expected_signal: 'clear explanation with one concrete example'
        },
        {
          prompt: 'What would you practice next?',
          expected_signal: 'small task that can be completed in a sandbox'
        }
      ],
      createdAt: nowIso()
    };
    writeJson(path.join(this.learningRoot, `${lessonId}.json`), lesson);
    this.rebuildIndex();
    this.syncOpenViking();
    return lesson;
  }

  submitReview(input = {}) {
    const lesson = readJson(path.join(this.learningRoot, `${input.lessonId}.json`), null);
    if (!lesson) throw new Error('lesson not found');
    const target = this.getLearningTarget(lesson.target_id);
    if (!target) throw new Error('learning target not found');
    const score = Math.max(0, Math.min(1, Number(input.score || 0)));
    const nextReviewAt = new Date(Date.now() + (score >= 0.8 ? 4 : score >= 0.5 ? 2 : 1) * 86400000).toISOString();
    const review = {
      id: `review_${sha256(`${lesson.id}:${nowIso()}`).slice(0, 10)}`,
      lessonId: lesson.id,
      targetId: target.id,
      score,
      answer: String(input.answer || ''),
      nextReviewAt,
      createdAt: nowIso()
    };
    const reviewPath = path.join(this.learningRoot, `${review.id}.json`);
    writeJson(reviewPath, review);
    const reviews = listFiles(this.learningRoot, (file) => path.basename(file).startsWith('review_'))
      .map((file) => readJson(file, null))
      .filter((item) => item && item.targetId === target.id);
    target.mastery = {
      completedLessons: new Set(reviews.map((item) => item.lessonId)).size,
      averageScore: reviews.reduce((sum, item) => sum + Number(item.score || 0), 0) / Math.max(1, reviews.length),
      updatedAt: nowIso()
    };
    writeJson(path.join(this.learningRoot, `${target.id}.json`), target);
    return review;
  }

  extractSkill(input = {}) {
    const target = this.getLearningTarget(input.targetId);
    if (!target) throw new Error('learning target not found');
    const skillName = slugify(`${target.title}-tutor`);
    const skillDir = path.join(this.skillRoot, skillName);
    const skillPath = path.join(skillDir, 'SKILL.md');
    const agentPath = path.join(this.agentRoot, `${skillName}.json`);
    writeText(skillPath, [
      `# ${target.title} Tutor`,
      '',
      `Use this skill when the user is learning ${target.title}.`,
      '',
      '## Workflow',
      '',
      '1. Start from the current curriculum day.',
      '2. Ask for a compact explanation in the user own words.',
      '3. Convert weak spots into one practice task.',
      '4. Write durable notes back to the knowledge base.',
      ''
    ].join('\n'));
    writeJson(agentPath, {
      id: `agent_${skillName}`,
      title: `${target.title} Tutor Agent`,
      sourceTargetId: target.id,
      instructions: [
        'Keep lessons short and practice-oriented.',
        'Always connect concepts to existing wiki or project artifacts.',
        'Prefer one concrete next action over broad advice.'
      ],
      createdAt: nowIso()
    });
    this.rebuildIndex();
    this.syncOpenViking();
    return {
      skillPath: relative(this.root, skillPath),
      agentPath: relative(this.root, agentPath)
    };
  }

  createTask(input = {}) {
    const title = String(input.title || input.goal || 'Personal OS Task').trim();
    const numericSuffix = String(parseInt(sha256(`${title}:${nowIso()}`).slice(0, 8), 16)).padStart(3, '0');
    const taskId = input.id || `task_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}_${numericSuffix}`;
    const task = {
      id: taskId,
      task_type: input.task_type || 'create_project',
      title,
      goal: String(input.goal || title),
      inputs: Array.isArray(input.inputs) && input.inputs.length ? input.inputs : [{ type: 'text', value: title }],
      constraints: {
        autonomy_level: input.constraints?.autonomy_level || 'L2',
        sandbox_required: input.constraints?.sandbox_required !== false,
        network_allowlist: input.constraints?.network_allowlist || [],
        max_budget_usd: Number(input.constraints?.max_budget_usd || 0)
      },
      expected_artifacts: input.expected_artifacts || ['README.md', 'PRD.md', 'src/index.js', 'tests/smoke.test.js', 'report.md'],
      status: 'created',
      roles: this.buildRoleProtocol(title),
      events: [{ type: 'task.created', at: nowIso() }],
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
    writeJson(path.join(this.projectsRoot, `${task.id}.json`), task);
    this.checkpoint(task.id, 'task-created', task);
    return task;
  }

  buildRoleProtocol(title) {
    return [
      {
        role: 'lead',
        output: `Frame ${title}, enforce scope, and decide done criteria.`
      },
      {
        role: 'research',
        output: 'Collect context from the local knowledge base and source refs.'
      },
      {
        role: 'implementer',
        output: 'Create the smallest working artifact inside the sandbox.'
      },
      {
        role: 'reviewer',
        output: 'Run smoke checks, list risks, and produce the final report.'
      }
    ];
  }

  getTask(taskId) {
    return readJson(path.join(this.projectsRoot, `${taskId}.json`), null);
  }

  saveTask(task) {
    task.updatedAt = nowIso();
    writeJson(path.join(this.projectsRoot, `${task.id}.json`), task);
    return task;
  }

  checkpoint(taskId, node, payload = {}) {
    const checkpoint = {
      id: `ckpt_${sha256(`${taskId}:${node}:${nowIso()}`).slice(0, 12)}`,
      taskId,
      node,
      payload,
      createdAt: nowIso()
    };
    const filePath = path.join(this.checkpointsRoot, `${taskId}.json`);
    const log = readJson(filePath, { taskId, checkpoints: [] });
    log.checkpoints.push(checkpoint);
    writeJson(filePath, log);
    return checkpoint;
  }

  getCheckpoints(taskId) {
    return readJson(path.join(this.checkpointsRoot, `${taskId}.json`), { taskId, checkpoints: [] });
  }

  runTask(taskId) {
    const task = this.getTask(taskId);
    if (!task) throw new Error('task not found');
    if (task.status === 'awaiting-human') {
      throw new Error('task is awaiting human approval');
    }
    const workspace = path.join(this.sandboxRoot, task.id);
    ensureDir(path.join(workspace, 'src'));
    ensureDir(path.join(workspace, 'tests'));
    this.checkpoint(task.id, 'sandbox-created', { workspace: relative(this.root, workspace) });

    const packageJson = {
      name: slugify(task.title),
      version: '0.1.0',
      private: true,
      type: 'commonjs',
      scripts: {
        test: 'node tests/smoke.test.js',
        start: 'node src/index.js'
      }
    };
    writeJson(path.join(workspace, 'package.json'), packageJson);
    writeText(path.join(workspace, 'README.md'), `# ${task.title}\n\n${task.goal}\n`);
    writeText(path.join(workspace, 'PRD.md'), [
      `# ${task.title} PRD`,
      '',
      '## Goal',
      '',
      task.goal,
      '',
      '## Done',
      '',
      '- Sandbox project exists.',
      '- Smoke test passes.',
      '- Report is written.',
      ''
    ].join('\n'));
    writeText(path.join(workspace, 'src', 'index.js'), [
      'function describeTask() {',
      `  return ${JSON.stringify({ id: task.id, title: task.title, goal: task.goal })};`,
      '}',
      '',
      'if (require.main === module) {',
      '  console.log(JSON.stringify(describeTask(), null, 2));',
      '}',
      '',
      'module.exports = { describeTask };',
      ''
    ].join('\n'));
    writeText(path.join(workspace, 'tests', 'smoke.test.js'), [
      "const assert = require('assert');",
      "const { describeTask } = require('../src/index');",
      'const task = describeTask();',
      `assert.strictEqual(task.id, ${JSON.stringify(task.id)});`,
      'assert.ok(task.title);',
      "console.log('sandbox smoke passed');",
      ''
    ].join('\n'));
    this.checkpoint(task.id, 'artifact-written', { expectedArtifacts: task.expected_artifacts });

    const test = spawnSync('npm', ['test'], {
      cwd: workspace,
      encoding: 'utf8',
      timeout: 30000
    });
    const testReport = {
      command: 'npm test',
      status: test.status,
      stdout: test.stdout,
      stderr: test.stderr,
      passed: test.status === 0,
      finishedAt: nowIso()
    };
    writeJson(path.join(workspace, 'test-report.json'), testReport);
    const report = [
      `# ${task.title} Report`,
      '',
      `Status: ${testReport.passed ? 'completed' : 'failed'}`,
      '',
      '## Role Outputs',
      '',
      ...task.roles.map((role) => `- ${role.role}: ${role.output}`),
      '',
      '## Test',
      '',
      '```text',
      testReport.stdout || testReport.stderr || 'no output',
      '```',
      ''
    ].join('\n');
    writeText(path.join(workspace, 'report.md'), report);
    task.status = testReport.passed ? 'completed' : 'failed';
    task.workspace = relative(this.root, workspace);
    task.artifacts = listFiles(workspace).map((file) => relative(this.root, file));
    task.events.push({ type: 'sandbox.test_finished', at: nowIso(), passed: testReport.passed });
    this.saveTask(task);
    this.checkpoint(task.id, 'task-finished', { status: task.status, artifacts: task.artifacts });
    return task;
  }

  taskAction(taskId, action, payload = {}) {
    const task = this.getTask(taskId);
    if (!task) throw new Error('task not found');
    if (action === 'pause') {
      task.status = 'awaiting-human';
      task.events.push({ type: 'human_gate.paused', at: nowIso(), reason: payload.reason || 'manual pause' });
      this.checkpoint(task.id, 'human-gate', { action: 'pause', payload });
      return this.saveTask(task);
    }
    if (action === 'resume') {
      task.status = 'created';
      task.events.push({ type: 'human_gate.resumed', at: nowIso(), note: payload.note || '' });
      this.checkpoint(task.id, 'human-gate', { action: 'resume', payload });
      return this.saveTask(task);
    }
    if (action === 'retry') {
      task.status = 'created';
      task.events.push({ type: 'retry.requested', at: nowIso() });
      this.checkpoint(task.id, 'retry', payload);
      return this.saveTask(task);
    }
    if (action === 'rollback') {
      task.status = 'created';
      task.events.push({ type: 'rollback.requested', at: nowIso() });
      this.checkpoint(task.id, 'rollback', payload);
      return this.saveTask(task);
    }
    throw new Error('unsupported task action');
  }

  detectProjectIdeas(input = {}) {
    const results = this.search({ query: input.query || 'project practice', scope: ['wiki', 'learning'], limit: 5 }).results;
    const ideas = results.map((result, index) => ({
      id: `idea_${sha256(`${result.path}:${index}`).slice(0, 10)}`,
      title: `${result.title} Practice MVP`,
      sourcePath: result.path,
      rationale: 'Convert a knowledge or learning artifact into a small sandbox task.'
    }));
    writeJson(path.join(this.projectsRoot, 'detected-ideas.json'), { generatedAt: nowIso(), ideas });
    return { ideas };
  }

  lessonToTask(lessonId) {
    const lesson = readJson(path.join(this.learningRoot, `${lessonId}.json`), null);
    if (!lesson) throw new Error('lesson not found');
    return this.createTask({
      title: `${lesson.title} Practice Task`,
      goal: `Create one concrete practice artifact for ${lesson.title}.`,
      inputs: [{ type: 'file', value: lesson.content_markdown }],
      task_type: 'create_project'
    });
  }

  writeProjectReportBack(taskId) {
    const task = this.getTask(taskId);
    if (!task) throw new Error('task not found');
    const reportPath = task.workspace ? path.join(this.root, task.workspace, 'report.md') : null;
    const report = reportPath && fs.existsSync(reportPath)
      ? fs.readFileSync(reportPath, 'utf8')
      : `No report file found for ${task.title}.`;
    const page = this.writeKnowledgePage({
      title: `${task.title} Project Report`,
      type: 'project',
      status: 'draft',
      tags: ['project-factory', 'writeback'],
      source_refs: [task.id],
      body: report
    });
    task.events.push({ type: 'knowledge.writeback', at: nowIso(), path: page.path });
    this.saveTask(task);
    return page;
  }

  buildStaticSite() {
    const index = this.rebuildIndex();
    const links = index.documents.map((document) => {
      const href = `../../${document.path}`;
      return `<li><a href="${href}">${document.title}</a> <small>${document.type}</small></li>`;
    }).join('\n');
    writeText(path.join(this.siteRoot, 'index.html'), [
      '<!doctype html>',
      '<html>',
      '<head><meta charset="utf-8"><title>AegisFlow Personal OS</title></head>',
      '<body>',
      '<h1>AegisFlow Personal OS</h1>',
      '<input id="q" placeholder="Search" />',
      '<ul id="results">',
      links,
      '</ul>',
      '<script>',
      'const docs = ' + JSON.stringify(index.documents.map((doc) => ({
        title: doc.title,
        path: doc.path,
        type: doc.type,
        text: summarizeText(doc.text, 500)
      }))) + ';',
      "document.getElementById('q').addEventListener('input', (event) => {",
      "  const q = event.target.value.toLowerCase();",
      "  document.getElementById('results').innerHTML = docs.filter(d => !q || `${d.title} ${d.text}`.toLowerCase().includes(q)).map(d => `<li><a href=\"../../${d.path}\">${d.title}</a> <small>${d.type}</small></li>`).join('');",
      '});',
      '</script>',
      '</body>',
      '</html>',
      ''
    ].join('\n'));
    writeJson(path.join(this.siteRoot, 'pagefind-index.json'), readJson(path.join(this.indexRoot, 'pagefind-index.json'), { documents: [] }));
    return {
      sitePath: relative(this.root, path.join(this.siteRoot, 'index.html')),
      pagefindIndexPath: relative(this.root, path.join(this.siteRoot, 'pagefind-index.json')),
      documents: index.documents.length
    };
  }

  createBackup() {
    ensureDir(this.backupsRoot);
    const stamp = nowIso().replace(/[:.]/g, '-');
    const backupPath = path.join(this.backupsRoot, `personal-os-${stamp}.zip`);
    const zip = new AdmZip();
    const addPath = (target, zipPath) => {
      if (!fs.existsSync(target)) return;
      if (fs.statSync(target).isDirectory()) {
        zip.addLocalFolder(target, zipPath);
      } else {
        zip.addLocalFile(target, path.dirname(zipPath), path.basename(zipPath));
      }
    };
    addPath(this.dataRoot, 'data/personal-os');
    addPath(this.knowledgeRoot, 'knowledge-base');
    addPath(path.join(this.root, 'policies'), 'policies');
    addPath(path.join(this.root, 'contracts'), 'contracts');
    const manifest = {
      createdAt: nowIso(),
      includes: ['data/personal-os', 'knowledge-base', 'policies', 'contracts'],
      gitHead: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: this.root, encoding: 'utf8' }).stdout.trim()
    };
    zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)));
    zip.writeZip(backupPath);
    return { backupPath: relative(this.root, backupPath), manifest };
  }

  inspectBackup(backupFile) {
    const absolute = path.isAbsolute(backupFile) ? backupFile : path.join(this.root, backupFile);
    const zip = new AdmZip(absolute);
    const manifestEntry = zip.getEntry('manifest.json');
    return {
      backupPath: relative(this.root, absolute),
      manifest: manifestEntry ? JSON.parse(manifestEntry.getData().toString('utf8')) : null,
      entries: zip.getEntries().map((entry) => entry.entryName)
    };
  }

  restoreBackup(backupFile, options = {}) {
    const absolute = path.isAbsolute(backupFile) ? backupFile : path.join(this.root, backupFile);
    const inspection = this.inspectBackup(absolute);
    if (!options.apply) {
      return { dryRun: true, ...inspection };
    }
    const zip = new AdmZip(absolute);
    zip.extractAllTo(this.root, true);
    return { dryRun: false, ...inspection };
  }
}

function sendResult(res, fn) {
  Promise.resolve()
    .then(fn)
    .then((result) => res.json(result))
    .catch((error) => res.status(400).json({ error: String(error.message || error) }));
}

function registerPersonalOsRoutes(app, options = {}) {
  const runtime = new PersonalOsRuntime(options);

  app.get('/api/personal-os/health', (_req, res) => res.json(runtime.status()));

  app.post('/api/personal-os/sources/ingest', (req, res) => {
    sendResult(res, () => runtime.ingestSource(req.body || {}));
  });

  app.post('/api/personal-os/knowledge/write', (req, res) => {
    sendResult(res, () => runtime.writeKnowledgePage(req.body || {}));
  });

  app.post('/api/personal-os/index/rebuild', (_req, res) => {
    sendResult(res, () => runtime.rebuildIndex());
  });

  app.post('/api/personal-os/openviking/sync', (_req, res) => {
    sendResult(res, () => runtime.syncOpenViking());
  });

  app.get('/api/personal-os/openviking/health', (_req, res) => {
    sendResult(res, () => {
      const payload = runtime.syncOpenViking();
      return {
        ok: true,
        adapter: payload.adapter,
        resources: payload.resources.length,
        checkedAt: nowIso()
      };
    });
  });

  app.get('/api/personal-os/orchestration/graph', (_req, res) => {
    sendResult(res, () => runtime.orchestrationGraph());
  });

  app.get('/api/personal-os/search', (req, res) => {
    const scope = req.query.scope ? String(req.query.scope).split(',') : undefined;
    sendResult(res, () => runtime.search({
      query: req.query.q || req.query.query || '',
      mode: req.query.mode || 'hybrid',
      scope,
      explain: req.query.explain === 'true',
      limit: req.query.limit
    }));
  });

  app.post('/api/personal-os/context-bundle', (req, res) => {
    sendResult(res, () => runtime.contextBundle(req.body || {}));
  });

  app.post('/api/personal-os/learning/targets', (req, res) => {
    sendResult(res, () => runtime.importLearningTarget(req.body || {}));
  });

  app.post('/api/personal-os/learning/targets/:id/lessons', (req, res) => {
    sendResult(res, () => runtime.generateLesson({ ...(req.body || {}), targetId: req.params.id }));
  });

  app.post('/api/personal-os/learning/lessons/:id/review', (req, res) => {
    sendResult(res, () => runtime.submitReview({ ...(req.body || {}), lessonId: req.params.id }));
  });

  app.post('/api/personal-os/learning/targets/:id/extract-skill', (req, res) => {
    sendResult(res, () => runtime.extractSkill({ ...(req.body || {}), targetId: req.params.id }));
  });

  app.post('/api/personal-os/tasks', (req, res) => {
    sendResult(res, () => runtime.createTask(req.body || {}));
  });

  app.post('/api/personal-os/tasks/:id/run', (req, res) => {
    sendResult(res, () => runtime.runTask(req.params.id, req.body || {}));
  });

  app.post('/api/personal-os/tasks/:id/actions', (req, res) => {
    sendResult(res, () => runtime.taskAction(req.params.id, req.body?.action, req.body || {}));
  });

  app.get('/api/personal-os/tasks/:id/checkpoints', (req, res) => {
    sendResult(res, () => runtime.getCheckpoints(req.params.id));
  });

  app.post('/api/personal-os/closed-loop/ideas', (req, res) => {
    sendResult(res, () => runtime.detectProjectIdeas(req.body || {}));
  });

  app.post('/api/personal-os/closed-loop/lesson-to-task', (req, res) => {
    sendResult(res, () => runtime.lessonToTask(req.body?.lessonId));
  });

  app.post('/api/personal-os/closed-loop/project-report-writeback', (req, res) => {
    sendResult(res, () => runtime.writeProjectReportBack(req.body?.taskId));
  });

  app.post('/api/personal-os/site/build', (_req, res) => {
    sendResult(res, () => runtime.buildStaticSite());
  });

  app.post('/api/personal-os/backups', (_req, res) => {
    sendResult(res, () => runtime.createBackup());
  });

  app.post('/api/personal-os/restore', (req, res) => {
    sendResult(res, () => runtime.restoreBackup(req.body?.backupPath, { apply: !!req.body?.apply }));
  });

  return runtime;
}

module.exports = {
  PersonalOsRuntime,
  registerPersonalOsRoutes
};
