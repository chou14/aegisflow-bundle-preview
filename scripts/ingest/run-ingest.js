#!/usr/bin/env node

/**
 * AegisFlow 内容采集与工程拆解引擎。
 *
 * 支持两种模式：
 *   1. wiki (默认)  — 通用 URL 采集，生成知识卡片
 *   2. engineering-decomposition — GitHub URL 工程拆解，调用 LLM 做深度分析
 *   3. local-engineering-decomposition — 本地仓库路径深度证据采集与拆解
 *
 * 工程拆解模式：
 *   - 有可用 LLM → analysis_mode: llm → 调用 LLM 做真正的工程拆解
 *   - 无可用 LLM → 直接失败，不生成 fallback 卡片
 *   - dry-run     → analysis_mode: dry_run → 不调用任何外部 API
 *
 * 输出：
 *   - knowledge/daily-reading/repo-cards/YYYY-MM-DD-owner-repo.md（仅 LLM + 质量门禁通过时写入）
 *   - knowledge/daily-reading/ingested/YYYY-MM-DD-slug.md (通用 URL)
 *
 * 使用方式：
 *   node scripts/ingest/run-ingest.js --url https://github.com/volcengine/OpenViking --mode engineering-decomposition
 *   node scripts/ingest/run-ingest.js --url https://github.com/volcengine/OpenViking --mode engineering-decomposition --dry-run
 *   node scripts/ingest/run-ingest.js --url https://example.com/article --mode wiki
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '../..');
const OUTPUT_DIR = path.join(ROOT, 'knowledge', 'daily-reading');
const REPO_CARDS_DIR = path.join(OUTPUT_DIR, 'repo-cards');
const INGESTED_DIR = path.join(OUTPUT_DIR, 'ingested');
const DIAGNOSTIC_LOG_DIR = path.join(ROOT, 'runtime', 'logs', 'personal-os');
const OUTBOX_DIR = path.join(ROOT, 'runtime', 'botops', 'outbox');
const LLM_REQUEST_TIMEOUT_MS = (process.env.AEGISFLOW_INGEST_LLM_TIMEOUT_MS !== undefined && process.env.AEGISFLOW_INGEST_LLM_TIMEOUT_MS !== '')
  ? Number(process.env.AEGISFLOW_INGEST_LLM_TIMEOUT_MS)
  : 300000;
const LLM_MAX_RETRIES = Number(process.env.AEGISFLOW_INGEST_LLM_MAX_RETRIES || 1);
const LLM_MAX_TOKENS = (() => {
  const env = process.env.AEGISFLOW_INGEST_LLM_MAX_TOKENS;
  if (env !== undefined && env !== '') {
    const v = Number(env);
    if (Number.isFinite(v) && v > 0) return v;
  }
  return 16384;
})();
const INGEST_TRACE_ID = String(process.env.AEGISFLOW_INGEST_TRACE_ID || '').trim();
const ALLOW_DEV_FALLBACK = String(process.env.AEGISFLOW_ALLOW_DEV_FALLBACK || '0') === '1';
const STRICT_NO_FALLBACK = String(process.env.AEGISFLOW_STRICT_NO_FALLBACK || '1') !== '0';

// 动态加载，避免循环依赖
let providerResolver = null;
let fetchRepoEvidence = null;
let buildRepoMap = null;
let qualityGate = null;
let fetchLocalRepoEvidence = null;

function loadModules() {
  try {
    providerResolver = require('../../packages/model-router/provider-resolver');
  } catch (_) {
    providerResolver = {
      resolveForDecomposition: () => ({ canCallLLM: false, mode: 'no_module', reason: 'model-router not found' })
    };
  }
  try {
    fetchRepoEvidence = require('./github/fetch-repo-evidence');
  } catch (_) {
    fetchRepoEvidence = {
      fetchRepoEvidence: async () => {
        throw new Error('fetch-repo-evidence module not found');
      },
      parseRepoUrl: (url) => {
        const parts = String(url || '').replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '').split('/');
        return parts.length >= 2 ? { owner: parts[0], repo: parts[1], fullName: `${parts[0]}/${parts[1]}` } : null;
      }
    };
  }
  try {
    buildRepoMap = require('./github/build-repo-map');
  } catch (_) {
    buildRepoMap = {
      buildPromptContext: (e) => JSON.stringify(e).slice(0, 3000),
      generateFallbackDag: () => 'flowchart TD\n  Repo --> Readme\n  Readme --> Analysis'
    };
  }
  try {
    qualityGate = require('../../packages/ingest/quality-gate');
  } catch (_) {
    qualityGate = {
      assertQuality: () => ({ ok: true, warnings: ['quality-gate module not found'] })
    };
  }
  try {
    fetchLocalRepoEvidence = require('./local/fetch-local-repo-evidence').fetchLocalRepoEvidence;
  } catch (_) {
    fetchLocalRepoEvidence = null;
  }
}

// --- 工具函数 ---

function nowIso() {
  return new Date().toISOString();
}

function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function ingestLog(event, details = {}, error = null) {
  const tracedDetails = INGEST_TRACE_ID ? { traceId: INGEST_TRACE_ID, ...details } : details;
  const entry = {
    id: crypto.randomUUID(),
    at: nowIso(),
    scope: 'run-ingest',
    ...(INGEST_TRACE_ID ? { traceId: INGEST_TRACE_ID } : {}),
    event,
    details: tracedDetails,
    ...(error ? { error: { message: String(error.message || error).slice(0, 1000), stack: String(error.stack || '').split('\n').slice(0, 6).join('\n') } } : {})
  };
  try {
    ensureDir(DIAGNOSTIC_LOG_DIR);
    const logPath = path.join(DIAGNOSTIC_LOG_DIR, `ingest-${todayKey()}.jsonl`);
    fs.appendFileSync(logPath, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch (_) {
    // Logging must never block ingest.
  }
  const line = `[ingest] ${event}: ${JSON.stringify(tracedDetails).slice(0, 1200)}`;
  if (error || /fail|error|timeout/i.test(event)) console.error(line);
  else console.error(line);
  return entry.id;
}

/**
 * 将进度通知写入 outbox，供 AstrBot 轮询推送到微信。
 *
 * 仅在 channelId 存在时触发，避免独立 CLI 调用时产生脏数据。
 * 写入失败不阻塞主流程。
 *
 * @param {string} channelId - 目标会话 ID（来自 queue 项的 channelId）
 * @param {string} text - 消息文本（限 2000 字符）
 */
