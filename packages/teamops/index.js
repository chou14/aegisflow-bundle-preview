const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FORBIDDEN_RISK_LABELS = ['态度差', '不靠谱', '没责任心', '能力不行'];
const ALLOWED_SIGNALS = [
  'missing_standup',
  'task_no_update_24h',
  'task_no_update_48h',
  'review_timeout',
  'promise_unresolved',
  'repeated_delay',
  'completed_without_acceptance'
];

function nowIso() {
  return new Date().toISOString();
}

function dateKey(input) {
  return String(input || nowIso()).slice(0, 10);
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
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + '\n');
}

function writeText(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, value.endsWith('\n') ? value : `${value}\n`);
}

function appendJsonl(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.appendFileSync(filePath, JSON.stringify(value) + '\n');
}

function relative(root, target) {
  return path.relative(root, target).replace(/\\/g, '/');
}

function sha(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function slug(value, fallback = 'item') {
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

function readJsonFiles(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  return fs.readdirSync(dirPath)
    .filter((name) => name.endsWith('.json'))
    .map((name) => ({ name, filePath: path.join(dirPath, name), data: readJson(path.join(dirPath, name), null) }))
    .filter((item) => item.data);
}

function frontmatter(fields) {
  const lines = ['---'];
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      lines.push(`${key}:`);
      value.forEach((item) => lines.push(`  - "${String(item).replace(/"/g, '\\"')}"`));
    } else if (typeof value === 'boolean' || typeof value === 'number') {
      lines.push(`${key}: ${value}`);
    } else {
      lines.push(`${key}: "${String(value ?? '').replace(/"/g, '\\"')}"`);
    }
  }
  lines.push('---', '');
  return lines.join('\n');
}

function parseFeishuCommand(text) {
  const raw = String(text || '').trim();
  const match = raw.match(/^\/(team|me|learn|ingest|repo|feynman|codex)(?:\s+([\s\S]*))?$/i);
  if (!match) return { isCommand: false, raw };
  const domain = match[1].toLowerCase();
  const rest = String(match[2] || '').trim();
  const parts = rest.split(/\s+/).filter(Boolean);
  return {
    isCommand: true,
    domain,
    action: parts[0] || (domain === 'team' ? 'today' : 'status'),
    args: parts.slice(1),
    text: rest,
    raw
  };
}

