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

function writeJson(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + '\n');
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function writeText(filePath, value) {
  try {
    ensureDir(path.dirname(filePath));
    fs.writeFileSync(filePath, value.endsWith('\n') ? value : `${value}\n`);
  } catch (e) {
    if (e.code === 'EACCES') {
      // 权限不足时静默跳过，不崩溃
      console.warn(`[learning-roadmap] EACCES: cannot write ${filePath}, skipping`);
    } else {
      throw e;
    }
  }
}

function relative(root, target) {
  return path.relative(root, target).replace(/\\/g, '/');
}

function sha(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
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

const TOPICS = [
  {
    id: 'control-loop-product',
    name: '控制论闭环产品',
    priority: 'P0',
    audience: 'both',
    goal: '把控制论闭环做成可运行产品',
    sources: ['Feedback Control of Dynamic Systems', 'Tiny Habits', 'Designing Data-Intensive Applications'],
    outputs: ['daily_lesson', 'knowledge_card', 'practice_task', 'team_training_card'],
    mastery: { current: 0.2, target: 0.8 },
    practice: '实现一个状态采集、建议、反馈、周报的最小闭环。'
  },
  {
    id: 'behavior-science',
    name: '行为科学',
    priority: 'P0',
    audience: 'personal',
    goal: '把习惯设计和行为反馈转成产品规则',
    sources: ['Tiny Habits', 'Hooked', 'Atomic Habits'],
    outputs: ['daily_lesson', 'practice_task'],
    mastery: { current: 0.25, target: 0.75 },
    practice: '把一个泛建议改成可反馈的微动作。'
  },
  {
    id: 'data-engineering',
    name: '数据工程',
    priority: 'P0',
    audience: 'both',
    goal: '让事件、状态、检索和报告可追溯',
    sources: ['Designing Data-Intensive Applications', 'The Data Warehouse Toolkit'],
    outputs: ['knowledge_card', 'practice_task', 'team_training_card'],
    mastery: { current: 0.35, target: 0.85 },
    practice: '为一个 JSONL 事件流设计 schema、索引和回放脚本。'
  },
  {
    id: 'device-api',
    name: '设备 API',
    priority: 'P1',
    audience: 'personal',
    goal: '把终端数据通过 Adapter 进入产品闭环',
    sources: ['Android Health Connect docs', 'Apple HealthKit docs', 'Oura API docs'],
    outputs: ['knowledge_card', 'practice_task'],
    mastery: { current: 0.1, target: 0.65 },
    practice: '实现 manual-log adapter 并把事件归一化为 Product Loop 输入。'
  },
  {
    id: 'product-management',
    name: '产品管理',
    priority: 'P0',
    audience: 'both',
    goal: '把学习和团队管理绑定真实产品问题',
    sources: ['Inspired', 'Continuous Discovery Habits'],
    outputs: ['daily_lesson', 'team_training_card'],
    mastery: { current: 0.3, target: 0.8 },
    practice: '为一条建议补齐用户、场景、证据和验收。'
  },
  {
    id: 'privacy-legal',
    name: '隐私法律与健康边界',
    priority: 'P0',
    audience: 'both',
    goal: '确保健康、隐私、团队评价都不越界',
    sources: ['GDPR primer', 'HIPAA overview', 'PRC Personal Information Protection Law'],
    outputs: ['knowledge_card', 'team_training_card'],
    mastery: { current: 0.25, target: 0.8 },
    practice: '检查建议文本是否避免诊断、治疗和人格评价。'
  },
  {
    id: 'embodied-intelligence',
    name: '具身智能',
    priority: 'P2',
    audience: 'personal',
    goal: '把长期研究路线和当前产品问题保持连接',
    sources: ['DeepMind robotics papers', 'Open X-Embodiment papers'],
    outputs: ['knowledge_card'],
    mastery: { current: 0.05, target: 0.45 },
    practice: '写一张“可迁移到 Personal OS 的闭环思想”卡片。'
  },
  {
    id: 'android-xr',
    name: 'Android XR',
    priority: 'P2',
    audience: 'personal',
    goal: '为未来空间状态看板预留技术路线',
    sources: ['Android XR SDK docs', 'OpenXR docs'],
    outputs: ['knowledge_card', 'practice_task'],
    mastery: { current: 0.05, target: 0.5 },
    practice: '设计只调用 Product Loop API 的空间状态看板协议。'
  },
  {
    id: 'harmonyos-xinchuang',
    name: '鸿蒙与信创',
    priority: 'P2',
    audience: 'personal',
    goal: '为国内终端和政企交付保留实现语言',
    sources: ['HarmonyOS ArkTS docs', 'OpenHarmony docs'],
    outputs: ['knowledge_card', 'practice_task'],
    mastery: { current: 0.08, target: 0.5 },
    practice: '设计 HarmonyOS 今日建议页面调用协议。'
  },
  {
    id: 'control-loop-basics',
    name: '控制论闭环基础',
    priority: 'P0',
    audience: 'team',
    goal: '让团队理解状态、动作、反馈、修正',
    sources: ['Feedback Control of Dynamic Systems', 'Thinking in Systems'],
    outputs: ['team_training_card', 'practice_task'],
    mastery: { current: 0.2, target: 0.75 },
    practice: '团队用一个真实任务画出反馈回路。'
  },
  {
    id: 'data-modeling',
    name: '数据建模',
    priority: 'P0',
    audience: 'team',
    goal: '让团队任务、站会、Review 都可追溯',
    sources: ['Designing Data-Intensive Applications'],
    outputs: ['team_training_card', 'practice_task'],
    mastery: { current: 0.25, target: 0.75 },
    practice: '为 TeamOps 任务卡补 schema 和验收。'
  },
  {
    id: 'api-adapter',
    name: 'API Adapter',
    priority: 'P1',
    audience: 'team',
    goal: '用 Adapter 边界接设备、飞书和外部系统',
    sources: ['REST API Design Rulebook', 'Health Connect docs'],
    outputs: ['team_training_card', 'practice_task'],
    mastery: { current: 0.2, target: 0.7 },
    practice: '把一个外部输入改成可撤销、可检查的 Adapter。'
  },
  {
    id: 'product-discovery',
    name: '产品发现',
    priority: 'P0',
    audience: 'team',
    goal: '把团队讨论落到用户问题和证据',
    sources: ['Continuous Discovery Habits', 'Inspired'],
    outputs: ['team_training_card'],
    mastery: { current: 0.25, target: 0.75 },
    practice: '为一个功能写出假设、证据、失败条件。'
  },
  {
    id: 'feishu-workflow',
    name: '飞书工作流',
    priority: 'P0',
    audience: 'team',
    goal: '用飞书卡片驱动站会、任务和 Review 闭环',
    sources: ['Feishu Open Platform docs'],
    outputs: ['team_training_card', 'practice_task'],
    mastery: { current: 0.2, target: 0.7 },
    practice: '把一条 /team 命令转成卡片和本地记录。'
  },
  {
    id: 'code-review',
    name: 'Code Review',
    priority: 'P0',
    audience: 'team',
    goal: '让 Review 输出有风险、证据和可执行修复',
    sources: ['Google Engineering Practices', 'Code Review Developer Guide'],
    outputs: ['team_training_card', 'practice_task'],
    mastery: { current: 0.3, target: 0.8 },
    practice: '把一次 Review 沉淀成技术分享候选。'
  },
  {
    id: 'privacy-basics',
    name: '隐私基础',
    priority: 'P0',
    audience: 'team',
    goal: '团队不输出人格评价、不公开敏感信息',
    sources: ['PRC PIPL overview', 'GDPR primer'],
    outputs: ['team_training_card'],
    mastery: { current: 0.2, target: 0.75 },
    practice: '把风险提示改写成事实信号和 leader 动作。'
  }
];

class LearningRoadmapEngine {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
    this.baseRoot = path.join(this.root, 'knowledge', 'learning-system');
    this.personalRoot = path.join(this.baseRoot, 'personal');
    this.teamRoot = path.join(this.baseRoot, 'team');
    this.capabilityRoot = path.join(this.baseRoot, 'capability-map');
    this.progressRoot = path.join(this.baseRoot, 'progress');
    this.skillRoot = path.join(this.baseRoot, 'skills');
    this.agentRoot = path.join(this.baseRoot, 'agents');
    this.runtimeDryRunRoot = path.join(this.root, 'runtime', 'feishu-dryrun');
    this.ensureLayout();
  }

  ensureLayout() {
    [
      this.baseRoot,
      this.personalRoot,
      this.teamRoot,
      this.capabilityRoot,
      this.progressRoot,
      this.skillRoot,
      this.agentRoot,
      this.runtimeDryRunRoot
    ].forEach(ensureDir);
    this.writeCapabilityMaps();
  }

  topicsForAudience(audience) {
    if (audience === 'personal') return TOPICS.filter((topic) => topic.audience === 'personal' || topic.audience === 'both');
    if (audience === 'team') return TOPICS.filter((topic) => topic.audience === 'team' || topic.audience === 'both');
    return TOPICS;
  }

  topic(topicId) {
    return TOPICS.find((item) => item.id === topicId) || TOPICS[0];
  }

  topicDir(topic, audience) {
    const root = audience === 'team' ? this.teamRoot : this.personalRoot;
    return path.join(root, topic.id);
  }

  writeCapabilityMaps() {
    const personal = this.topicsForAudience('personal');
    const team = this.topicsForAudience('team');
    const toYaml = (title, topics) => [
      `${title}:`,
      ...topics.flatMap((topic) => [
        `  - id: ${topic.id}`,
        `    name: "${topic.name}"`,
        `    priority: ${topic.priority}`,
        `    current: ${topic.mastery.current}`,
        `    target: ${topic.mastery.target}`
      ])
    ].join('\n') + '\n';
    writeText(path.join(this.capabilityRoot, 'personal-capability.yaml'), toYaml('personal_capability', personal));
    writeText(path.join(this.capabilityRoot, 'team-capability.yaml'), toYaml('team_capability', team));
    writeJson(path.join(this.progressRoot, 'mastery-state.json'), {
      generatedAt: nowIso(),
      topics: TOPICS.map((topic) => ({ id: topic.id, name: topic.name, audience: topic.audience, mastery: topic.mastery }))
    });
    writeText(path.join(this.progressRoot, 'mastery-state.yaml'), [
      'topics:',
      ...TOPICS.flatMap((topic) => [
        `  - id: ${topic.id}`,
        `    name: "${topic.name}"`,
        `    audience: ${topic.audience}`,
        `    current: ${topic.mastery.current}`,
        `    target: ${topic.mastery.target}`
      ]),
      ''
    ].join('\n'));
  }

  mermaidForTopics(topics, direction = 'TD') {
    const lines = [`flowchart ${direction}`];
    topics.forEach((topic, index) => {
      const node = `${topic.id.replace(/-/g, '_')}["${topic.name}<br/>${topic.priority} ${Math.round(topic.mastery.current * 100)}% -> ${Math.round(topic.mastery.target * 100)}%"]`;
      if (index === 0) {
        lines.push(`  ${node}`);
      } else {
        const prev = topics[index - 1].id.replace(/-/g, '_');
        lines.push(`  ${prev} --> ${node}`);
      }
    });
    return lines.join('\n');
  }

  generateRoadmap(input = {}) {
    const audience = input.audience === 'team' ? 'team' : 'personal';
    const topics = this.topicsForAudience(audience);
    const root = audience === 'team' ? this.teamRoot : this.personalRoot;
    const mermaid = this.mermaidForTopics(topics);
    const roadmap = {
      id: `${audience}_learning_roadmap`,
      audience,
      generatedAt: nowIso(),
      topics,
      mermaid,
      publish: false
    };
    const jsonPath = path.join(root, 'roadmap.json');
    const markdownPath = path.join(root, 'roadmap.md');
    writeJson(jsonPath, roadmap);
    writeText(markdownPath, [
      frontmatter({
        title: `${audience} Learning Roadmap`,
        page_type: 'learning_roadmap',
        status: 'draft',
        publish: false,
        source_refs: topics.flatMap((topic) => topic.sources)
      }),
      `# ${audience === 'team' ? 'Team Training' : 'Personal Learning'} Roadmap`,
      '',
      '```mermaid',
      mermaid,
      '```',
      '',
      ...topics.flatMap((topic) => [
        `## ${topic.name}`,
        '',
        `- Priority: ${topic.priority}`,
        `- Goal: ${topic.goal}`,
        `- Practice: ${topic.practice}`,
        `- Sources: ${topic.sources.join('; ')}`,
        `- Outputs: ${topic.outputs.join(', ')}`,
        ''
      ])
    ].join('\n'));
    this.writeProgress(audience, topics);
    for (const topic of topics) {
      const topicPath = path.join(this.topicDir(topic, audience), 'topic.json');
      writeJson(topicPath, topic);
    }
    return { ...roadmap, path: relative(this.root, jsonPath), markdownPath: relative(this.root, markdownPath) };
  }

  writeProgress(audience, topics) {
    const mermaid = this.mermaidForTopics(topics, 'LR');
    const progressPath = path.join(this.progressRoot, `${audience}-progress.md`);
    writeText(progressPath, [
      frontmatter({
        title: `${audience} Learning Progress`,
        page_type: 'learning_progress',
        status: 'draft',
        publish: false,
        source_refs: topics.map((topic) => topic.id)
      }),
      `# ${audience} Learning Progress`,
      '',
      '```mermaid',
      mermaid,
      '```',
      '',
      ...topics.map((topic) => `- ${topic.name}: ${Math.round(topic.mastery.current * 100)}% / ${Math.round(topic.mastery.target * 100)}%`),
      ''
    ].join('\n'));
    return relative(this.root, progressPath);
  }

  generateDailyLearning(input = {}) {
    const day = dateKey(input.date);
    const audience = input.audience === 'team' ? 'team' : 'personal';
    const topic = this.topic(input.topicId || input.topic || (audience === 'team' ? 'control-loop-basics' : 'control-loop-product'));
    const root = this.topicDir(topic, audience);
    const lesson = {
      id: `lesson_${day.replace(/-/g, '')}_${topic.id}`,
      date: day,
      audience,
      topicId: topic.id,
      title: `${topic.name} Daily Learning`,
      sourceRefs: topic.sources,
      objectives: [
        `Explain ${topic.name} in one concrete product sentence.`,
        'Produce one knowledge card or practice artifact.',
        'Attach evidence to the current Product Loop or TeamOps task.'
      ],
      practiceTask: topic.practice,
      outputs: topic.outputs,
      publish: false,
      createdAt: nowIso()
    };
    const jsonPath = path.join(root, `${lesson.id}.json`);
    const markdownPath = path.join(root, `${lesson.id}.md`);
    writeJson(jsonPath, lesson);
    writeText(markdownPath, [
      frontmatter({
        title: lesson.title,
        page_type: 'daily_lesson',
        status: 'draft',
        publish: false,
        source_refs: topic.sources
      }),
      `# ${lesson.title}`,
      '',
      '## Objectives',
      '',
      ...lesson.objectives.map((item) => `- ${item}`),
      '',
      '## Sources',
      '',
      ...topic.sources.map((item) => `- ${item}`),
      '',
      '## Practice Task',
      '',
      lesson.practiceTask,
      '',
      '## Knowledge Card Skeleton',
      '',
      '- 背景问题',
      '- 核心机制',
      '- 实践动作',
      '- Mermaid',
      ''
    ].join('\n'));
    return { ...lesson, path: relative(this.root, jsonPath), markdownPath: relative(this.root, markdownPath) };
  }

  generateTeamTrainingCard(input = {}) {
    const day = dateKey(input.date);
    const topic = this.topic(input.topicId || input.topic || 'control-loop-basics');
    const card = {
      msg_type: 'interactive',
      card: {
        config: { wide_screen_mode: true },
        header: {
          title: { tag: 'plain_text', content: `团队培训：${topic.name}` },
          template: 'green'
        },
        elements: [
          { tag: 'markdown', content: `**目标**\n${topic.goal}` },
          { tag: 'markdown', content: `**实践任务**\n${topic.practice}` },
          { tag: 'markdown', content: `**来源**\n${topic.sources.join('\n')}` }
        ]
      },
      meta: {
        kind: 'daily_learning_card',
        topicId: topic.id,
        dryRun: true,
        publish: false
      }
    };
    const cardPath = path.join(this.runtimeDryRunRoot, `${day}-learning-training-card.json`);
    writeJson(cardPath, card);
    return { ok: true, dryRun: true, topic, path: relative(this.root, cardPath), card };
  }

  extractSkill(input = {}) {
    const topic = this.topic(input.topicId || input.topic || 'control-loop-product');
    const skillDir = path.join(this.skillRoot, topic.id);
    const skillPath = path.join(skillDir, 'SKILL.md');
    writeText(skillPath, [
      `# ${topic.name} Skill`,
      '',
      `Use this skill when a user needs to learn or apply ${topic.name} inside AegisFlow Personal OS.`,
      '',
      '## Workflow',
      '',
      '1. Start from the current product or team problem.',
      '2. Identify the observable state, action, feedback, and update rule.',
      '3. Produce one small practice artifact with evidence.',
      '4. Write the result back as a private Markdown knowledge card with `publish: false`.',
      '',
      '## Sources',
      '',
      ...topic.sources.map((source) => `- ${source}`),
      ''
    ].join('\n'));
    return { topic, skillPath: relative(this.root, skillPath) };
  }

  buildTutorAgent(input = {}) {
    const topic = this.topic(input.topicId || input.topic || 'control-loop-product');
    const agentDir = path.join(this.agentRoot, topic.id);
    const agentPath = path.join(agentDir, 'AGENT.md');
    writeText(agentPath, [
      `# ${topic.name} Tutor Agent`,
      '',
      '## Mission',
      '',
      topic.goal,
      '',
      '## Behavior',
      '',
      '- Keep lessons tied to real Product Loop or TeamOps artifacts.',
      '- Ask for one concrete output instead of broad study notes.',
      '- Avoid medical diagnosis, treatment advice, and personality judgments.',
      '- Store durable outputs with `publish: false` by default.',
      '',
      '## Practice',
      '',
      topic.practice,
      ''
    ].join('\n'));
    return { topic, agentPath: relative(this.root, agentPath) };
  }

  dashboard() {
    const personalRoadmap = readJson(path.join(this.personalRoot, 'roadmap.json'), null);
    const teamRoadmap = readJson(path.join(this.teamRoot, 'roadmap.json'), null);
    const mastery = readJson(path.join(this.progressRoot, 'mastery-state.json'), { topics: [] });
    return {
      ok: true,
      personal: personalRoadmap || this.generateRoadmap({ audience: 'personal' }),
      team: teamRoadmap || this.generateRoadmap({ audience: 'team' }),
      mastery,
      progress: {
        personal: relative(this.root, path.join(this.progressRoot, 'personal-progress.md')),
        team: relative(this.root, path.join(this.progressRoot, 'team-progress.md'))
      },
      skills: fs.existsSync(this.skillRoot) ? fs.readdirSync(this.skillRoot).filter((name) => fs.existsSync(path.join(this.skillRoot, name, 'SKILL.md'))) : [],
      agents: fs.existsSync(this.agentRoot) ? fs.readdirSync(this.agentRoot).filter((name) => fs.existsSync(path.join(this.agentRoot, name, 'AGENT.md'))) : [],
      publish: false
    };
  }

  runAll(input = {}) {
    const personal = this.generateRoadmap({ audience: 'personal' });
    const team = this.generateRoadmap({ audience: 'team' });
    const daily = this.generateDailyLearning({ topicId: input.topicId || 'control-loop-product', audience: 'personal', date: input.date });
    const card = this.generateTeamTrainingCard({ topicId: input.teamTopicId || 'control-loop-basics', date: input.date });
    const skill = this.extractSkill({ topicId: input.topicId || 'control-loop-product' });
    const agent = this.buildTutorAgent({ topicId: input.topicId || 'control-loop-product' });
    return { ok: true, personal, team, daily, card, skill, agent };
  }
}

module.exports = {
  LearningRoadmapEngine,
  TOPICS
};