function notifyProgress(channelId, text, platform = 'wechat') {
  if (!channelId || !text) return;
  try {
    const entry = {
      id: crypto.randomUUID(),
      platform: String(platform || 'wechat'),
      channelId: String(channelId),
      text: String(text).slice(0, 2000),
      createdAt: nowIso(),
      delivered: false
    };
    ensureDir(OUTBOX_DIR);
    const outboxPath = path.join(OUTBOX_DIR, `${todayKey()}.jsonl`);
    fs.appendFileSync(outboxPath, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch (_) {
    // outbox 写入失败不阻塞拆解
  }
}

function sha(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 12);
}

function slugify(value, fallback = 'item') {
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

function compact(value, limit = 800) {
  const normalized = String(value || '').replace(/\s+/g, ' ').trim();
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, limit - 1).trim()}...`;
}

function safeMermaidLabel(value) {
  return String(value || '').replace(/["<>]/g, '').slice(0, 72);
}

function safeJson(value, fallback = '') {
  return String(value || fallback).replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

/**
 * 清洗 LLM 返回的原始文本，提取 JSON 并修复常见格式问题。
 *
 * 主要处理：
 *   1. 从 markdown 代码块或 thinking 块中提取 JSON
 *   2. 转义字符串值中的非法控制字符（DeepSeek thinking 模式常见问题）
 *   3. 移除 JSON 中的 trailing commas
 *
 * @param {string} rawOutput - LLM 原始输出文本
 * @returns {object} 解析后的 JSON 对象
 */
function cleanAndParseJson(rawOutput) {
  let text = String(rawOutput || '').trim();

  // 步骤 1: 提取 JSON 块
  // 优先从 markdown ```json ... ``` 中提取
  const mdJsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (mdJsonMatch) {
    text = mdJsonMatch[1].trim();
  } else {
    // 从第一个 { 到最后一个 }
    const braceMatch = text.match(/(\{[\s\S]*\})/);
    if (braceMatch) {
      text = braceMatch[1].trim();
    }
  }

  // 步骤 2: 移除 trailing commas（LLM 常见毛病）
  text = text.replace(/,(\s*[}\]])/g, '$1');

  // 步骤 3: 先尝试直接解析（大多数情况这里就成功了）
  try {
    return JSON.parse(text);
  } catch (firstError) {
    // 不再区分错误类型，统一进入清洗流程
    // LLM 输出的 JSON 畸形原因多样（控制字符、截断、多余逗号等），
    // 逐步清洗比直接抛出更实用
  }

  // 步骤 4: 仅在 JSON 字符串值内部替换/转义非法控制字符
  // 匹配 JSON 字符串值："..."，正确处理转义引号
  text = text.replace(/"((?:[^"\\]|\\.)*)"/g, (fullMatch) => {
    return fullMatch.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, (char) => {
      if (char === '\n') return '\\n';
      if (char === '\r') return '\\r';
      if (char === '\t') return '\\t';
      return ''; // 移除其余控制字符
    });
  });

  // 步骤 4.5: 全局清除残留控制字符
  // 步骤 4 的正则无法匹配包含原始换行符的字符串值，导致控制字符残留。
  // 此步骤对整个文本做一次全局清扫：保留 \n \r \t，将其余控制字符移除。
  text = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  // 步骤 5: 再次解析
  try {
    return JSON.parse(text);
  } catch (secondError) {
    // 兜底：尝试用宽松方式（替换所有控制字符后解析）
    const aggressiveClean = text.replace(/[\x00-\x1F\x7F]/g, (char) => {
      if (char === '\n' || char === '\r' || char === '\t') return ' ';
      return '';
    });
    try {
      return JSON.parse(aggressiveClean);
    } catch (thirdError) {
      // 全部清洗失败 -> 返回带原始文本的兜底对象，不抛异常
      const parseError = `JSON parse failed after 3-level cleaning: ${secondError.message}`;
      ingestLog('json-parse-fallback-raw', { error: parseError.slice(0, 500), textLength: text.length });
      return {
        _raw_text: text,
        _parse_error: parseError,
        problem: { surface_problem: 'LLM 输出解析失败，原始文本见下方', real_problem: '', target_users: [], success_metrics: [], competing_solutions: [] },
        constraints: { runtime: '未知', deployment: '未分析', latency: '未分析', reliability: '未分析', cost: '未分析', privacy: '未分析', extensibility: '未分析', developer_experience: '未分析', license: '未检测' },
        engineering_components: [],
        engineering_thoughts: [],
        architecture_flow: { inputs: [], core_modules: [], outputs: [], failure_modes: ['LLM 输出解析失败'] },
        personal_os_mapping: { can_reuse: [], should_not_reuse: [], integration_mode: '解析失败，无法判断', risk: ['LLM 输出解析失败，结果不可信'] },
        mermaid: { component_dag: '', runtime_sequence: '', data_flow: '' },
        codex_deep_read: { worth: false, questions: [], files_to_read: [] },
        uncertainty: [{ topic: '全局', why: 'LLM 输出 JSON 解析失败', what_needed: '检查 LLM 输出格式或增加清洗规则' }]
      };
    }
  }
}

// --- 通用 URL 采集（wiki 模式）---

async function fetchUrl(url) {
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'AegisFlow-Ingest/0.2',
      Accept: 'text/html,application/json,text/plain;q=0.9,*/*;q=0.8'
    }
  });
  if (!response.ok) throw new Error(`fetch failed ${response.status}`);
  return response.text();
}

function stripHtml(value) {
  return String(value || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

async function ingestUrl(url) {
  const raw = await fetchUrl(url);
  const isHtml = /<html|<head|<body|<title/i.test(raw.slice(0, 500));
  const text = isHtml ? stripHtml(raw) : raw;

  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripHtml(titleMatch[1]) : (text.match(/^#\s+(.+)$/m)?.[1] || url);

  const mermaid = [
    'flowchart TD',
    '  Source["Source"] --> Extract["Extract"]',
    '  Extract --> KeyPoint["Key Point"]',
    '  KeyPoint --> Component["Component"]',
    '  Component --> Action["Action"]',
    '  Action --> Review["Review"]'
  ].join('\n');

  return {
    title,
    sourceType: 'url',
    sourceUrl: url,
    summary: compact(text, 900),
    mermaid,
    contentType: isHtml ? 'text/html' : 'text/plain'
  };
}

// --- GitHub 工程拆解模式 ---

/**
 * 生成高质量的工程拆解 Mermaid DAG（LLM 模式下由 LLM 输出，这里仅作 fallback）。
 */
function generateGithubDag(evidence) {
  if (buildRepoMap && typeof buildRepoMap.generateFallbackDag === 'function') {
    return buildRepoMap.generateFallbackDag(evidence);
  }
  // 最简 fallback
  return [
    'flowchart TD',
    `  Repo["${safeMermaidLabel(evidence.meta?.full_name || evidence.target?.repo || 'Repo')}"] --> Readme["README"]`,
    '  Readme --> Analysis["分析"]',
    '  Analysis --> Components["工程组件"]',
    '  Analysis --> Thoughts["工程思想"]',
    '  Analysis --> Uncertainty["不确定点"]',
    '  Components --> Transfer["可迁移"]',
    '  Transfer --> PersonalOS["Personal OS 映射"]'
  ].join('\n');
}

/**
 * 调用 LLM 进行工程拆解，支持多模型降级链。
 *
 * providerChain 可以是：
 *   1. 单配置对象 { provider, profileUsed, ... } — 向后兼容本地拆解
 *   2. 数组 [{ provider, profileUsed, timeoutMs }] — 多模型降级链
 *
 * 遍历链中每个模型，任一成功即停止。全部失败才抛异常。
 * 返回结果中含 completedByModel，告知用户是哪个模型完成的。
 *
 * @returns {{ decomposition: object, rawResponse: string, mode: string, completedByModel: string }}
 */
async function callLLMDecomposition(evidence, providerChain, decompositionPrompt, channelId = '', platform = 'wechat') {
  const promptContext = buildRepoMap
    ? buildRepoMap.buildPromptContext(evidence)
    : JSON.stringify(evidence, null, 2).slice(0, 8000);

  const systemPrompt = decompositionPrompt;
  const userPrompt = promptContext;

  // 归一化为数组
  const chain = Array.isArray(providerChain) ? providerChain : [providerChain];
  if (chain.length === 0) {
    throw new Error('No provider configured for LLM decomposition');
  }

  const repoName = evidence.meta?.full_name || evidence.target?.repo || 'unknown';
  const errors = [];

  for (let i = 0; i < chain.length; i += 1) {
    const entry = chain[i];
    const provider = entry.provider;
    const profileUsed = entry.profileUsed || provider?.profileKey || 'unknown';
    const modelName = provider?.model || 'unknown';
    const timeoutMs = Number.isFinite(entry.timeoutMs) && entry.timeoutMs > 0
      ? entry.timeoutMs
      : 180000;

    const attemptLabel = chain.length > 1 ? ` (${i + 1}/${chain.length})` : '';
    ingestLog('llm.model-attempt', {
      profile: profileUsed,
      model: modelName,
      baseUrl: provider?.baseUrl || '',
      attempt: i + 1,
      totalChain: chain.length,
      timeoutMs
    });
    notifyProgress(channelId, `🤖 调用 ${modelName}${attemptLabel} 拆解 ${repoName}…`, platform);

    try {
      const { content: rawResponse, reasoningContent } = await providerResolver.callLLM(
        provider,
        systemPrompt,
        userPrompt,
        {
          maxRetries: 0, // 降级链自身处理重试，不交给 callLLM
          requestTimeoutMs: timeoutMs,
          temperature: 0.2,
          responseFormat: 'json_object',
          maxTokens: LLM_MAX_TOKENS,
          emit: (event, data) => {
            ingestLog(`llm.${event}`, {
              profile: profileUsed,
              baseUrl: provider?.baseUrl || '',
              model: modelName,
              ...data
            });
          }
        }
      );

      if (reasoningContent) {
        ingestLog('llm.reasoning-content-received', {
          profile: profileUsed,
          chars: reasoningContent.length
        });
      }

      // JSON 解析（经过控制字符清洗）
      const parsed = cleanAndParseJson(rawResponse);
      ingestLog('llm.model-succeeded', {
        profile: profileUsed,
        model: modelName,
        attempt: i + 1
      });
      notifyProgress(channelId, `✅ ${modelName} 拆解 ${repoName} 成功`, platform);

      return {
        decomposition: parsed,
        rawResponse: rawResponse.slice(0, 500),
        mode: 'llm',
        completedByModel: modelName,
        completedByProfile: profileUsed
      };
    } catch (error) {
      const errMsg = String(error.message || error).slice(0, 300);
      ingestLog('llm.model-failed', {
        profile: profileUsed,
        model: modelName,
        attempt: i + 1,
        error: errMsg
      });
      errors.push({ model: modelName, profile: profileUsed, error: errMsg });

      // 还有下一个模型 → 通知切换
      if (i + 1 < chain.length) {
        const nextModel = chain[i + 1].provider?.model || 'next';
        notifyProgress(channelId, `⚠️ ${modelName} 失败（${errMsg.slice(0, 80)}），切换 ${nextModel}…`, platform);
        // 短暂间隔避免触发 rate limit
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  }

  // 全部模型失败
  const summary = errors.map((e) => `${e.model}: ${e.error}`).join(' | ');
  throw new Error(`All ${chain.length} model(s) failed: ${summary}`);
}

/**
 * 构建 fallback decomposition（无 LLM 时使用）。
 * 这不是硬编码 DAG——它基于实际采集到的证据动态生成。
 */
function buildFallbackDecomposition(evidence) {
  const meta = evidence.meta || {};
  const rootDirNames = (evidence.root_tree || [])
    .filter((f) => f.type === 'dir')
    .map((f) => f.name);

  const manifestKeys = Object.keys(evidence.package_manifests || {});

  return {
    problem: {
      surface_problem: meta.description || '（从 README 和 repo 描述中提取）',
      real_problem: '（需要 LLM 分析。当前为 fallback 模式，无法推断真实工程问题。）',
      target_users: [],
      success_metrics: [],
      competing_solutions: []
    },
    constraints: {
      runtime: meta.language || '未知',
      deployment: '（未分析）',
      latency: '（未分析）',
      reliability: '（未分析）',
      cost: '（未分析）',
      privacy: '（未分析）',
      extensibility: '（未分析）',
      developer_experience: '（未分析）',
      license: evidence.license || '未检测'
    },
    engineering_components: rootDirNames.slice(0, 6).map((name) => ({
      name: name,
      category: 'unknown',
      evidence: `根目录存在 ${name}/ 目录`,
      role: '（需要 LLM 分析）',
      why_needed: '（需要 LLM 分析）',
      alternatives: [],
      transferable_to_personal_os: false
    })),
    architecture_flow: {
      inputs: [],
      core_modules: rootDirNames.slice(0, 5),
      state: [],
      storage: manifestKeys.length > 0 ? manifestKeys : [],
      adapters: [],
      outputs: [],
      observability: (evidence.workflows || []).length > 0 ? ['GitHub Actions'] : [],
      failure_modes: ['（未分析）']
    },
    engineering_thoughts: [],
    personal_os_mapping: {
      can_reuse: [],
      should_not_reuse: [],
      integration_mode: '（需要 LLM 分析）',
      risk: ['分析质量 low（fallback 模式），不建议直接复用']
    },
    mermaid: {
      component_dag: 'flowchart TD\n  Repo --> Readme\n  Readme --> Unknown["需要 LLM 分析"]',
      runtime_sequence: 'sequenceDiagram\n  participant R as Repo\n  R->>R: （fallback 模式，无法生成运行时序列）',
      data_flow: 'flowchart LR\n  Input --> Unknown["需要 LLM 分析"]',
      problem_to_components_dag: 'flowchart TD\n  P[真实问题] --> C1[工程组件1]\n  P --> C2[工程组件2]\n  C1 --> F[核心流程]\n  C2 --> F\n  F --> V[可验证结果]',
      verification_dag: 'flowchart TD\n  S1[编译通过] --> S2[单元测试]\n  S2 --> S3[集成测试]\n  S2 --> S4[静态分析]\n  S3 --> S5[验收测试]\n  S4 --> S5\n  S5 --> S6[部署检查]',
      integration_mapping_dag: 'flowchart TD\n  Core[核心系统] --> Ext1[外部依赖1]\n  Core --> Ext2[外部依赖2]\n  Ext1 -.-> Alt1[替代方案1]\n  Ext2 -.-> Alt2[替代方案2]',
      mindmap: `mindmap\n  root((Fallback))\n    需要LLM分析\n      配置API Key\n      重新运行`
    },
    mermaid_descriptions: {
      component_dag: 'fallback 模式，需要 LLM 分析',
      runtime_sequence: 'fallback 模式，无法生成运行时序列',
      data_flow: 'fallback 模式，需要 LLM 分析',
      problem_to_components_dag: 'fallback 模式，展示问题到组件的通用映射模板',
      verification_dag: '通用验证步骤依赖模板，需要 LLM 根据项目实际情况调整',
      integration_mapping_dag: '通用集成关系模板，需要 LLM 分析实际外部依赖',
      mindmap: 'fallback 模式思维导图'
    },
    thought_chain_analysis: {
      problem_why_exists: '（需要 LLM 分析。当前为 fallback 模式。）',
      how_it_solves: '（需要 LLM 分析。）',
      biggest_pain_point: '（需要 LLM 分析。）',
      engineering_principle: '（需要 LLM 分析。）',
      underlying_principle: '（需要 LLM 分析。）',
      business_chain: '（需要 LLM 分析。）',
      thought_chain: '（需要 LLM 分析。）'
    },
    codex_deep_read: {
      worth: false,
      questions: ['（fallback 模式，无法生成深读问题。请配置 API key 后重试。）'],
      files_to_read: (evidence.root_tree || []).filter((f) => f.type === 'file').slice(0, 5).map((f) => f.name)
    },
    uncertainty: [
      {
        topic: '全局',
        why: 'analysis_mode=fallback_template，未调用 LLM 进行实际分析',
        what_needed: '配置 config/providers.local.json 中的 API key'
      }
    ]
  };
}

/**
 * 渲染工程拆解 Markdown 卡片。
 */
function renderEngineeringDecompositionCard(decomposition, evidence, resultMeta) {
  const d = decomposition;
  const p = d.problem || {};
  const c = d.constraints || {};
  const components = d.engineering_components || [];
  const thoughts = d.engineering_thoughts || [];
  const flow = d.architecture_flow || {};
  const pm = d.personal_os_mapping || {};
  const mermaid = d.mermaid || {};
  const codex = d.codex_deep_read || {};
  const uncertainty = d.uncertainty || [];
  const tc = d.thought_chain_analysis || {};
  const md = d.mermaid_descriptions || {};
  const feynman = d.feynman_explanation || {};

  const repoName = evidence.meta?.full_name || evidence.target?.repo || 'unknown';

  /**
   * 安全地将值转为可读文本，避免 raw JSON 泄漏到用户卡片。
   * - 对象/数组 → 递归格式化为可读 Markdown
   * - 字符串 → 直接返回
   * - 其他 → String()
   */
  function toReadableText(val, indent = '') {
    if (val == null || val === '') return '（未分析）';
    if (typeof val === 'string') return val;
    if (typeof val === 'number' || typeof val === 'boolean') return String(val);
    if (Array.isArray(val)) {
      if (val.length === 0) return '（无）';
      return val.map((item) => {
        if (typeof item === 'string') return `${indent}- ${item}`;
        if (typeof item === 'object' && item !== null) {
          // 对象数组：取 name + explanation 等字段组合
          const name = item.name || item.title || item.topic || '';
          const desc = item.explanation || item.meaning || item.description || item.why || item.value || '';
          if (name && desc) return `${indent}- **${name}**：${desc}`;
          if (name) return `${indent}- **${name}**`;
          return `${indent}- ${toReadableText(item, indent + '  ')}`;
        }
        return `${indent}- ${String(item)}`;
      }).join('\n');
    }
    if (typeof val === 'object') {
      return Object.entries(val)
        .map(([k, v]) => `${indent}- **${k}**：${typeof v === 'string' ? v : toReadableText(v, indent + '  ')}`)
        .join('\n');
    }
    return String(val);
  }

  const lines = [
    '---',
    `title: "GitHub 工程拆解：${safeJson(repoName)}"`,
    'page_type: "github_engineering_decomposition"',
    `source_type: "github"`,
    `source_url: "${safeJson(evidence.target?.url || '')}"`,
    `date: "${resultMeta.date}"`,
    'status: "inbox"',
    'publish: false',
    `analysis_mode: "${resultMeta.analysisMode}"`,
    `analysis_quality: "${resultMeta.analysisMode === 'llm' ? 'normal' : 'low'}"`,
    `model_profile: "${safeJson(resultMeta.modelProfile || 'none')}"`,
    `created: "${nowIso()}"`,
    `tags: ["github", "engineering-decomposition", "${safeJson(repoName.split('/')[0] || '')}"]`,
    '---',
    '',
    `# 工程拆解：${repoName}`,
    '',
    '## 一句话判断',
    '',
    p.surface_problem || '（未分析）',
    '',
    '## 解决的问题',
    '',
    '### 表面问题',
    '',
    p.surface_problem || '（未分析）',
    '',
    '### 真实工程问题',
    '',
    p.real_problem || '（未分析）',
    '',
    '### 目标用户',
    '',
    (p.target_users || []).length > 0
      ? p.target_users.map((u) => `- ${u}`).join('\n')
      : '- （未分析）',
    '',
    '### 竞品/替代方案',
    '',
    (p.competing_solutions || []).length > 0
      ? p.competing_solutions.map((s) => `- ${s}`).join('\n')
      : '- （未分析）',
    '',
    '## 思维链路深度分析',
    '',
    '### 项目为什么存在',
    '',
    tc.problem_why_exists || '（未分析）',
    '',
    '### 它如何解决问题',
    '',
    tc.how_it_solves || '（未分析）',
    '',
    '### 最大痛点',
    '',
    tc.biggest_pain_point || '（未分析）',
    '',
    '### 工程思想',
    '',
    tc.engineering_principle || '（未分析）',
    '',
    '### 底层原理',
    '',
    tc.underlying_principle || '（未分析）',
    '',
    '### 业务链路',
    '',
    tc.business_chain || '（未分析）',
    '',
    '### 推理链路',
    '',
    tc.thought_chain || '（未分析）',
    '',
    '## 工程约束',
    '',
    `| 约束维度 | 描述 |`,
    `|---|---|`,
    `| 运行时 | ${c.runtime || '（未分析）'} |`,
    `| 部署 | ${c.deployment || '（未分析）'} |`,
    `| 延迟 | ${c.latency || '（未分析）'} |`,
    `| 可靠性 | ${c.reliability || '（未分析）'} |`,
    `| 成本 | ${c.cost || '（未分析）'} |`,
    `| 隐私 | ${c.privacy || '（未分析）'} |`,
    `| 扩展性 | ${c.extensibility || '（未分析）'} |`,
    `| 开发体验 | ${c.developer_experience || '（未分析）'} |`,
    `| 许可证 | ${c.license || '（未分析）'} |`,
    '',
    '## 使用的工程组件',
    '',
    '| 组件 | 类别 | 角色 | 为什么需要 | 证据 | 可迁移 |',
    '|---|---|---|---|---|---|',
    ...components.map((comp) =>
      `| ${comp.name} | ${comp.category || 'unknown'} | ${comp.role || '（未分析）'} | ${comp.why_needed || '（未分析）'} | ${comp.evidence || '（无）'} | ${comp.transferable_to_personal_os ? '✓' : '✗'} |`
    ),
    components.length === 0 ? '| （未检测到） | - | - | - | - | - |' : '',
    '',
    '### 组件详情',
    '',
    ...components.map((comp) => [
      `#### ${comp.name}`,
      '',
      `- **类别**：${comp.category || 'unknown'}`,
      `- **角色**：${comp.role || '（未分析）'}`,
      `- **为什么需要**：${comp.why_needed || '（未分析）'}`,
      `- **证据**：${comp.evidence || '（无）'}`,
      `- **替代方案**：${(comp.alternatives || []).length > 0 ? comp.alternatives.join('、') : '（无）'}`,
      `- **可迁移到 Personal OS**：${comp.transferable_to_personal_os ? '是' : '否'}`,
      ''
    ].join('\n')),
    '',
    '## 架构流程',
    '',
    '### 输入',
    (flow.inputs || []).length > 0 ? flow.inputs.map((i) => `- ${i}`).join('\n') : '- （未分析）',
    '',
    '### 核心模块',
    (flow.core_modules || []).length > 0 ? flow.core_modules.map((m) => `- ${m}`).join('\n') : '- （未分析）',
    '',
    '### 状态管理',
    (flow.state || []).length > 0 ? flow.state.map((s) => `- ${s}`).join('\n') : '- （未分析）',
    '',
    '### 存储方案',
    (flow.storage || []).length > 0 ? flow.storage.map((s) => `- ${s}`).join('\n') : '- （未分析）',
    '',
    '### 适配器/胶水层',
    (flow.adapters || []).length > 0 ? flow.adapters.map((a) => `- ${a}`).join('\n') : '- （未分析）',
    '',
    '### 输出',
    (flow.outputs || []).length > 0 ? flow.outputs.map((o) => `- ${o}`).join('\n') : '- （未分析）',
    '',
    '### 可观测性',
    (flow.observability || []).length > 0 ? flow.observability.map((o) => `- ${o}`).join('\n') : '- （未分析）',
    '',
    '### 失败模式',
    (flow.failure_modes || []).length > 0 ? flow.failure_modes.map((f) => `- ${f}`).join('\n') : '- （未分析）',
    '',
    '## 核心执行链路（可视化）',
    '',
    '### 问题 → 组件 DAG',
    '',
    '```mermaid',
    mermaid.problem_to_components_dag || 'flowchart TD\n  P[真实问题] --> C1[工程组件1]\n  P --> C2[工程组件2]\n  C1 --> F[核心流程]\n  C2 --> F\n  F --> V[可验证结果]\n  V --> K[知识库沉淀]',
    '```',
    '',
    md.problem_to_components_dag ? `> **图说明**：${md.problem_to_components_dag}` : '> **图说明**：展示从真实工程问题到具体组件的映射关系，帮助理解问题如何被分解。',
    '',
    '### 组件 DAG',
    '',
    '```mermaid',
    mermaid.component_dag || 'flowchart TD\n  Repo --> Analysis["需要 LLM 分析"]',
    '```',
    '',
    md.component_dag ? `> **图说明**：${md.component_dag}` : '> **图说明**：展示组件之间的依赖和调用关系。',
    '',
    '### 运行时序列',
    '',
    '```mermaid',
    mermaid.runtime_sequence || 'sequenceDiagram\n  participant R as Repo\n  R->>R: （未生成）',
    '```',
    '',
    md.runtime_sequence ? `> **图说明**：${md.runtime_sequence}` : '> **图说明**：展示核心运行时的调用时序。',
    '',
    '### 数据流',
    '',
    '```mermaid',
    mermaid.data_flow || 'flowchart LR\n  Input --> Unknown["需要 LLM 分析"]',
    '```',
    '',
    md.data_flow ? `> **图说明**：${md.data_flow}` : '> **图说明**：展示数据在系统中的流转路径和依赖关系。',
    '',
    '### 验证步骤 DAG（执行顺序依赖）',
    '',
    '```mermaid',
    mermaid.verification_dag || 'flowchart TD\n  S1[编译通过] --> S2[单元测试]\n  S2 --> S3[集成测试]\n  S2 --> S4[静态分析]\n  S3 --> S5[验收测试]\n  S4 --> S5\n  S5 --> S6[部署检查]',
    '```',
    '',
    md.verification_dag ? `> **图说明**：${md.verification_dag}` : '> **图说明**：展示验证步骤的执行顺序依赖，标注哪些步骤可并行、哪些是关键路径。这是工程验收的核心依据。',
    '',
    '### 集成关系图（外部组件旁路）',
    '',
    '```mermaid',
    mermaid.integration_mapping_dag || 'flowchart TD\n  Core[核心系统] --> Ext1[外部依赖1]\n  Core --> Ext2[外部依赖2]\n  Ext1 -.-> Alt1[替代方案1]\n  Ext2 -.-> Alt2[替代方案2]',
    '```',
    '',
    md.integration_mapping_dag ? `> **图说明**：${md.integration_mapping_dag}` : '> **图说明**：展示外部组件/依赖的集成关系，虚线标注旁路和替代路径。',
    '',
    '### 思维导图',
    '',
    '```mermaid',
    mermaid.mindmap || `mindmap\n  root((${safeMermaidLabel(repoName)}))\n    核心问题\n      为什么存在\n      解决什么\n    工程思想\n      设计原则\n      架构模式\n    关键决策\n      技术选型\n      权衡取舍\n    底层原理\n      理论基础\n      核心机制`,
    '```',
    '',
    md.mindmap ? `> **图说明**：${md.mindmap}` : '> **图说明**：以项目为中心的思维导图，覆盖核心问题、工程思想、关键决策和底层原理。',
    '',
    '## 工程思想',
    '',
    ...(thoughts.length > 0
      ? thoughts.map((t) => [
        `### ${t.name}`,
        '',
        `- **含义**：${t.meaning || ''}`,
        `- **解决的问题**：${t.problem_solved || ''}`,
        `- **代价**：${t.tradeoff || ''}`,
        `- **可迁移**：${t.transferable ? '是' : '否'}`,
        ''
      ].join('\n'))
      : ['（未分析）', '']),
    '',
    '## 费曼解释',
    '',
    '### 简短版',
    '',
    feynman.short_version || '（未分析）',
    '',
    '### Java 后端类比',
    '',
    feynman.java_backend_analogy || '（未分析）',
    '',
    '### 可执行练习',
    '',
    feynman.practice_action || '（未分析）',
    '',
    '## 对 AegisFlow Personal OS 的可迁移价值',
    '',
    '### 可直接复用',
    (pm.can_reuse || []).length > 0 ? pm.can_reuse.map((r) => `- ${r}`).join('\n') : '- （未分析）',
    '',
    '### 不适合迁移',
    (pm.should_not_reuse || []).length > 0 ? pm.should_not_reuse.map((r) => `- ${r}`).join('\n') : '- （未分析）',
    '',
    '### 集成方式',
    pm.integration_mode || '（未分析）',
    '',
    '### 风险',
    (pm.risk || []).length > 0 ? pm.risk.map((r) => `- ${r}`).join('\n') : '- （未分析）',
    '',
    '## 不确定点',
    '',
    ...(uncertainty.length > 0
      ? uncertainty.map((u) => [
        `### ${u.topic}`,
        '',
        `- **原因**：${u.why || ''}`,
        `- **需要的信息**：${u.what_needed || ''}`,
        ''
      ].join('\n'))
      : ['（无）', '']),
    '',
    '## 建议交给 Codex 深读的问题',
    '',
    `- 是否值得深读：${codex.worth ? '是' : '否'}`,
    '',
    ...(codex.questions || []).length > 0
      ? codex.questions.map((q, i) => `${i + 1}. ${q}`).join('\n')
      : '- （无）',
    '',
    '### 建议深读的文件',
    '',
    (codex.files_to_read || []).length > 0
      ? codex.files_to_read.map((f) => `- ${f}`).join('\n')
      : '- （无）',
    '',
    '## 采集元信息',
    '',
    `- **分析模式**：${resultMeta.analysisMode}`,
    `- **分析质量**：${resultMeta.analysisMode === 'llm' ? 'normal' : 'low'}`,
    `- **模型配置**：${resultMeta.modelProfile || 'none'}`,
    `- **采集时间**：${evidence.target?.fetched_at || nowIso()}`,
    `- **证据来源**：GitHub API (README, directory tree, package manifests, docs, examples, workflows)`,
    `- **采集错误**：${(evidence.errors || []).length}`,
    ...(evidence.errors || []).slice(0, 5).map((e) => `  - ${e.source}: ${e.error}`),
    '',
    ...(d._raw_text ? [
      '## LLM 原始输出（JSON 解析失败，以下为清洗后文本）',
      '',
      '```',
      String(d._raw_text).slice(0, 8000),
      '```',
      '',
      `> 解析错误：${d._parse_error || '未知'}`,
      ''
    ] : []),
    '## 原始证据摘要',
    '',
    '```json',
    JSON.stringify({
      meta: {
        full_name: evidence.meta?.full_name,
        description: evidence.meta?.description,
        language: evidence.meta?.language,
        stars: evidence.meta?.stargazers_count,
        topics: evidence.meta?.topics,
        pushed_at: evidence.meta?.pushed_at
      },
      root_tree_dirs: (evidence.root_tree || []).filter((f) => f.type === 'dir').map((f) => f.name),
      root_tree_files: (evidence.root_tree || []).filter((f) => f.type === 'file').map((f) => f.name).slice(0, 20),
      package_manifests: Object.keys(evidence.package_manifests || {}),
      docs_files: evidence.docs_summary?.files || [],
      examples_files: evidence.examples_summary?.files || [],
      workflows: evidence.workflows || [],
      license: evidence.license,
      topics: evidence.topics
    }, null, 2),
    '```',
    ''
  ];

  return lines.join('\n');
}