class TeamOpsEngine {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
    this.baseRoot = path.join(this.root, 'teamops');
    this.taskRoot = path.join(this.baseRoot, 'tasks');
    this.standupRoot = path.join(this.baseRoot, 'standups');
    this.reviewRoot = path.join(this.baseRoot, 'reviews');
    this.riskRoot = path.join(this.baseRoot, 'risks');
    this.decisionRoot = path.join(this.baseRoot, 'decisions');
    this.peopleRoot = path.join(this.baseRoot, 'people');
    this.reportRoot = path.join(this.baseRoot, 'reports');
    this.retroRoot = path.join(this.baseRoot, 'retrospectives');
    this.learningRoot = path.join(this.root, 'knowledge', 'team-learning');
    this.shareRoot = path.join(this.learningRoot, 'shares');
    this.reviewLessonRoot = path.join(this.learningRoot, 'review-lessons');
    this.learningRetroRoot = path.join(this.learningRoot, 'retrospectives');
    this.eventLog = path.join(this.baseRoot, 'events.jsonl');
    this.runtimeDryRunRoot = path.join(this.root, 'runtime', 'feishu-dryrun');
    this.ensureLayout();
  }

  ensureLayout() {
    [
      this.baseRoot,
      this.taskRoot,
      this.standupRoot,
      this.reviewRoot,
      this.riskRoot,
      this.decisionRoot,
      this.peopleRoot,
      this.reportRoot,
      this.retroRoot,
      this.learningRoot,
      this.shareRoot,
      this.reviewLessonRoot,
      this.learningRetroRoot,
      this.runtimeDryRunRoot
    ].forEach(ensureDir);
  }

  nextId(prefix, dirPath) {
    const day = dateKey().replace(/-/g, '');
    const existing = fs.existsSync(dirPath) ? fs.readdirSync(dirPath).filter((name) => name.startsWith(`${prefix}_${day}`)).length : 0;
    return `${prefix}_${day}_${String(existing + 1).padStart(3, '0')}`;
  }

  createTask(input = {}) {
    const title = String(input.title || input.text || 'TeamOps acceptance task').trim();
    const task = {
      id: input.id || this.nextId('task', this.taskRoot),
      title,
      priority: input.priority || 'P0',
      owner: String(input.owner || 'leader').trim(),
      status: input.status || 'todo',
      due_at: input.due_at || input.dueAt || new Date(Date.now() + 2 * 86400000).toISOString(),
      acceptance: Array.isArray(input.acceptance) && input.acceptance.length
        ? input.acceptance.map(String)
        : ['验收脚本通过', '输出文件可追溯', 'publish:false 保持默认'],
      risk_level: input.risk_level || input.riskLevel || 'medium',
      updates: [],
      blockers: [],
      acceptanceEvidence: Array.isArray(input.acceptanceEvidence) ? input.acceptanceEvidence.map(String) : [],
      createdAt: nowIso(),
      updatedAt: nowIso(),
      publish: false
    };
    this.saveTask(task);
    appendJsonl(this.eventLog, { type: 'task.created', id: task.id, at: nowIso() });
    return task;
  }

  saveTask(task) {
    task.updatedAt = task.updatedAt || nowIso();
    const jsonPath = path.join(this.taskRoot, `${task.id}.json`);
    const markdownPath = path.join(this.taskRoot, `${task.id}.md`);
    writeJson(jsonPath, task);
    writeText(markdownPath, this.taskMarkdown(task));
    return { ...task, path: relative(this.root, jsonPath), markdownPath: relative(this.root, markdownPath) };
  }

  taskMarkdown(task) {
    return [
      frontmatter({
        title: task.title,
        page_type: 'teamops_task',
        status: task.status,
        publish: false,
        source_refs: [task.id]
      }),
      `# ${task.title}`,
      '',
      `- Owner: ${task.owner}`,
      `- Priority: ${task.priority}`,
      `- Status: ${task.status}`,
      `- Due: ${task.due_at}`,
      '',
      '## Acceptance',
      '',
      ...task.acceptance.map((item) => `- ${item}`),
      '',
      '## Updates',
      '',
      ...(task.updates.length ? task.updates.map((item) => `- ${item.at}: ${item.text}`) : ['- No updates yet.']),
      ''
    ].join('\n');
  }

  getTask(taskId) {
    return readJson(path.join(this.taskRoot, `${taskId}.json`), null);
  }

  listTasks(filters = {}) {
    let tasks = readJsonFiles(this.taskRoot).map((item) => item.data);
    if (filters.status) tasks = tasks.filter((task) => task.status === filters.status);
    if (filters.owner) tasks = tasks.filter((task) => task.owner === filters.owner);
    return tasks.sort((a, b) => String(a.due_at || '').localeCompare(String(b.due_at || '')));
  }

  updateTask(taskId, input = {}) {
    const task = this.getTask(taskId);
    if (!task) throw new Error(`task not found: ${taskId}`);
    if (input.status) task.status = String(input.status);
    if (input.risk_level || input.riskLevel) task.risk_level = input.risk_level || input.riskLevel;
    if (input.due_at || input.dueAt) task.due_at = input.due_at || input.dueAt;
    if (input.text || input.update) {
      task.updates.push({ at: nowIso(), text: String(input.text || input.update), evidence: input.evidence || '' });
    }
    task.updatedAt = nowIso();
    appendJsonl(this.eventLog, { type: 'task.updated', id: task.id, status: task.status, at: nowIso() });
    return this.saveTask(task);
  }

  addBlocker(taskId, input = {}) {
    const task = this.getTask(taskId);
    if (!task) throw new Error(`task not found: ${taskId}`);
    const blocker = {
      id: `blocker_${sha(`${taskId}:${nowIso()}`).slice(0, 8)}`,
      text: String(input.text || input.blocker || '未描述阻塞'),
      owner: String(input.owner || task.owner),
      status: 'open',
      createdAt: nowIso()
    };
    task.blockers.push(blocker);
    task.status = 'blocked';
    task.updatedAt = nowIso();
    appendJsonl(this.eventLog, { type: 'task.blocker_added', id: task.id, blockerId: blocker.id, at: nowIso() });
    return this.saveTask(task);
  }

  completeTask(taskId, input = {}) {
    const task = this.getTask(taskId);
    if (!task) throw new Error(`task not found: ${taskId}`);
    task.status = 'done';
    task.acceptanceEvidence = Array.isArray(input.acceptanceEvidence) ? input.acceptanceEvidence.map(String) : task.acceptanceEvidence;
    if (input.evidence) task.acceptanceEvidence.push(String(input.evidence));
    task.updatedAt = nowIso();
    appendJsonl(this.eventLog, { type: 'task.completed', id: task.id, evidence: task.acceptanceEvidence, at: nowIso() });
    return this.saveTask(task);
  }

  recordStandup(input = {}) {
    const day = dateKey(input.date);
    const member = slug(input.member || input.owner || 'leader');
    const standup = {
      id: `standup_${day.replace(/-/g, '')}_${member}`,
      date: day,
      member,
      yesterday: Array.isArray(input.yesterday) ? input.yesterday.map(String) : String(input.yesterday || '').split(/\n|,/).map((x) => x.trim()).filter(Boolean),
      today: Array.isArray(input.today) ? input.today.map(String) : String(input.today || '').split(/\n|,/).map((x) => x.trim()).filter(Boolean),
      blockers: Array.isArray(input.blockers) ? input.blockers.map(String) : String(input.blockers || '').split(/\n|,/).map((x) => x.trim()).filter(Boolean),
      needsReview: !!input.needsReview,
      needsDecision: !!input.needsDecision,
      createdAt: nowIso(),
      publish: false
    };
    const jsonPath = path.join(this.standupRoot, `${standup.id}.json`);
    const markdownPath = path.join(this.standupRoot, `${standup.id}.md`);
    writeJson(jsonPath, standup);
    writeText(markdownPath, [
      frontmatter({
        title: `Standup ${standup.member} ${day}`,
        page_type: 'teamops_standup',
        status: 'draft',
        publish: false,
        source_refs: [standup.id]
      }),
      `# Standup ${standup.member} ${day}`,
      '',
      '## Yesterday',
      ...standup.yesterday.map((item) => `- ${item}`),
      '',
      '## Today',
      ...standup.today.map((item) => `- ${item}`),
      '',
      '## Blockers',
      ...(standup.blockers.length ? standup.blockers.map((item) => `- ${item}`) : ['- None']),
      ''
    ].join('\n'));
    appendJsonl(this.eventLog, { type: 'standup.recorded', id: standup.id, date: day, member, at: nowIso() });
    return { ...standup, path: relative(this.root, jsonPath), markdownPath: relative(this.root, markdownPath) };
  }

  standupsForDate(day) {
    return readJsonFiles(this.standupRoot).map((item) => item.data).filter((item) => item.date === day);
  }

  createReview(input = {}) {
    const review = {
      id: input.id || this.nextId('review', this.reviewRoot),
      taskId: String(input.taskId || input.task_id || ''),
      title: String(input.title || 'TeamOps review').trim(),
      reviewer: String(input.reviewer || 'codex'),
      status: input.status || 'open',
      ai_summary: String(input.ai_summary || input.aiSummary || 'Codex 初审摘要：检查任务验收、风险、证据路径和回归脚本。'),
      acceptanceEvidence: Array.isArray(input.acceptanceEvidence) ? input.acceptanceEvidence.map(String) : [],
      createdAt: nowIso(),
      updatedAt: nowIso(),
      publish: false
    };
    const jsonPath = path.join(this.reviewRoot, `${review.id}.json`);
    const markdownPath = path.join(this.reviewRoot, `${review.id}.md`);
    writeJson(jsonPath, review);
    writeText(markdownPath, [
      frontmatter({
        title: review.title,
        page_type: 'teamops_review',
        status: review.status,
        publish: false,
        source_refs: [review.id, review.taskId].filter(Boolean)
      }),
      `# ${review.title}`,
      '',
      `- Task: ${review.taskId || 'n/a'}`,
      `- Reviewer: ${review.reviewer}`,
      `- Status: ${review.status}`,
      '',
      '## AI Summary',
      '',
      review.ai_summary,
      ''
    ].join('\n'));
    appendJsonl(this.eventLog, { type: 'review.created', id: review.id, taskId: review.taskId, at: nowIso() });
    return { ...review, path: relative(this.root, jsonPath), markdownPath: relative(this.root, markdownPath) };
  }

  listReviews(filters = {}) {
    let reviews = readJsonFiles(this.reviewRoot).map((item) => item.data);
    if (filters.status) reviews = reviews.filter((review) => review.status === filters.status);
    return reviews.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }

  detectRisks(input = {}) {
    const day = dateKey(input.date);
    const now = Date.now();
    const tasks = this.listTasks();
    const reviews = this.listReviews();
    const standups = this.standupsForDate(day);
    const standupMembers = new Set(standups.map((item) => item.member));
    const risks = [];
    const activeTasks = tasks.filter((task) => !['done', 'cancelled'].includes(task.status));

    const pushRisk = (risk) => {
      const clean = {
        id: `risk_${sha(`${risk.signal}:${risk.subject}:${risk.evidence.join('|')}`).slice(0, 10)}`,
        date: day,
        level: risk.level || 'medium',
        signal: ALLOWED_SIGNALS.includes(risk.signal) ? risk.signal : 'task_no_update_24h',
        subject: risk.subject,
        evidence: risk.evidence,
        recommendation: risk.recommendation || '建议 leader 私聊确认阻塞，并补一条可验收的下一步动作。',
        createdAt: nowIso(),
        publish: false
      };
      const raw = JSON.stringify(clean);
      for (const label of FORBIDDEN_RISK_LABELS) {
        if (raw.includes(label)) throw new Error(`forbidden risk label emitted: ${label}`);
      }
      risks.push(clean);
    };

    for (const task of activeTasks) {
      const owner = slug(task.owner || 'unknown');
      if (!standupMembers.has(owner)) {
        pushRisk({
          level: task.priority === 'P0' ? 'medium' : 'low',
          signal: 'missing_standup',
          subject: task.id,
          evidence: [`owner=${owner}`, `date=${day}`, `task=${task.title}`],
          recommendation: '当前信号显示站会信息缺失，建议 leader 要求补充今日进展、阻塞和下一步验收物。'
        });
      }
      const hoursSinceUpdate = (now - new Date(task.updatedAt || task.createdAt || nowIso()).getTime()) / 36e5;
      if (hoursSinceUpdate >= 48) {
        pushRisk({
          level: 'high',
          signal: 'task_no_update_48h',
          subject: task.id,
          evidence: [`hoursSinceUpdate=${Math.round(hoursSinceUpdate)}`, `status=${task.status}`, `priority=${task.priority}`],
          recommendation: '当前任务存在停滞风险，建议拆出 30 分钟内能提交的证据动作。'
        });
      } else if (hoursSinceUpdate >= 24) {
        pushRisk({
          level: task.priority === 'P0' ? 'medium' : 'low',
          signal: 'task_no_update_24h',
          subject: task.id,
          evidence: [`hoursSinceUpdate=${Math.round(hoursSinceUpdate)}`, `status=${task.status}`, `priority=${task.priority}`],
          recommendation: '当前任务 24 小时无更新，建议补充最新证据路径或更新阻塞。'
        });
      }
      if (task.status === 'blocked' || (task.blockers || []).some((blocker) => blocker.status !== 'resolved')) {
        pushRisk({
          level: 'medium',
          signal: 'promise_unresolved',
          subject: task.id,
          evidence: [`openBlockers=${(task.blockers || []).filter((blocker) => blocker.status !== 'resolved').length}`, `task=${task.title}`],
          recommendation: '当前承诺动作未闭合，建议明确下一位 owner 和确认时间。'
        });
      }
      if (task.status === 'done' && !(task.acceptanceEvidence || []).length) {
        pushRisk({
          level: 'medium',
          signal: 'completed_without_acceptance',
          subject: task.id,
          evidence: [`status=${task.status}`, 'acceptanceEvidence=0'],
          recommendation: '当前交付证据不足，建议补充验收脚本、截图或产物路径。'
        });
      }
    }

    for (const review of reviews.filter((item) => item.status === 'open')) {
      const hoursOpen = (now - new Date(review.createdAt || nowIso()).getTime()) / 36e5;
      if (hoursOpen >= 24 || input.forceReviewTimeout) {
        pushRisk({
          level: 'medium',
          signal: 'review_timeout',
          subject: review.id,
          evidence: [`hoursOpen=${Math.round(hoursOpen)}`, `taskId=${review.taskId || 'n/a'}`],
          recommendation: '当前 Review 超时，建议确认 reviewer 下一步或拆出可先合入的低风险部分。'
        });
      }
    }

    const report = {
      id: `risk_report_${day}`,
      date: day,
      generatedAt: nowIso(),
      risks,
      allowedSignals: ALLOWED_SIGNALS,
      publish: false
    };
    const jsonPath = path.join(this.riskRoot, `${day}.json`);
    const markdownPath = path.join(this.riskRoot, `${day}.md`);
    writeJson(jsonPath, report);
    writeText(markdownPath, this.riskMarkdown(report));
    appendJsonl(this.eventLog, { type: 'risks.detected', date: day, count: risks.length, at: nowIso() });
    return { ...report, path: relative(this.root, jsonPath), markdownPath: relative(this.root, markdownPath) };
  }

  riskMarkdown(report) {
    return [
      frontmatter({
        title: `TeamOps Risk Report ${report.date}`,
        page_type: 'teamops_risk_report',
        status: 'draft',
        publish: false,
        source_refs: report.risks.map((risk) => risk.subject)
      }),
      `# TeamOps Risk Report ${report.date}`,
      '',
      ...(report.risks.length ? report.risks.flatMap((risk) => [
        `## ${risk.signal} · ${risk.subject}`,
        '',
        `- Level: ${risk.level}`,
        `- Recommendation: ${risk.recommendation}`,
        '- Evidence:',
        ...risk.evidence.map((item) => `  - ${item}`),
        ''
      ]) : ['No factual risk signals detected.', ''])
    ].join('\n');
  }

  feishuCard(kind, title, elements, meta = {}) {
    return {
      msg_type: 'interactive',
      card: {
        config: { wide_screen_mode: true },
        header: {
          title: { tag: 'plain_text', content: title },
          template: meta.template || 'blue'
        },
        elements: elements.map((content) => ({ tag: 'markdown', content }))
      },
      meta: { kind, dryRun: true, publish: false, ...meta }
    };
  }

  writeDryRunCard(day, name, card) {
    const cardPath = path.join(this.runtimeDryRunRoot, `${day}-${name}.json`);
    writeJson(cardPath, card);
    appendJsonl(this.eventLog, { type: 'feishu.card.dry_run', kind: name, path: relative(this.root, cardPath), at: nowIso() });
    return { ok: true, dryRun: true, path: relative(this.root, cardPath), card };
  }

  generateStandupCard(input = {}) {
    const day = dateKey(input.date);
    const standups = this.standupsForDate(day);
    const activeTasks = this.listTasks().filter((task) => !['done', 'cancelled'].includes(task.status));
    const elements = [
      `**今日站会 ${day}**`,
      `已提交：${standups.length}`,
      `活跃任务：${activeTasks.length}`,
      `阻塞任务：${activeTasks.filter((task) => task.status === 'blocked').length}`
    ];
    return this.writeDryRunCard(day, 'team-standup-card', this.feishuCard('team_standup_card', `TeamOps Standup ${day}`, elements));
  }

  generateTaskCard(input = {}) {
    const day = dateKey(input.date);
    const tasks = input.taskId ? [this.getTask(input.taskId)].filter(Boolean) : this.listTasks().slice(0, 8);
    const elements = tasks.length
      ? tasks.map((task) => `**${task.title}**\nOwner: ${task.owner} · ${task.priority} · ${task.status}\nAcceptance: ${task.acceptance.join('; ')}`)
      : ['当前没有团队任务。'];
    return this.writeDryRunCard(day, 'team-task-card', this.feishuCard('team_task_card', `TeamOps Tasks ${day}`, elements));
  }

  generateReviewCard(input = {}) {
    const day = dateKey(input.date);
    const reviews = input.reviewId ? [this.listReviews().find((review) => review.id === input.reviewId)].filter(Boolean) : this.listReviews().slice(0, 6);
    const elements = reviews.length
      ? reviews.map((review) => `**${review.title}**\nTask: ${review.taskId || 'n/a'} · ${review.status}\n${review.ai_summary}`)
      : ['当前没有 Review 记录。'];
    return this.writeDryRunCard(day, 'team-review-card', this.feishuCard('team_review_card', `TeamOps Reviews ${day}`, elements));
  }

  generateRiskCard(input = {}) {
    const report = this.detectRisks(input);
    const elements = report.risks.length
      ? report.risks.map((risk) => `**${risk.signal}** · ${risk.subject}\n${risk.recommendation}\nEvidence: ${risk.evidence.join('; ')}`)
      : ['当前没有事实风险信号。'];
    return this.writeDryRunCard(report.date, 'team-risk-card', this.feishuCard('team_risk_card', `TeamOps Risks ${report.date}`, elements, { template: 'red' }));
  }

  generateTechSharingCandidates(input = {}) {
    const day = dateKey(input.date);
    const reviews = this.listReviews().slice(0, 8);
    const tasks = this.listTasks().filter((task) => ['done', 'review'].includes(task.status)).slice(0, 8);
    const candidates = [
      ...reviews.map((review) => ({
        id: `share_${sha(review.id).slice(0, 8)}`,
        title: `${review.title} 复盘分享`,
        source: review.id,
        reason: 'Review 已产生 AI 初审摘要，适合沉淀为团队经验。'
      })),
      ...tasks.map((task) => ({
        id: `share_${sha(task.id).slice(0, 8)}`,
        title: `${task.title} 交付经验`,
        source: task.id,
        reason: '任务进入验收或完成状态，适合沉淀可复用做法。'
      }))
    ];
    const jsonPath = path.join(this.shareRoot, `${day}-candidates.json`);
    const markdownPath = path.join(this.shareRoot, `${day}-candidates.md`);
    writeJson(jsonPath, { date: day, generatedAt: nowIso(), candidates, publish: false });
    writeText(markdownPath, [
      frontmatter({
        title: `Team Learning Candidates ${day}`,
        page_type: 'team_learning_candidates',
        status: 'draft',
        publish: false,
        source_refs: candidates.map((item) => item.source)
      }),
      `# Team Learning Candidates ${day}`,
      '',
      ...(candidates.length ? candidates.map((item) => `- ${item.title}: ${item.reason} (${item.source})`) : ['- 暂无候选，先补 Review 或已验收任务。']),
      ''
    ].join('\n'));
    appendJsonl(this.eventLog, { type: 'team_learning.candidates_generated', count: candidates.length, at: nowIso() });
    return { date: day, candidates, path: relative(this.root, jsonPath), markdownPath: relative(this.root, markdownPath) };
  }

  generateWeeklyRetro(input = {}) {
    const day = dateKey(input.date);
    const tasks = this.listTasks();
    const reviews = this.listReviews();
    const latestRisk = readJson(path.join(this.riskRoot, `${day}.json`), { risks: [] });
    const retro = {
      id: `retro_${day}`,
      date: day,
      generatedAt: nowIso(),
      completedTasks: tasks.filter((task) => task.status === 'done').length,
      activeTasks: tasks.filter((task) => !['done', 'cancelled'].includes(task.status)).length,
      openReviews: reviews.filter((review) => review.status === 'open').length,
      riskSignals: latestRisk.risks?.length || 0,
      actions: [
        '把没有验收证据的完成项补齐 evidence。',
        '把高风险或阻塞项拆成下一工作日第一动作。',
        '从 Review 摘要中选择一个团队分享候选。'
      ],
      publish: false
    };
    const jsonPath = path.join(this.retroRoot, `${day}.json`);
    const markdownPath = path.join(this.retroRoot, `${day}.md`);
    writeJson(jsonPath, retro);
    writeText(markdownPath, [
      frontmatter({
        title: `TeamOps Weekly Retro ${day}`,
        page_type: 'teamops_weekly_retro',
        status: 'draft',
        publish: false,
        source_refs: [latestRisk.id || `risk_report_${day}`]
      }),
      `# TeamOps Weekly Retro ${day}`,
      '',
      `- Completed tasks: ${retro.completedTasks}`,
      `- Active tasks: ${retro.activeTasks}`,
      `- Open reviews: ${retro.openReviews}`,
      `- Risk signals: ${retro.riskSignals}`,
      '',
      '## Next Actions',
      '',
      ...retro.actions.map((item) => `- ${item}`),
      ''
    ].join('\n'));
    writeText(path.join(this.learningRetroRoot, `${day}.md`), fs.readFileSync(markdownPath, 'utf8'));
    appendJsonl(this.eventLog, { type: 'retro.generated', id: retro.id, at: nowIso() });
    return { ...retro, path: relative(this.root, jsonPath), markdownPath: relative(this.root, markdownPath) };
  }

  dashboard() {
    const tasks = this.listTasks();
    const reviews = this.listReviews();
    const day = dateKey();
    const standups = this.standupsForDate(day);
    const riskReport = readJson(path.join(this.riskRoot, `${day}.json`), { risks: [] });
    return {
      ok: true,
      date: day,
      counts: {
        tasks: tasks.length,
        activeTasks: tasks.filter((task) => !['done', 'cancelled'].includes(task.status)).length,
        blockedTasks: tasks.filter((task) => task.status === 'blocked').length,
        standups: standups.length,
        reviews: reviews.length,
        openReviews: reviews.filter((review) => review.status === 'open').length,
        risks: riskReport.risks?.length || 0
      },
      tasks: tasks.slice(0, 12),
      standups,
      reviews: reviews.slice(0, 8),
      risks: riskReport.risks || [],
      publish: false
    };
  }

  runDaily(input = {}) {
    const taskCard = this.generateTaskCard(input);
    const standupCard = this.generateStandupCard(input);
    const riskCard = this.generateRiskCard(input);
    const shares = this.generateTechSharingCandidates(input);
    const retro = input.retro ? this.generateWeeklyRetro(input) : null;
    return { ok: true, taskCard, standupCard, riskCard, shares, retro };
  }

  handleCommand(command) {
    const parsed = typeof command === 'string' ? parseFeishuCommand(command) : command;
    if (!parsed.isCommand) return { handled: false };
    if (parsed.domain === 'team') {
      if (parsed.action === 'create' && parsed.args[0] === 'task') {
        return { handled: true, mode: 'team_task_created', task: this.createTask({ title: parsed.args.slice(1).join(' ') || parsed.text }) };
      }
      if (parsed.action === 'tasks') return { handled: true, mode: 'team_tasks', card: this.generateTaskCard() };
      if (parsed.action === 'blockers' || parsed.action === 'risk') return { handled: true, mode: 'team_risks', card: this.generateRiskCard() };
      if (parsed.action === 'review') return { handled: true, mode: 'team_review', card: this.generateReviewCard() };
      if (parsed.action === 'retro') return { handled: true, mode: 'team_retro', retro: this.generateWeeklyRetro() };
      if (parsed.action === 'share') return { handled: true, mode: 'team_share', shares: this.generateTechSharingCandidates() };
      return { handled: true, mode: 'team_dashboard', dashboard: this.dashboard(), card: this.generateStandupCard() };
    }
    return { handled: true, mode: `${parsed.domain}_${parsed.action}`, command: parsed };
  }
}

module.exports = {
  TeamOpsEngine,
  parseFeishuCommand,
  FORBIDDEN_RISK_LABELS,
  ALLOWED_SIGNALS
};
