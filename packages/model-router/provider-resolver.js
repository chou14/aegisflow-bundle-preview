/**
 * 统一模型配置解析模块。
 *
 * 读取 config/providers.local.json，按 profile 名称选择模型配置。可通过 AEGISFLOW_PROVIDER_CONFIG_PATH 覆盖。
 * 支持 dry-run 模式（无 API key 时跳过实际调用）。
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const DEFAULT_CONFIG_PATH = path.join(ROOT, 'config', 'providers.local.json');
const CONFIG_PATH = process.env.AEGISFLOW_PROVIDER_CONFIG_PATH
  ? path.resolve(process.env.AEGISFLOW_PROVIDER_CONFIG_PATH)
  : DEFAULT_CONFIG_PATH;

/** 默认 profile 名称映射 */
const DEFAULT_PROFILES = ['repo-analyzer', 'engineering-decomposer', 'knowledge-writer'];

/**
 * 从 providers.local.json 加载配置。
 * 返回 { agentProfiles, rateLimit } 或 null。
 */
function loadProviderConfig(configPath = CONFIG_PATH) {
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

/**
 * 给定 profile 名称，从 agentProfiles 中找到第一个匹配的配置。
 * 匹配规则：
 *   1. 精确匹配 profile name
 *   2. 角色名包含 profile name（例如 "repoAnalyzer" 包含 "repo-analyzer" 时用模糊匹配）
 *   3. 回退到第一个可用的非 mock profile
 *
 * 返回 { modelMode, baseUrl, model, apiKey, profileKey } 或 null。
 */
function resolveProfile(config, profileName) {
  if (!config?.agentProfiles) return null;

  const profiles = config.agentProfiles;
  const target = String(profileName || '').trim();
  if (!target) return null;

  // 1. 精确匹配
  if (profiles[target] && profiles[target].enabled !== false) {
    return extractProvider(profiles[target], target);
  }

  // 2. 模糊匹配：normalize profile name
  const normalized = target.toLowerCase().replace(/[_-]/g, '');
  for (const [key, profile] of Object.entries(profiles)) {
    if (profile.enabled === false) continue;
    const keyNorm = key.toLowerCase().replace(/[_-]/g, '');
    if (keyNorm === normalized || keyNorm.includes(normalized) || normalized.includes(keyNorm)) {
      return extractProvider(profile, key);
    }
  }

  // 3. 如果 profile 名称是 DEFAULT_PROFILES 之一，尝试用所有 agent profile 的第一个
  if (DEFAULT_PROFILES.includes(target)) {
    for (const [key, profile] of Object.entries(profiles)) {
      if (profile.enabled === false) continue;
      if (profile.modelMode === 'mock') continue;
      return extractProvider(profile, key);
    }
  }

  return null;
}

/**
 * 从 agent profile 提取 provider 信息。
 */
function extractProvider(profile, profileKey) {
  const baseUrl = String(profile.baseUrl || 'https://api.openai.com/v1').trim();
  const model = String(profile.model || 'gpt-4.1-mini').trim();
  const apiKey = String(profile.apiKey || '').trim();

  return {
    modelMode: apiKey ? (profile.modelMode || 'openai-compatible') : 'openai-compatible',
    baseUrl,
    model,
    apiKey,
    profileKey,
    hasKey: !!apiKey,
    enableThinking: !!profile.enableThinking,
    reasoningEffort: profile.reasoningEffort || null
  };
}

/**
 * 在 agentProfiles 中查找 Infini 网关上的 DeepSeek 模型。
 * 用于 AEGISFLOW_DEEPSEEK_VIA_INFINI=1 时的 endpoint 重新映射。
 */
function findInfiniDeepSeekProfile(config) {
  if (!config?.agentProfiles) return null;
  for (const [key, profile] of Object.entries(config.agentProfiles)) {
    if (profile.enabled === false) continue;
    const baseUrl = String(profile.baseUrl || '').trim();
    const model = String(profile.model || '').trim();
    if (baseUrl.includes('cloud.infini-ai.com') &&
        (model.startsWith('deepseek-') || model.includes('deepseek'))) {
      return extractProvider(profile, key);
    }
  }
  return null;
}

/**
 * 高层次解析：返回 { provider, canCallLLM, reason }。
 *
 * - 有 API key → canCallLLM: true, mode: "llm"
 * - 无 API key 或 profile 不存在 → canCallLLM: false, mode: "dry-run" 或 "fallback_template"
 * - AEGISFLOW_DEEPSEEK_VIA_INFINI=1 且解析到 api.deepseek.com → 自动切到 Infini 网关的同系模型
 */
function resolveForDecomposition(profileName = 'repo-analyzer') {
  const config = loadProviderConfig();
  if (!config) {
    return {
      provider: null,
      canCallLLM: false,
      mode: 'no_config',
      reason: `${CONFIG_PATH} not found or invalid`
    };
  }

  const provider = resolveProfile(config, profileName);
  if (!provider) {
    return {
      provider: null,
      canCallLLM: false,
      mode: 'no_matching_profile',
      reason: `No matching profile found for "${profileName}"`
    };
  }

  if (!provider.hasKey) {
    return {
      provider,
      canCallLLM: false,
      mode: 'dry_run',
      reason: `Profile "${provider.profileKey}" has no API key configured`
    };
  }

  if (process.env.AEGISFLOW_FORCE_FALLBACK === '1') {
    return {
      provider: { ...provider, apiKey: '' },
      canCallLLM: false,
      mode: 'fallback_template',
      profileUsed: provider.profileKey,
      reason: 'AEGISFLOW_FORCE_FALLBACK=1 disables external LLM calls for deterministic acceptance'
    };
  }

  // VPS 环境无法直连 api.deepseek.com，通过 Infini 网关代理
  if (process.env.AEGISFLOW_DEEPSEEK_VIA_INFINI === '1' &&
      provider.baseUrl.includes('api.deepseek.com')) {
    const infiniProvider = findInfiniDeepSeekProfile(config);
    if (infiniProvider) {
      return {
        provider: infiniProvider,
        canCallLLM: true,
        mode: 'llm',
        profileUsed: infiniProvider.profileKey,
        reason: `DeepSeek via Infini gateway (AEGISFLOW_DEEPSEEK_VIA_INFINI=1), model=${infiniProvider.model}`
      };
    }
  }

  return {
    provider,
    canCallLLM: true,
    mode: 'llm',
    profileUsed: provider.profileKey,
    reason: `Profile "${provider.profileKey}" ready, model=${provider.model}`
  };
}

/**
 * 调用 OpenAI-compatible API。
 *
 * 返回 { content, reasoningContent }：
 *   - content:         模型输出的文本内容
 *   - reasoningContent: DeepSeek 思考模式下返回的 reasoning_content，
 *                       多轮对话时必须传入下一轮 assistant 消息的 reasoning_content 字段。
 *
 * 思考模式：
 *   当 provider.enableThinking 为 true 时，自动在请求体中附加 reasoning_effort 参数。
 *   DeepSeek API 约束：开启思考模式后，下一轮请求必须将上一轮返回的
 *   reasoning_content 原封不动传入对应 assistant 消息的 reasoning_content 字段。
 *   当前为单轮调用实现。若扩展为多轮场景，需在调用方维护 reasoning_content 回传逻辑。
 */
async function callLLM(provider, systemPrompt, userPrompt, options = {}) {
  const {
    maxRetries = 3,
    requestTimeoutMs = 120000,
    temperature = 0.2,
    responseFormat = null,
    maxTokens = 0,
    emit = null
  } = options;

  const url = provider.baseUrl.replace(/\/+$/, '') + '/chat/completions';
  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    let timer = null;

    try {
      const body = {
        model: provider.model,
        temperature,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      };

      // DeepSeek 思考模式：附加 reasoning_effort
      if (provider.enableThinking && provider.reasoningEffort) {
        body.reasoning_effort = provider.reasoningEffort;
      }

      if (maxTokens > 0) {
        body.max_tokens = maxTokens;
      }

      if (responseFormat === 'json_object') {
        body.response_format = { type: 'json_object' };
      }

      if (emit) {
        emit('llm.request_started', {
          attempt,
          baseUrl: provider.baseUrl,
          model: provider.model,
          enableThinking: !!provider.enableThinking,
          reasoningEffort: provider.reasoningEffort || null,
          requestTimeoutMs,
          responseFormat
        });
      }

      const fetchPromise = fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${provider.apiKey}`
        },
        body: JSON.stringify(body)
      });
      fetchPromise.catch(() => {});

      // requestTimeoutMs 为 0 时不创建超时 Promise，直接 await fetchPromise
      const buildTimedPromise = (promise, ms) => {
        if (!Number.isFinite(ms) || ms <= 0) return promise;
        const timeoutPromise = new Promise((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new Error(`request-timeout:${ms}`));
          }, ms);
        });
        return Promise.race([promise, timeoutPromise]);
      };
      const withTimeout = (promise) => buildTimedPromise(promise, requestTimeoutMs);
      const response = await withTimeout(fetchPromise);

      if (response.status === 429) {
        const retryAfter = Number(response.headers.get('retry-after') || 15);
        if (emit) emit('llm.rate_limited', { attempt, retryAfter });
        if (attempt >= maxRetries) {
          throw new Error(`LLM rate limited 429; retry-after=${retryAfter}s`);
        }
        if (timer) clearTimeout(timer);
        await new Promise((r) => setTimeout(r, Math.max(retryAfter * 1000, 5000)));
        continue;
      }

      if (!response.ok) {
        const text = await withTimeout(response.text().catch(() => ''));
        throw new Error(`LLM call failed ${response.status}: ${text.slice(0, 300)}`);
      }

      const data = await withTimeout(response.json());
      if (timer) clearTimeout(timer);
      const message = data?.choices?.[0]?.message;
      const content = message?.content;
      if (!content) throw new Error('LLM returned empty content');

      // 提取 reasoning_content（DeepSeek 思考模式）
      const reasoningContent = message?.reasoning_content || null;
      if (emit) {
        emit('llm.request_succeeded', {
          attempt,
          model: provider.model,
          contentChars: String(content || '').length,
          reasoningChars: reasoningContent ? String(reasoningContent).length : 0
        });
      }

      return { content, reasoningContent };
    } catch (error) {
      if (timer) clearTimeout(timer);
      lastError = error;
      if (emit) emit('llm.request_failed', { attempt, error: String(error.message || error).slice(0, 300) });
      if (attempt < maxRetries) {
        if (emit) emit('llm.retry', { attempt, error: String(error.message || error).slice(0, 200) });
        await new Promise((r) => setTimeout(r, Math.min(2000 * (attempt + 1), 15000)));
      }
    }
  }

  throw lastError || new Error('LLM call failed after all retries');
}

/** 多模型降级链：按优先级逐个尝试，任一成功即止 */
/** 高优先级链（用户即时消息 / inbox 触发）：先用快模型返回 */
const HIGH_PRIORITY_CHAIN = [
  'deepseek-v4-flash',
  'glm-5.1',
  'glm-5'
];

/** 低优先级链（后台 scheduler 队列消费）—— 降级模型，避免抢用户消息的算力配额 */
const LOW_PRIORITY_CHAIN = [
  'glm-5.1',
  'deepseek-v4-flash',
  'glm-5'
];

/** 向后兼容：FALLBACK_CHAIN 默认走高优先级 */
const FALLBACK_CHAIN = HIGH_PRIORITY_CHAIN;

/** 降级链中每个模型的默认超时（毫秒），可通过 AEGISFLOW_FALLBACK_TIMEOUT_MS 覆盖 */
const FALLBACK_DEFAULT_TIMEOUT_MS = Number(process.env.AEGISFLOW_FALLBACK_TIMEOUT_MS || 180000);

/**
 * 解析多模型降级链。
 *
 * @param {'high'|'low'} [priority='high'] - 优先级：high=用户即时消息全链，low=后台队列降级链
 * @returns {Array<{ provider: object, profileUsed: string, timeoutMs: number }>}
 */
function resolveFallbackChain(priority = 'high', chainOverride = null) {
  const config = loadProviderConfig();
  if (!config) return [];

  const chain = [];
  const defaultNames = priority === 'low' ? LOW_PRIORITY_CHAIN : HIGH_PRIORITY_CHAIN;
  const profileNames = String(chainOverride || process.env.AEGISFLOW_FALLBACK_CHAIN || defaultNames.join(','))
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  for (const profileName of profileNames) {
    const provider = resolveProfile(config, profileName);
    if (!provider || !provider.hasKey) continue;

    // thinking 模式模型给更长超时
    const timeoutMs = provider.enableThinking
      ? Math.max(FALLBACK_DEFAULT_TIMEOUT_MS, 180000)
      : FALLBACK_DEFAULT_TIMEOUT_MS;

    chain.push({
      provider,
      profileUsed: provider.profileKey || profileName,
      timeoutMs
    });
  }

  return chain;
}

module.exports = {
  loadProviderConfig,
  resolveProfile,
  resolveForDecomposition,
  resolveFallbackChain,
  callLLM,
  DEFAULT_PROFILES,
  FALLBACK_CHAIN
};