/**
 * 渲染通用 URL 采集卡片。
 */
function renderWikiCard(data, dateKey) {
  return [
    '---',
    `title: "${safeJson(data.title)}"`,
    'page_type: "ingested_card"',
    `source_type: "${safeJson(data.sourceType)}"`,
    `source_url: "${safeJson(data.sourceUrl || '')}"`,
    `date: "${dateKey}"`,
    'status: "draft"',
    'publish: false',
    `ingested_at: "${nowIso()}"`,
    '---',
    '',
    `# ${data.title}`,
    '',
    '## Source',
    '',
    `[${data.sourceUrl}](${data.sourceUrl})`,
    '',
    '## Summary',
    '',
    data.summary || '（无内容）',
    '',
    '## Engineering DAG',
    '',
    '```mermaid',
    data.mermaid || 'flowchart TD\n  Source --> Analysis',
    '```',
    '',
    '## Component Analysis',
    '',
    '- 数据层: （待分析）',
    '- 工程层: （待分析）',
    '- 前端层: （待分析）',
    '- 自动化层: （待分析）',
    '',
    '## Feynman Prompt',
    '',
    `用 3 句话解释：${data.title}。然后给出一个可验证的小动作。`,
    ''
  ].join('\n');
}

// --- 主入口 ---

async function runIngest(options = {}) {
  loadModules();

  const {
    url,
    repoPath,
    mode = 'wiki',
    date = todayKey(),
    dryRun = false,
    profile = 'repo-analyzer',
    channelId = '',
    platform = 'wechat',
    priority = 'low'
  } = options;

  const runId = ingestLog('run-started', {
    url,
    repoPath,
    mode,
    date,
    dryRun,
    profile,
    priority,
    llmTimeoutMs: Number.isFinite(LLM_REQUEST_TIMEOUT_MS) ? LLM_REQUEST_TIMEOUT_MS : 90000,
    llmMaxRetries: Number.isFinite(LLM_MAX_RETRIES) ? LLM_MAX_RETRIES : 1,
    strictNoFallback: STRICT_NO_FALLBACK,
    allowDevFallback: ALLOW_DEV_FALLBACK
  });

  if (!url && !repoPath) {
    ingestLog('validation-error', { runId, reason: '--url or --repo-path is required' });
    throw new Error('--url or --repo-path is required');
  }

  const isGithub = url ? url.includes('github.com') : false;
  const isDecomp = mode === 'engineering-decomposition';

  ensureDir(OUTPUT_DIR);
  ensureDir(INGESTED_DIR);
  ensureDir(REPO_CARDS_DIR);

  // 读取工程拆解 prompt
  let decompositionPrompt = '';
  try {
    decompositionPrompt = fs.readFileSync(
      path.join(ROOT, 'prompts', 'ingest', 'github-engineering-decomposition.md'),
      'utf8'
    );
  } catch (_) {
    decompositionPrompt = 'You are an engineering decomposition expert. Analyze the GitHub repo evidence and output structured JSON.';
  }

  /* ====== 模式 0：local-engineering-decomposition ====== */
  if (mode === 'local-engineering-decomposition') {
    if (!fetchLocalRepoEvidence) {
      throw new Error('本地仓库证据采集模块不可用：scripts/ingest/local/fetch-local-repo-evidence.js');
    }
    const localPath = repoPath || url;
    const resultMeta = {
      date,
      analysisMode: dryRun ? 'dry_run' : 'llm',
      modelProfile: profile
    };
    if (dryRun) {
      ingestLog('dry-run-completed', { runId, repoPath: localPath, mode: 'local-engineering-decomposition' });
      return { ok: true, date, title: localPath, sourceType: 'local_repo', sourceUrl: localPath, mode, analysisMode: 'dry_run', analysisQuality: 'low' };
    }

    const modelConfig = providerResolver.resolveForDecomposition(profile);
    resultMeta.modelProfile = modelConfig.profileUsed || profile;
    ingestLog('model-profile-resolved', {
      runId,
      requestedProfile: profile,
      profileUsed: modelConfig.profileUsed || modelConfig.provider?.profileKey || profile,
      canCallLLM: modelConfig.canCallLLM,
      mode: modelConfig.mode,
      reason: modelConfig.reason,
      baseUrl: modelConfig.provider?.baseUrl || '',
      model: modelConfig.provider?.model || ''
    });
    if (!modelConfig.canCallLLM) {
      ingestLog('llm-required-no-fallback', { runId, repoPath: localPath, profile, reason: modelConfig.reason });
      throw new Error(`工程拆解需要可用 LLM，已禁止 fallback：${modelConfig.reason || 'model profile not callable'}`);
    }

    ingestLog('local-evidence-fetch-started', { runId, repoPath: localPath });
    const evidence = fetchLocalRepoEvidence(localPath);
    ingestLog('local-evidence-fetch-completed', {
      runId,
      repo: evidence.target.repo,
      rootItems: (evidence.root_tree || []).length,
      selectedFiles: Object.keys(evidence.selected_files || {}).length
    });

    let decomposition;
    try {
      const result = await callLLMDecomposition(evidence, modelConfig, decompositionPrompt);
      decomposition = result.decomposition;
      ingestLog('llm-decomposition-completed', {
        runId,
        repo: evidence.target.repo,
        components: (decomposition.engineering_components || []).length,
        thoughts: (decomposition.engineering_thoughts || []).length
      });
    } catch (err) {
      ingestLog('llm-decomposition-failed-no-fallback', { runId, repo: evidence.target.repo }, err);
      throw new Error(`LLM 拆解失败，已禁止 fallback：${String(err.message || err).slice(0, 500)}`);
    }

    if (!(decomposition.mermaid || {}).component_dag) {
      decomposition.mermaid = decomposition.mermaid || {};
      decomposition.mermaid.component_dag = generateGithubDag(evidence);
    }

    const gateResult = qualityGate.checkQuality(decomposition, evidence, resultMeta, { requirePackageManifest: false });
    if (!gateResult.ok) {
      resultMeta.analysisMode = 'llm_subpar';
      resultMeta.qualityWarnings = gateResult.errors;
      ingestLog('quality-gate-subpar', {
        runId, repo: evidence.target.repo,
        errors: gateResult.errors, warnings: gateResult.warnings,
        metrics: gateResult.metrics
      });
    } else {
      ingestLog('quality-gate-passed', { runId, repo: evidence.target.repo, metrics: gateResult.metrics, warnings: gateResult.warnings });
    }

    const cardPath = path.join(REPO_CARDS_DIR, `${date}-${slugify(evidence.target.repo)}-local.md`);
    const cardContent = renderEngineeringDecompositionCard(decomposition, evidence, resultMeta);
    fs.writeFileSync(cardPath, cardContent, 'utf8');
    ingestLog('card-written', { runId, repo: evidence.target.repo, cardPath: path.relative(ROOT, cardPath).replace(/\\/g, '/'), analysisMode: resultMeta.analysisMode });

    const quality = resultMeta.analysisMode === 'llm' ? 'normal' : 'low';
    return {
      ok: true,
      date,
      title: evidence.target.repo,
      sourceType: 'local_repo',
      sourceUrl: evidence.target.url,
      mode,
      analysisMode: resultMeta.analysisMode,
      analysisQuality: quality,
      modelProfile: resultMeta.modelProfile,
      cardPath: path.relative(ROOT, cardPath).replace(/\\/g, '/'),
      componentsDetected: (decomposition.engineering_components || []).length,
      thoughtsDetected: (decomposition.engineering_thoughts || []).length,
      qualityGate: { ok: gateResult.ok, metrics: gateResult.metrics, warnings: gateResult.warnings, errors: gateResult.errors }
    };
  }

  /* ====== 模式 1：engineering-decomposition ====== */
  if (isDecomp && isGithub) {
    const parsed = fetchRepoEvidence.parseRepoUrl(url);
    if (!parsed) {
      ingestLog('validation-error', { runId, reason: 'Cannot parse GitHub URL', url });
      throw new Error(`Cannot parse GitHub URL: ${url}`);
    }

    const resultMeta = {
      date,
      analysisMode: 'dry_run',
      modelProfile: 'none'
    };

    // Dry-run 模式
    if (dryRun) {
      ingestLog('dry-run-completed', { runId, repo: parsed.fullName, mode: 'engineering-decomposition' });
      return {
        ok: true,
        date,
        title: parsed.fullName,
        sourceType: 'github',
        sourceUrl: url,
        mode: 'engineering-decomposition',
        analysisMode: 'dry_run',
        analysisQuality: 'low',
        message: 'Dry-run mode: no external API calls made'
      };
    }

    // 解析模型降级链（high=用户即时消息全链，low=后台队列降级链）
    const fallbackChain = providerResolver.resolveFallbackChain(priority);
    if (fallbackChain.length > 0) {
      resultMeta.analysisMode = 'llm';
      resultMeta.modelProfile = fallbackChain.map((e) => e.profileUsed).join(',');
    } else {
      // 降级链为空时尝试旧的单模型解析
      const modelConfig = providerResolver.resolveForDecomposition(profile);
      if (modelConfig.canCallLLM) {
        fallbackChain.push({ provider: modelConfig.provider, profileUsed: modelConfig.profileUsed || profile, timeoutMs: 180000 });
        resultMeta.analysisMode = 'llm';
        resultMeta.modelProfile = modelConfig.profileUsed || profile;
      }
    }

    ingestLog('model-fallback-chain-resolved', {
      runId,
      chainLength: fallbackChain.length,
      chain: fallbackChain.map((e) => ({ profile: e.profileUsed, model: e.provider?.model || '', timeoutMs: e.timeoutMs }))
    });

    if (fallbackChain.length === 0) {
      ingestLog('llm-required-no-fallback', { runId, repo: parsed.fullName, profile, reason: 'No model in fallback chain has API key' });
      if (!ALLOW_DEV_FALLBACK || STRICT_NO_FALLBACK) {
        throw new Error(`工程拆解需要可用 LLM，已禁止 fallback：no model in fallback chain has API key`);
      }
      resultMeta.analysisMode = 'fallback_template';
    }

    // 采集证据
    ingestLog('evidence-fetch-started', { runId, repo: parsed.fullName });
    notifyProgress(channelId, `📡 正在采集 ${parsed.fullName} 仓库元数据…`, platform);
    let evidence;
    try {
      evidence = await fetchRepoEvidence.fetchRepoEvidence(url);
      ingestLog('evidence-fetch-completed', {
        runId,
        repo: parsed.fullName,
        rootItems: (evidence.root_tree || []).length,
        keyDirs: evidence.key_dirs || [],
        errors: evidence.errors || []
      });
      notifyProgress(channelId, `📡 ${parsed.fullName} 证据采集完成：${(evidence.root_tree || []).length} 项`, platform);
    } catch (err) {
      ingestLog('evidence-fetch-failed', { runId, repo: parsed.fullName }, err);
      notifyProgress(channelId, `❌ ${parsed.fullName} 证据采集失败`, platform);
      return {
        ok: false,
        date,
        title: parsed.fullName,
        sourceType: 'github',
        sourceUrl: url,
        mode: 'engineering-decomposition',
        analysisMode: 'failed',
        error: `Evidence collection failed: ${String(err.message || err).slice(0, 500)}`
      };
    }

    // 执行拆解
    let decomposition;
    let completedByModel = '';
    ingestLog('decomposition-started', { runId, repo: parsed.fullName, analysisMode: resultMeta.analysisMode });
    notifyProgress(channelId, `🔍 开始工程拆解：${parsed.fullName}（${fallbackChain.length} 模型降级链）`, platform);

    if (resultMeta.analysisMode === 'llm' && fallbackChain.length > 0) {
      try {
        const result = await callLLMDecomposition(evidence, fallbackChain, decompositionPrompt, channelId, platform);
        decomposition = result.decomposition;
        completedByModel = result.completedByModel || fallbackChain[0].provider?.model || '';
        resultMeta.completedByModel = completedByModel;
        const compLen = (decomposition.engineering_components || []).length;
        const thoughtLen = (decomposition.engineering_thoughts || []).length;
        const uncertLen = (decomposition.uncertainty || []).length;
        ingestLog('llm-decomposition-completed', {
          runId,
          repo: parsed.fullName,
          components: compLen,
          thoughts: thoughtLen,
          completedByModel
        });
        notifyProgress(channelId, `🧠 拆解完成：${parsed.fullName} — ${compLen} 组件, ${thoughtLen} 思想, ${uncertLen} 不确定点 | 完成模型：${completedByModel}`, platform);
      } catch (err) {
        ingestLog('llm-decomposition-failed-no-fallback', { runId, repo: parsed.fullName }, err);
        notifyProgress(channelId, `❌ 拆解失败：${parsed.fullName} — 全部 ${fallbackChain.length} 个模型均失败`, platform);
        if (!ALLOW_DEV_FALLBACK || STRICT_NO_FALLBACK) {
          throw new Error(`LLM 拆解失败，全部 ${fallbackChain.length} 模型均失败：${String(err.message || err).slice(0, 500)}`);
        }
        resultMeta.analysisMode = 'fallback_template';
        resultMeta.modelProfile = 'dev-fallback';
        resultMeta.llmError = String(err.message || err).slice(0, 300);
      }
    }

    // 开发调试 fallback：默认禁用，且不应作为正常成功链路。
    if (!decomposition) {
      if (!ALLOW_DEV_FALLBACK || STRICT_NO_FALLBACK) {
        throw new Error('拆解结果为空，已禁止 fallback 入库。');
      }
      ingestLog('dev-fallback-decomposition-started', { runId, repo: parsed.fullName });
      decomposition = buildFallbackDecomposition(evidence);
    }

    // 生成 Mermaid（如果 LLM 没有输出）
    if (!(decomposition.mermaid || {}).component_dag) {
      decomposition.mermaid = decomposition.mermaid || {};
      decomposition.mermaid.component_dag = generateGithubDag(evidence);
    }

    const gateResult = qualityGate.checkQuality(decomposition, evidence, resultMeta);
    if (!gateResult.ok) {
      resultMeta.analysisMode = 'llm_subpar';
      resultMeta.qualityWarnings = gateResult.errors;
      ingestLog('quality-gate-subpar', {
        runId,
        repo: parsed.fullName,
        errors: gateResult.errors,
        warnings: gateResult.warnings,
        metrics: gateResult.metrics
      });
      const errorsSummary = gateResult.errors.slice(0, 3).join('; ').slice(0, 200);
      notifyProgress(channelId, `⚠️ ${parsed.fullName} 拆解完成但质量不足（llm_subpar）：${errorsSummary}，已降级保存`, platform);
    } else {
      ingestLog('quality-gate-passed', {
        runId,
        repo: parsed.fullName,
        metrics: gateResult.metrics,
        warnings: gateResult.warnings
      });
    }

    // 写入 Markdown
    const cardPath = path.join(
      REPO_CARDS_DIR,
      `${date}-${slugify(parsed.fullName)}.md`
    );
    const cardContent = renderEngineeringDecompositionCard(decomposition, evidence, resultMeta);
    fs.writeFileSync(cardPath, cardContent, 'utf8');
    ingestLog('card-written', {
      runId,
      repo: parsed.fullName,
      cardPath: path.relative(ROOT, cardPath).replace(/\\/g, '/'),
      analysisMode: resultMeta.analysisMode
    });

    // 同时写入 ingested 目录作索引
    const ingestedPath = path.join(
      INGESTED_DIR,
      `${date}-${slugify(parsed.fullName)}.md`
    );
    // 写入一个简短的索引文件
    const indexContent = [
      '---',
      `title: "Index: ${safeJson(parsed.fullName)}"`,
      'page_type: "decomposition_index"',
      `decomposition_path: "${path.relative(ROOT, cardPath).replace(/\\/g, '/')}"`,
      `date: "${date}"`,
      `analysis_mode: "${resultMeta.analysisMode}"`,
      '---',
      '',
      `Full decomposition → [${path.relative(ROOT, cardPath).replace(/\\/g, '/')}](${path.relative(ROOT, cardPath).replace(/\\/g, '/')})`,
      ''
    ].join('\n');
    fs.writeFileSync(ingestedPath, indexContent, 'utf8');
    ingestLog('index-written', {
      runId,
      repo: parsed.fullName,
      ingestedPath: path.relative(ROOT, ingestedPath).replace(/\\/g, '/')
    });

    // 返回结果
    const compDetected = (decomposition.engineering_components || []).length;
    const thoughtDetected = (decomposition.engineering_thoughts || []).length;
    ingestLog('run-completed', {
      runId,
      repo: parsed.fullName,
      mode: 'engineering-decomposition',
      analysisMode: resultMeta.analysisMode,
      componentsDetected: compDetected,
      completedByModel: completedByModel || resultMeta.completedByModel || '',
      evidenceErrors: (evidence.errors || []).length
    });
    if (gateResult.ok) {
      const completedByMsg = completedByModel ? ` | 完成模型：${completedByModel}` : '';
      notifyProgress(channelId, `✅ 拆解完成：${parsed.fullName} — ${compDetected} 组件, ${thoughtDetected} 思想${completedByMsg} → knowledge/daily-reading/repo-cards/`, platform);
    }
    const quality = resultMeta.analysisMode === 'llm' ? 'normal' : 'low';
    return {
      ok: true,
      date,
      title: parsed.fullName,
      sourceType: 'github',
      sourceUrl: url,
      mode: 'engineering-decomposition',
      analysisMode: resultMeta.analysisMode,
      analysisQuality: quality,
      modelProfile: resultMeta.modelProfile,
      completedByModel: completedByModel || resultMeta.completedByModel || '',
      cardPath: path.relative(ROOT, cardPath).replace(/\\/g, '/'),
      ingestedPath: path.relative(ROOT, ingestedPath).replace(/\\/g, '/'),
      componentsDetected: (decomposition.engineering_components || []).length,
      thoughtsDetected: (decomposition.engineering_thoughts || []).length,
      uncertaintyItems: (decomposition.uncertainty || []).length,
      hasMermaidDag: !!(decomposition.mermaid || {}).component_dag,
      hasMermaidSequence: !!(decomposition.mermaid || {}).runtime_sequence,
      hasMermaidDataflow: !!(decomposition.mermaid || {}).data_flow,
      llmError: resultMeta.llmError || null,
      evidenceErrors: (evidence.errors || []).length,
      qualityGate: { ok: gateResult.ok, metrics: gateResult.metrics, warnings: gateResult.warnings, errors: gateResult.errors }
    };
  }

  /* ====== 模式 2：wiki（通用 URL） ====== */
  if (mode === 'wiki' && !isGithub) {
    if (dryRun) {
      ingestLog('dry-run-completed', { runId, sourceType: 'url', mode: 'wiki' });
      return {
        ok: true,
        date,
        sourceType: 'url',
        sourceUrl: url,
        mode: 'wiki',
        message: 'Dry-run mode: no fetch performed'
      };
    }

    let cardData;
    try {
      cardData = await ingestUrl(url);
    } catch (err) {
      ingestLog('wiki-fetch-failed', { runId, url }, err);
      return {
        ok: false,
        date,
        sourceType: 'url',
        sourceUrl: url,
        mode: 'wiki',
        error: `Fetch failed: ${String(err.message || err).slice(0, 500)}`
      };
    }

    const cardPath = path.join(
      INGESTED_DIR,
      `${date}-${slugify(cardData.title)}.md`
    );
    fs.writeFileSync(cardPath, renderWikiCard(cardData, date), 'utf8');
    ingestLog('run-completed', {
      runId,
      mode: 'wiki',
      cardPath: path.relative(ROOT, cardPath).replace(/\\/g, '/')
    });

    return {
      ok: true,
      date,
      title: cardData.title,
      sourceType: 'url',
      sourceUrl: url,
      mode: 'wiki',
      cardPath: path.relative(ROOT, cardPath).replace(/\\/g, '/'),
      hasMermaid: !!cardData.mermaid
    };
  }

  // mode=wiki 但给了 GitHub URL → 使用通用 GitHub 采集
  if (mode === 'wiki' && isGithub) {
    if (dryRun) {
      ingestLog('dry-run-completed', { runId, sourceType: 'github', mode: 'wiki' });
      return {
        ok: true,
        date,
        sourceType: 'github',
        sourceUrl: url,
        mode: 'wiki',
        message: 'Dry-run mode: no fetch performed'
      };
    }

    const parsed = fetchRepoEvidence.parseRepoUrl(url);
    let evidence;
    try {
      evidence = await fetchRepoEvidence.fetchRepoEvidence(url);
    } catch (err) {
      ingestLog('github-wiki-evidence-failed', { runId, url }, err);
      return {
        ok: false,
        date,
        title: parsed ? parsed.fullName : url,
        sourceType: 'github',
        sourceUrl: url,
        mode: 'wiki',
        error: `Evidence collection failed: ${String(err.message || err).slice(0, 500)}`
      };
    }

    const title = evidence.meta?.full_name || (parsed ? parsed.fullName : url);
    const summary = compact(
      `${evidence.meta?.description || 'No description'} | Stars: ${evidence.meta?.stargazers_count || 0} | Language: ${evidence.meta?.language || 'unknown'}`,
      900
    );
    const mermaid = generateGithubDag(evidence);

    const cardPath = path.join(
      INGESTED_DIR,
      `${date}-${slugify(title)}.md`
    );
    const wikiCard = [
      '---',
      `title: "${safeJson(title)}"`,
      'page_type: "ingested_card"',
      'source_type: "github"',
      `source_url: "${safeJson(url)}"`,
      `date: "${date}"`,
      'status: "draft"',
      'publish: false',
      `ingested_at: "${nowIso()}"`,
      '---',
      '',
      `# ${title}`,
      '',
      '## Source',
      '',
      `[${url}](${url})`,
      '',
      '## Summary',
      '',
      summary,
      '',
      '## Engineering DAG',
      '',
      '```mermaid',
      mermaid,
      '```',
      '',
      '## Feynman Prompt',
      '',
      `用 3 句话解释 ${title} 这个仓库做了什么，然后给出一个可验证的小动作。`,
      ''
    ].join('\n');
    fs.writeFileSync(cardPath, wikiCard, 'utf8');
    ingestLog('run-completed', {
      runId,
      mode: 'wiki',
      sourceType: 'github',
      cardPath: path.relative(ROOT, cardPath).replace(/\\/g, '/')
    });

    return {
      ok: true,
      date,
      title,
      sourceType: 'github',
      sourceUrl: url,
      mode: 'wiki',
      cardPath: path.relative(ROOT, cardPath).replace(/\\/g, '/'),
      hasMermaid: true
    };
  }

  ingestLog('validation-error', { runId, reason: 'Unsupported mode', mode, url });
  throw new Error(`Unsupported mode: ${mode} for URL: ${url}`);
}

