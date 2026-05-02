const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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

function clampNumber(value, fallback = 0, min = 0, max = 1) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(min, Math.min(max, numeric));
}

function readJsonFiles(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  return fs.readdirSync(dirPath)
    .filter((name) => name.endsWith('.json'))
    .map((name) => ({ name, filePath: path.join(dirPath, name), data: readJson(path.join(dirPath, name), null) }))
    .filter((item) => item.data);
}

function yamlFrontmatter(fields) {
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

class ProductLoopEngine {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
    this.baseRoot = path.join(this.root, 'knowledge', 'product-loop');
    this.rawRoot = path.join(this.baseRoot, 'raw-events');
    this.normalizedRoot = path.join(this.baseRoot, 'normalized-events');
    this.stateRoot = path.join(this.baseRoot, 'daily-state');
    this.recommendationRoot = path.join(this.baseRoot, 'recommendations');
    this.feedbackRoot = path.join(this.baseRoot, 'feedback');
    this.weeklyRoot = path.join(this.baseRoot, 'weekly-reports');
    this.strategyRoot = path.join(this.baseRoot, 'strategy-updates');
    this.experimentRoot = path.join(this.baseRoot, 'experiments');
    this.runtimeDryRunRoot = path.join(this.root, 'runtime', 'feishu-dryrun');
    this.eventLog = path.join(this.baseRoot, 'events.jsonl');
    this.ensureLayout();
  }

  ensureLayout() {
    [
      this.baseRoot,
      this.rawRoot,
      this.normalizedRoot,
      this.stateRoot,
      this.recommendationRoot,
      this.feedbackRoot,
      this.weeklyRoot,
      this.strategyRoot,
      this.experimentRoot,
      this.runtimeDryRunRoot
    ].forEach(ensureDir);
  }

  eventId(prefix, payload) {
    return `${prefix}_${dateKey()}_${sha(`${JSON.stringify(payload)}:${nowIso()}`).slice(0, 10)}`;
  }

  recordManualState(input = {}) {
    const day = dateKey(input.date);
    const payload = {
      mood: input.mood || input.moodLabel || '',
      energy: input.energy == null ? null : clampNumber(input.energy, 0, 0, 5),
      stress: input.stress == null ? null : clampNumber(input.stress, 0, 0, 5),
      sleepHours: input.sleepHours == null ? null : clampNumber(input.sleepHours, 0, 0, 24),
      focusMinutes: input.focusMinutes == null ? 0 : clampNumber(input.focusMinutes, 0, 0, 1440),
      planned: Array.isArray(input.planned) ? input.planned.map(String) : String(input.planned || '').split(/\n|,/).map((x) => x.trim()).filter(Boolean),
      completed: Array.isArray(input.completed) ? input.completed.map(String) : String(input.completed || '').split(/\n|,/).map((x) => x.trim()).filter(Boolean),
      blockers: Array.isArray(input.blockers) ? input.blockers.map(String) : String(input.blockers || '').split(/\n|,/).map((x) => x.trim()).filter(Boolean),
      notes: String(input.notes || '').trim()
    };
    const raw = {
      id: this.eventId('raw_manual', payload),
      date: day,
      source: 'manual-log',
      collectedAt: nowIso(),
      payload,
      publish: false
    };
    const rawPath = path.join(this.rawRoot, `${raw.id}.json`);
    writeJson(rawPath, raw);

    const normalized = this.normalizeManualEvent(raw);
    const normalizedPath = path.join(this.normalizedRoot, `${raw.id}.json`);
    writeJson(normalizedPath, normalized);
    appendJsonl(this.eventLog, { type: 'manual_state.recorded', id: raw.id, date: day, at: nowIso() });
    const state = this.collectDailyState({ date: day });
    return {
      raw,
      normalized,
      state,
      paths: {
        raw: relative(this.root, rawPath),
        normalized: relative(this.root, normalizedPath)
      }
    };
  }

  normalizeManualEvent(raw) {
    const payload = raw.payload || {};
    const metrics = [];
    for (const metric of ['energy', 'stress', 'sleepHours', 'focusMinutes']) {
      if (payload[metric] != null) {
        metrics.push({
          key: metric,
          value: payload[metric],
          unit: metric === 'sleepHours' ? 'hours' : metric === 'focusMinutes' ? 'minutes' : 'score'
        });
      }
    }
    return {
      id: raw.id.replace(/^raw_/, 'normalized_'),
      rawEventId: raw.id,
      date: raw.date,
      source: raw.source,
      normalizedAt: nowIso(),
      signals: {
        plannedCount: payload.planned?.length || 0,
        completedCount: payload.completed?.length || 0,
        blockerCount: payload.blockers?.length || 0,
        hasNotes: !!payload.notes
      },
      metrics,
      publish: false
    };
  }

  rawEventsForDate(day) {
    return readJsonFiles(this.rawRoot)
      .map((item) => ({ ...item.data, path: relative(this.root, item.filePath) }))
      .filter((event) => dateKey(event.date || event.collectedAt) === day);
  }

  collectDailyState(input = {}) {
    const day = dateKey(input.date);
    const rawEvents = this.rawEventsForDate(day);
    const manualEvents = rawEvents.filter((event) => event.source === 'manual-log');
    const planned = manualEvents.flatMap((event) => event.payload?.planned || []);
    const completed = manualEvents.flatMap((event) => event.payload?.completed || []);
    const blockers = manualEvents.flatMap((event) => event.payload?.blockers || []);
    const focusMinutes = manualEvents.reduce((sum, event) => sum + Number(event.payload?.focusMinutes || 0), 0);
    const energyValues = manualEvents.map((event) => event.payload?.energy).filter((value) => Number.isFinite(Number(value))).map(Number);
    const stressValues = manualEvents.map((event) => event.payload?.stress).filter((value) => Number.isFinite(Number(value))).map(Number);
    const sleepValues = manualEvents.map((event) => event.payload?.sleepHours).filter((value) => Number.isFinite(Number(value))).map(Number);
    const avg = (values) => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 100) / 100 : null;

    const dailyReadingCards = this.countFilesForDate(path.join(this.root, 'knowledge', 'daily-reading'), day, '.md');
    const teamTaskStats = this.teamTaskStats();
    const learningProgress = this.learningProgressStats();
    const plannedCount = planned.length;
    const completedCount = completed.length;
    const completionRate = plannedCount ? completedCount / plannedCount : (completedCount ? 1 : 0);

    const state = {
      id: `daily_state_${day}`,
      date: day,
      generatedAt: nowIso(),
      inputs: {
        rawEvents: rawEvents.map((event) => event.path),
        manualLogCount: manualEvents.length,
        dailyReadingCards,
        teamTaskStats,
        learningProgress
      },
      metrics: {
        plannedCount,
        completedCount,
        completionRate: Math.round(completionRate * 100) / 100,
        blockerCount: blockers.length,
        focusMinutes,
        averageEnergy: avg(energyValues),
        averageStress: avg(stressValues),
        sleepHours: sleepValues.length ? sleepValues[sleepValues.length - 1] : null
      },
      planned,
      completed,
      blockers,
      evidence: [
        ...rawEvents.map((event) => event.path),
        `daily-reading files for ${day}: ${dailyReadingCards}`,
        `team active tasks: ${teamTaskStats.active}`,
        `learning roadmap topics: ${learningProgress.topicCount}`
      ],
      publish: false
    };

    const jsonPath = path.join(this.stateRoot, `${day}.json`);
    const markdownPath = path.join(this.stateRoot, `${day}.md`);
    writeJson(jsonPath, state);
    writeText(markdownPath, this.dailyStateMarkdown(state));
    appendJsonl(this.eventLog, { type: 'daily_state.collected', id: state.id, date: day, at: nowIso() });
    return {
      ...state,
      path: relative(this.root, jsonPath),
      markdownPath: relative(this.root, markdownPath)
    };
  }

  dailyStateMarkdown(state) {
    return [
      yamlFrontmatter({
        title: `Product Loop Daily State ${state.date}`,
        page_type: 'product_loop_daily_state',
        status: 'draft',
        publish: false,
        source_refs: state.evidence
      }),
      `# Product Loop Daily State ${state.date}`,
      '',
      '## Metrics',
      '',
      `- Planned: ${state.metrics.plannedCount}`,
      `- Completed: ${state.metrics.completedCount}`,
      `- Completion rate: ${Math.round(state.metrics.completionRate * 100)}%`,
      `- Focus minutes: ${state.metrics.focusMinutes}`,
      `- Blockers: ${state.metrics.blockerCount}`,
      `- Sleep hours: ${state.metrics.sleepHours ?? 'not recorded'}`,
      '',
      '## Evidence',
      '',
      ...state.evidence.map((item) => `- ${item}`),
      ''
    ].join('\n');
  }

  countFilesForDate(rootDir, day, extension) {
    if (!fs.existsSync(rootDir)) return 0;
    let count = 0;
    const scan = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          scan(fullPath);
        } else if (entry.name.endsWith(extension)) {
          const stat = fs.statSync(fullPath);
          if (entry.name.includes(day) || dateKey(stat.mtime.toISOString()) === day) count += 1;
        }
      }
    };
    scan(rootDir);
    return count;
  }

  teamTaskStats() {
    const taskDir = path.join(this.root, 'teamops', 'tasks');
    const tasks = readJsonFiles(taskDir).map((item) => item.data);
    return {
      total: tasks.length,
      active: tasks.filter((task) => !['done', 'cancelled'].includes(task.status)).length,
      blocked: tasks.filter((task) => task.status === 'blocked').length,
      review: tasks.filter((task) => task.status === 'review').length
    };
  }

  learningProgressStats() {
    const progressPath = path.join(this.root, 'knowledge', 'learning-system', 'progress', 'mastery-state.json');
    const progress = readJson(progressPath, { topics: [] });
    return {
      topicCount: Array.isArray(progress.topics) ? progress.topics.length : 0,
      averageMastery: Array.isArray(progress.topics) && progress.topics.length
        ? Math.round(progress.topics.reduce((sum, topic) => sum + Number(topic.mastery?.current || 0), 0) / progress.topics.length * 100) / 100
        : 0
    };
  }

  loadDailyState(day) {
    return readJson(path.join(this.stateRoot, `${day}.json`), null);
  }

  today(input = {}) {
    const day = dateKey(input.date);
    const state = this.loadDailyState(day) || this.collectDailyState({ date: day });
    const recommendations = this.recommendationsForDate(day);
    return {
      ok: true,
      date: day,
      state,
      recommendations,
      weeklyReport: this.latestWeeklyReport(day)
    };
  }

  generateRecommendations(input = {}) {
    const day = dateKey(input.date);
    const state = this.loadDailyState(day) || this.collectDailyState({ date: day });
    const metrics = state.metrics || {};
    const recommendations = [];
    const add = (seed) => {
      const id = `rec_${day.replace(/-/g, '')}_${sha(`${seed.title}:${seed.action}`).slice(0, 8)}`;
      recommendations.push({
        id,
        date: day,
        title: seed.title,
        action: seed.action,
        rationale: seed.rationale,
        evidence: seed.evidence,
        healthBoundary: !!seed.healthBoundary,
        status: 'proposed',
        feedbackCount: 0,
        createdAt: nowIso(),
        publish: false
      });
    };

    if ((metrics.blockerCount || 0) > 0) {
      add({
        title: '先处理今日阻塞',
        action: '在下一个 25 分钟工作块只处理排在第一位的阻塞，写下阻塞人、阻塞材料和下一步请求，然后再切换任务。',
        rationale: '阻塞如果不先清理，会让后续计划继续堆积。',
        evidence: [`blockerCount=${metrics.blockerCount}`, ...(state.blockers || []).slice(0, 3)]
      });
    }

    if ((metrics.plannedCount || 0) === 0 || (metrics.completionRate || 0) < 0.6) {
      add({
        title: '把今日任务压到三个可验收动作',
        action: '写下 3 个今天必须完成的动作，每个动作都带一个可检查产物路径或验收句子；完成一个再开下一个。',
        rationale: '计划数和完成率显示当前闭环需要更小颗粒的任务。',
        evidence: [`plannedCount=${metrics.plannedCount || 0}`, `completionRate=${metrics.completionRate || 0}`]
      });
    }

    if ((metrics.sleepHours != null && metrics.sleepHours < 6.5) || (metrics.averageEnergy != null && metrics.averageEnergy <= 2)) {
      add({
        title: '降低晚间刺激输入',
        action: '今晚把高刺激信息流截止到 23:10，23:20 前只保留低亮度复盘和明日第一任务，不追加新论坛或群聊输入。健康边界：这不是诊断或治疗建议，只用于个人节律记录和自我管理。',
        rationale: '睡眠或能量信号偏低时，建议先保护恢复窗口。',
        evidence: [`sleepHours=${metrics.sleepHours ?? 'not_recorded'}`, `averageEnergy=${metrics.averageEnergy ?? 'not_recorded'}`],
        healthBoundary: true
      });
    }

    if ((state.inputs?.dailyReadingCards || 0) > 0 || (state.inputs?.learningProgress?.topicCount || 0) > 0) {
      add({
        title: '把学习输入转成一个可复用卡片',
        action: '从今日阅读或学习路线中选一个概念，补一张包含“问题、机制、实践任务、Mermaid”的知识卡，再把它挂到当前项目任务。',
        rationale: '输入已经存在，闭环需要可复用输出和实践任务。',
        evidence: [`dailyReadingCards=${state.inputs.dailyReadingCards}`, `learningTopics=${state.inputs.learningProgress.topicCount}`]
      });
    }

    if (!recommendations.length) {
      add({
        title: '补一条真实状态输入',
        action: '先用 /api/product-loop/state/manual 或脚本记录今日计划、完成、阻塞和能量，再生成下一轮建议。',
        rationale: '当前没有足够真实输入，系统优先要求补证据而不是空泛建议。',
        evidence: ['rawEvents=0', 'manualLogCount=0']
      });
    }

    const payload = {
      date: day,
      generatedAt: nowIso(),
      recommendations,
      publish: false
    };
    const jsonPath = path.join(this.recommendationRoot, `${day}.json`);
    const markdownPath = path.join(this.recommendationRoot, `${day}.md`);
    writeJson(jsonPath, payload);
    writeText(markdownPath, this.recommendationMarkdown(payload));
    appendJsonl(this.eventLog, { type: 'recommendations.generated', date: day, count: recommendations.length, at: nowIso() });
    return {
      ...payload,
      path: relative(this.root, jsonPath),
      markdownPath: relative(this.root, markdownPath)
    };
  }

  recommendationMarkdown(payload) {
    return [
      yamlFrontmatter({
        title: `Product Loop Recommendations ${payload.date}`,
        page_type: 'product_loop_recommendations',
        status: 'draft',
        publish: false,
        source_refs: payload.recommendations.flatMap((item) => item.evidence)
      }),
      `# Product Loop Recommendations ${payload.date}`,
      '',
      ...payload.recommendations.flatMap((rec) => [
        `## ${rec.title}`,
        '',
        `- Action: ${rec.action}`,
        `- Status: ${rec.status}`,
        '- Evidence:',
        ...rec.evidence.map((item) => `  - ${item}`),
        ''
      ])
    ].join('\n');
  }

  recommendationsForDate(day) {
    const payload = readJson(path.join(this.recommendationRoot, `${day}.json`), null);
    return payload?.recommendations || [];
  }

  findRecommendation(recommendationId) {
    for (const item of readJsonFiles(this.recommendationRoot)) {
      const found = (item.data.recommendations || []).find((rec) => rec.id === recommendationId);
      if (found) return { recommendation: found, date: item.data.date, filePath: item.filePath, payload: item.data };
    }
    return null;
  }

  pushRecommendationsFeishu(input = {}) {
    const day = dateKey(input.date);
    let recommendations = this.recommendationsForDate(day);
    if (!recommendations.length) {
      recommendations = this.generateRecommendations({ date: day }).recommendations;
    }
    const card = {
      msg_type: 'interactive',
      card: {
        config: { wide_screen_mode: true },
        header: {
          title: { tag: 'plain_text', content: `Product Loop 今日建议 ${day}` },
          template: 'turquoise'
        },
        elements: recommendations.map((rec) => ({
          tag: 'markdown',
          content: `**${rec.title}**\n${rec.action}\n\nEvidence: ${rec.evidence.join('; ')}`
        }))
      },
      meta: {
        dryRun: input.dryRun !== false,
        recommendationIds: recommendations.map((rec) => rec.id),
        publish: false
      }
    };
    const dryRunPath = path.join(this.runtimeDryRunRoot, `${day}-product-recommendations.json`);
    writeJson(dryRunPath, card);
    appendJsonl(this.eventLog, { type: 'feishu.product_card.dry_run', date: day, path: relative(this.root, dryRunPath), at: nowIso() });
    return { ok: true, dryRun: true, path: relative(this.root, dryRunPath), card };
  }

  recordFeedback(recommendationId, input = {}) {
    const found = this.findRecommendation(recommendationId);
    if (!found) throw new Error(`recommendation not found: ${recommendationId}`);
    const feedback = {
      id: `fb_${sha(`${recommendationId}:${nowIso()}`).slice(0, 12)}`,
      recommendationId,
      date: dateKey(input.date || found.date),
      executed: input.executed === true || input.executed === 'true',
      effectiveScore: clampNumber(input.effectiveScore ?? input.score, 0, 0, 1),
      note: String(input.note || ''),
      createdAt: nowIso(),
      publish: false
    };
    const feedbackPath = path.join(this.feedbackRoot, `${feedback.id}.json`);
    writeJson(feedbackPath, feedback);
    const target = found.payload.recommendations.find((rec) => rec.id === recommendationId);
    if (target) {
      target.status = feedback.executed ? 'feedback_recorded' : 'skipped';
      target.feedbackCount = Number(target.feedbackCount || 0) + 1;
      writeJson(found.filePath, found.payload);
    }
    appendJsonl(this.eventLog, { type: 'recommendation.feedback_recorded', recommendationId, feedbackId: feedback.id, at: nowIso() });
    return { ...feedback, path: relative(this.root, feedbackPath) };
  }

  feedbackItems() {
    return readJsonFiles(this.feedbackRoot).map((item) => item.data);
  }

  generateWeeklyReport(input = {}) {
    const end = new Date(`${dateKey(input.date)}T12:00:00.000Z`);
    const days = Array.from({ length: 7 }, (_, index) => {
      const d = new Date(end.getTime() - (6 - index) * 86400000);
      return d.toISOString().slice(0, 10);
    });
    const recommendations = days.flatMap((day) => this.recommendationsForDate(day));
    const feedback = this.feedbackItems().filter((item) => days.includes(dateKey(item.date || item.createdAt)));
    const executed = feedback.filter((item) => item.executed);
    const effective = executed.filter((item) => Number(item.effectiveScore || 0) >= 0.7);
    const report = {
      id: `weekly_report_${days[0]}_${days[6]}`,
      range: { start: days[0], end: days[6] },
      generatedAt: nowIso(),
      totals: {
        recommendations: recommendations.length,
        feedback: feedback.length,
        executed: executed.length,
        effective: effective.length
      },
      executionRate: recommendations.length ? Math.round(executed.length / recommendations.length * 100) / 100 : 0,
      effectiveRate: executed.length ? Math.round(effective.length / executed.length * 100) / 100 : 0,
      evidence: [
        `recommendations=${recommendations.length}`,
        `feedback=${feedback.length}`,
        `executed=${executed.length}`,
        `effective=${effective.length}`
      ],
      publish: false
    };
    const jsonPath = path.join(this.weeklyRoot, `${report.range.end}.json`);
    const markdownPath = path.join(this.weeklyRoot, `${report.range.end}.md`);
    writeJson(jsonPath, report);
    writeText(markdownPath, [
      yamlFrontmatter({
        title: `Product Loop Weekly Report ${report.range.start} to ${report.range.end}`,
        page_type: 'product_loop_weekly_report',
        status: 'draft',
        publish: false,
        source_refs: report.evidence
      }),
      `# Product Loop Weekly Report ${report.range.start} to ${report.range.end}`,
      '',
      `- Execution rate: ${Math.round(report.executionRate * 100)}%`,
      `- Effective rate: ${Math.round(report.effectiveRate * 100)}%`,
      `- Recommendations: ${report.totals.recommendations}`,
      `- Feedback: ${report.totals.feedback}`,
      ''
    ].join('\n'));
    appendJsonl(this.eventLog, { type: 'weekly_report.generated', id: report.id, at: nowIso() });
    return { ...report, path: relative(this.root, jsonPath), markdownPath: relative(this.root, markdownPath) };
  }

  latestWeeklyReport(day) {
    const report = readJson(path.join(this.weeklyRoot, `${day}.json`), null);
    if (report) return report;
    const reports = readJsonFiles(this.weeklyRoot).sort((a, b) => a.name.localeCompare(b.name));
    return reports.length ? reports[reports.length - 1].data : null;
  }

  updateStrategy(input = {}) {
    const day = dateKey(input.date);
    const report = this.latestWeeklyReport(day) || this.generateWeeklyReport({ date: day });
    const strategy = {
      id: `strategy_update_${day}`,
      date: day,
      generatedAt: nowIso(),
      rules: [
        report.executionRate < 0.5
          ? 'Next day recommendations must be capped at three actions and each action must include a visible artifact.'
          : 'Keep recommendation volume stable and continue collecting feedback.',
        report.effectiveRate < 0.5
          ? 'Prefer earlier evidence review before proposing behavioral changes.'
          : 'Reuse effective recommendations as templates for similar days.'
      ],
      evidence: [`weeklyReport=${report.id || report.path}`, `executionRate=${report.executionRate}`, `effectiveRate=${report.effectiveRate}`],
      publish: false
    };
    const jsonPath = path.join(this.strategyRoot, `${day}.json`);
    const markdownPath = path.join(this.strategyRoot, `${day}.md`);
    writeJson(jsonPath, strategy);
    writeText(markdownPath, [
      yamlFrontmatter({
        title: `Product Loop Strategy Update ${day}`,
        page_type: 'product_loop_strategy_update',
        status: 'draft',
        publish: false,
        source_refs: strategy.evidence
      }),
      `# Product Loop Strategy Update ${day}`,
      '',
      ...strategy.rules.map((rule) => `- ${rule}`),
      ''
    ].join('\n'));
    return { ...strategy, path: relative(this.root, jsonPath), markdownPath: relative(this.root, markdownPath) };
  }

  runDaily(input = {}) {
    const day = dateKey(input.date);
    const state = this.collectDailyState({ date: day });
    const recommendations = this.generateRecommendations({ date: day });
    const feishu = this.pushRecommendationsFeishu({ date: day, dryRun: input.dryRun !== false });
    return { ok: true, date: day, state, recommendations, feishu };
  }
}

module.exports = {
  ProductLoopEngine,
  dateKey
};
