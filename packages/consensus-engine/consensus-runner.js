const crypto = require('crypto');
const providerResolver = require('../model-router/provider-resolver');
const { resolveConsensusProfile } = require('./provider-registry');
const { runJudge } = require('./judge-runner');
const { writeConsensusReport, writeConsensusFailure } = require('./consensus-writer');

function nowIso() {
  return new Date().toISOString();
}

function mockReport(question, sourceEventId = '') {
  const id = `consensus_${crypto.randomUUID()}`;
  return {
    id,
    title: `共识方案：${question.slice(0, 40)}`,
    question,
    status: 'inbox',
    publish: false,
    createdAt: nowIso(),
    models: ['grok_product(mock)', 'deepseek_engineering(mock)', 'gpt_architect(mock)'],
    judge: 'gpt_architect(mock)',
    participantSummaries: [
      'grok_product：优先抓趋势入口和用户价值信号，先做低摩擦命令闭环。',
      'deepseek_engineering：先保证 inbox、队列、质量闸门、可追踪日志，再接平台适配器。',
      'gpt_architect：AstrBot 只做入口，AegisFlow 保持业务核心和长期记忆。'
    ],
    disagreements: [
      '趋势源是否 P0 阻塞：结论是不阻塞 Bot Inbox 主干。',
      '微信是否自动回复：结论是 P1 且默认只读 pending。'
    ],
    agreements: [
      '所有自动内容 publish:false。',
      '缺少任一必需模型或模型失败时直接报错。',
      'repo 拆解必须走 no-fallback 质量闸门。'
    ],
    objections: [
      '不要让 AstrBot 保存业务状态。',
      '不要把群聊内容直接写入公开发布链路。'
    ],
    finalJudgement: '先交付统一 Bot Inbox、命令队列、BotOps 看板和严格失败可见，再逐步接飞书、趋势源和微信 pending。',
    personalOsMigration: [
      '新增 /api/bot/inbox 作为所有外部消息入口。',
      '新增 BotOps 页面展示 inbox、commands、errors、consensus。',
      '将 /repo 命令入队到现有工程拆解链路，不生成 fallback 卡。'
    ],
    tasks: [
      '实现 Bot Inbox JSONL 入库。',
      '实现 /consensus mock 与 strict real-run。',
      '接入验收脚本和 acceptance matrix。'
    ],
    mermaid: 'flowchart TD\n  AstrBot[AstrBot Bridge] --> Inbox[/api/bot/inbox]\n  Inbox --> Queue[BotOps Queue]\n  Queue --> Gate[No-Fallback Quality Gate]\n  Gate --> KB[Markdown Knowledge Base]\n  KB --> Dashboard[BotOps Dashboard]',
    uncertainties: [
      '真实 Grok/GPT/DeepSeek profile 名称和 key 需要在本地配置补齐。',
      '微信接入依赖 AstrBot/Gewechat 实际运行环境。'
    ],
    sourceEventId
  };
}

function participantPrompt(participant, question) {
  return [
    `问题：${question}`,
    '',
    `你的角色：${participant.role || participant.id}`,
    '',
    '请给出：核心判断、分歧预判、可执行方案、风险和不确定点。',
    '不要输出占位，不要把证据不足伪装成成功。'
  ].join('\n');
}

async function runParticipant(participant, question, options = {}) {
  const provider = participant.provider;
  if (!provider?.hasKey) {
    const error = new Error(`participant profile not ready: ${participant.profile}`);
    error.code = 'CONSENSUS_PARTICIPANT_NOT_READY';
    throw error;
  }
  const systemPrompt = [
    '你是 AegisFlow 多模型共识参与者。',
    `当前角色：${participant.role || participant.id}`,
    '请提供可被裁判模型收敛的结构化观点。'
  ].join('\n');
  const result = await providerResolver.callLLM(provider, systemPrompt, participantPrompt(participant, question), {
    maxRetries: options.maxRetries ?? 0,
    requestTimeoutMs: options.requestTimeoutMs ?? 90000,
    temperature: 0.2,
    emit: options.emit
  });
  return {
    id: participant.id,
    role: participant.role || participant.id,
    model: provider.model,
    profile: provider.profileKey,
    summary: String(result.content || '').split(/\r?\n/).filter(Boolean).slice(0, 4).join(' ').slice(0, 700),
    content: result.content
  };
}

function normalizeJudgeOutput(question, profile, participantOutputs, judgeOutput, sourceEventId) {
  const id = `consensus_${crypto.randomUUID()}`;
  const list = (value) => Array.isArray(value) ? value.map(String).filter(Boolean) : String(value || '').split(/\r?\n/).map((line) => line.replace(/^[-*]\s*/, '').trim()).filter(Boolean);
  return {
    id,
    title: `共识方案：${question.slice(0, 40)}`,
    question,
    status: 'inbox',
    publish: false,
    createdAt: nowIso(),
    models: participantOutputs.map((item) => item.id),
    judge: profile.judge.id,
    participantSummaries: participantOutputs.map((item) => `${item.id}：${item.summary}`),
    disagreements: list(judgeOutput.disagreements),
    agreements: list(judgeOutput.agreements),
    objections: list(judgeOutput.objections),
    finalJudgement: String(judgeOutput.finalJudgement || judgeOutput.final_judgement || '').trim(),
    personalOsMigration: list(judgeOutput.personalOsMigration || judgeOutput.personal_os_migration),
    tasks: list(judgeOutput.tasks),
    mermaid: String(judgeOutput.mermaid || '').trim(),
    uncertainties: list(judgeOutput.uncertainties),
    sourceEventId
  };
}

async function runConsensus(root, options = {}) {
  const question = String(options.question || options.prompt || '').trim();
  if (!question) {
    const error = new Error('question is required');
    error.code = 'CONSENSUS_QUESTION_REQUIRED';
    throw error;
  }
  if (options.mock === true || options.dryRun === true) {
    return mockReport(question, options.sourceEventId || '');
  }

  const profile = resolveConsensusProfile(root, options.profile || 'default');
  if (!profile.ready) {
    const error = new Error(`consensus profile is not ready: ${profile.missing.map((item) => `${item.id}/${item.profile}/${item.reason}`).join(', ')}`);
    error.code = 'CONSENSUS_PROFILE_NOT_READY';
    error.details = profile.missing;
    throw error;
  }

  const participantOutputs = await Promise.all(profile.participants.map((participant) => runParticipant(participant, question, options)));
  const judgeOutput = await runJudge(profile.judge, question, participantOutputs, options);
  return normalizeJudgeOutput(question, profile, participantOutputs, judgeOutput, options.sourceEventId || '');
}

async function runAndWriteConsensus(root, options = {}) {
  const question = String(options.question || options.prompt || '').trim();
  try {
    const report = await runConsensus(root, options);
    return {
      ok: true,
      report,
      ...writeConsensusReport(root, report)
    };
  } catch (error) {
    const failure = writeConsensusFailure(root, {
      question,
      error: error.message || error,
      code: error.code || 'CONSENSUS_FAILED',
      details: error.details || error.qualityGate || null
    });
    throw Object.assign(error, { failure });
  }
}

module.exports = {
  runConsensus,
  runAndWriteConsensus,
  mockReport
};