// --- CLI ---

function showHelp() {
  console.log([
    'AegisFlow Ingest — 内容采集与工程拆解引擎',
    '',
    'Usage: node scripts/ingest/run-ingest.js --url <URL> [options]',
    '',
    'Options:',
    '  --url <URL>              要采集的 URL',
    '  --repo-path <path>        本地仓库路径（local-engineering-decomposition 使用）',
    '  --mode <mode>            采集模式：wiki（默认）| engineering-decomposition | local-engineering-decomposition',
    '  --date <YYYY-MM-DD>      日期（默认当天）',
    '  --dry-run                不调用外部 API，仅验证参数',
    '  --profile <name>         工程拆解使用的 model profile（默认 repo-analyzer）',
    '  --channel-id <id>        会话 ID，用于推送过程通知到 outbox',
    '  --platform <name>        目标平台：wechat/feishu（默认 wechat）',
    '  --help                   显示此帮助信息',
    '',
    'Examples:',
    '  # 通用 URL 采集',
    '  node scripts/ingest/run-ingest.js --url https://example.com/article --mode wiki',
    '',
    '  # GitHub 工程拆解（dry-run）',
    '  node scripts/ingest/run-ingest.js --url https://github.com/volcengine/OpenViking --mode engineering-decomposition --dry-run',
    '',
    '  # GitHub 工程拆解（有 API key 时使用 LLM）',
    '  node scripts/ingest/run-ingest.js --url https://github.com/volcengine/OpenViking --mode engineering-decomposition --profile repo-analyzer'
  ].join('\n'));
  process.exit(0);
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') { showHelp(); return options; }
    else if (arg === '--url') options.url = argv[++i];
    else if (arg === '--mode') options.mode = argv[++i];
    else if (arg === '--repo-path') options.repoPath = argv[++i];
    else if (arg === '--date') options.date = argv[++i];
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--profile') options.profile = argv[++i];
    else if (arg === '--priority') options.priority = argv[++i];
    else if (arg === '--channel-id') options.channelId = argv[++i];
    else if (arg === '--platform') options.platform = argv[++i];
  }
  return options;
}

if (require.main === module) {
  const opts = parseArgs(process.argv.slice(2));
  runIngest(opts)
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
      // ok=true 时也必须显式退出，防止 HTTP keep-alive 等异步句柄
      // 导致子进程挂起 → worker 超时误杀 → 误报 "1 failed"
      process.exit(result.ok ? 0 : 1);
    })
    .catch((error) => {
      ingestLog('run-failed', { args: process.argv.slice(2) }, error);
      console.log(JSON.stringify({
        ok: false,
        error: String(error.message || error),
        code: error.code || 'INGEST_FAILED',
        qualityGate: error.qualityGate || undefined
      }, null, 2));
      process.exit(1);
    });
}

module.exports = { runIngest, parseArgs };
