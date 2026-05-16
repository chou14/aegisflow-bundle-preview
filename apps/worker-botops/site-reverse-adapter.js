/**
 * 网站逆向分析适配器。
 *
 * 借鉴 refuse-ctf--continue 的 site_reverse + deep_reverser 模块思想：
 *   - 前端：HTML/DOM 分析识别框架（React/Vue/Angular/Svelte）
 *   - 后端：HTTP 响应头 + meta 标签推断技术栈
 *   - 数据：提取 API 端点模式、prompt 配置、内嵌 JSON
 *   - 生成结构化报告供 Java 类比系统和知识库消费
 *
 * 拉取流程：
 *   1. fetch URL → 获取 HTML + 响应头
 *   2. DOM 解析 → 识别 script/src、meta、link 标签
 *   3. 框架指纹匹配 → React(_reactRoot/__NEXT_DATA__)/Vue(v-app/__NUXT__)/Angular(_nghost)/Svelte
 *   4. 后端推断 → Server/Nginx/Django/Rails/Express 等 header 特征
 *   5. 生成报告 → 返回 report 对象
 *
 * Java 类比：
 *   网站逆向 = Java Agent 的字节码增强反过来做 — 不给源码但要推断架构。
 *   框架识别 = Spring Boot Actuator 的 /actuator/beans → 看运行时 Bean 推断配置。
 *   后端推断 = 看 Maven/Gradle 依赖树 → 反向推导用了什么框架。
 *   Prompt 提取 = 从 Spring AOP 切面日志中回推拦截规则。
 *
 * 使用方式：
 *   const { reverseSite } = require('./site-reverse-adapter');
 *   const report = await reverseSite('https://example.com', { root: __dirname });
 */

const crypto = require('crypto');

const { createLogger } = require('../../packages/structured-logger');

function nowIso() {
  return new Date().toISOString();
}

/**
 * 框架指纹库。
 * 每个指纹包含：{ pattern: RegExp, name: string, confidence: 'high'|'medium'|'low', evidence: string }
 */
const FRAMEWORK_FINGERPRINTS = [
  // React / Next.js
  { pattern: /__NEXT_DATA__/, name: 'Next.js (React)', confidence: 'high', category: 'react' },
  { pattern: /_next\/static\//, name: 'Next.js (React)', confidence: 'high', category: 'react' },
  { pattern: /react\.production\.min\.js/, name: 'React', confidence: 'high', category: 'react' },
  { pattern: /react-dom\.production\.min\.js/, name: 'React', confidence: 'high', category: 'react' },
  { pattern: /_reactRoot/, name: 'React', confidence: 'medium', category: 'react' },
  { pattern: /data-reactroot/, name: 'React', confidence: 'high', category: 'react' },
  { pattern: /create-react-app/, name: 'Create React App', confidence: 'medium', category: 'react' },
  { pattern: /remix\//i, name: 'Remix (React)', confidence: 'medium', category: 'react' },
  { pattern: /__GATSBY/, name: 'Gatsby (React)', confidence: 'high', category: 'react' },

  // Vue / Nuxt
  { pattern: /__NUXT__/, name: 'Nuxt (Vue)', confidence: 'high', category: 'vue' },
  { pattern: /data-v-[a-f0-9]{8}/, name: 'Vue (scoped CSS)', confidence: 'high', category: 'vue' },
  { pattern: /vue\.runtime\.esm(?:-bundler)?\.js/, name: 'Vue', confidence: 'high', category: 'vue' },
  { pattern: /vue\.global\.prod\.js/, name: 'Vue', confidence: 'high', category: 'vue' },
  { pattern: /v-bind|v-on:|v-model|v-if|v-for/, name: 'Vue (template syntax)', confidence: 'medium', category: 'vue' },
  { pattern: /create-vue-app/, name: 'Create Vue App', confidence: 'medium', category: 'vue' },
  { pattern: /vue-router/, name: 'Vue Router', confidence: 'medium', category: 'vue' },
  { pattern: /pinia/, name: 'Pinia (Vue Store)', confidence: 'medium', category: 'vue' },

  // Angular
  { pattern: /_ng(content|host)/, name: 'Angular', confidence: 'high', category: 'angular' },
  { pattern: /angular\.js/, name: 'Angular', confidence: 'high', category: 'angular' },
  { pattern: /ng-version/, name: 'Angular', confidence: 'high', category: 'angular' },
  { pattern: /main\.[a-f0-9]{20}\.js/, name: 'Angular (hash bundles)', confidence: 'low', category: 'angular' },

  // Svelte
  { pattern: /__svelte/, name: 'Svelte', confidence: 'high', category: 'svelte' },
  { pattern: /sveltekit/i, name: 'SvelteKit', confidence: 'medium', category: 'svelte' },

  // Generic / Build tools
  { pattern: /webpack/, name: 'Webpack', confidence: 'medium', category: 'build' },
  { pattern: /vite\.client/, name: 'Vite', confidence: 'medium', category: 'build' },
  { pattern: /parcel/i, name: 'Parcel', confidence: 'medium', category: 'build' },
  { pattern: /esbuild/i, name: 'esbuild', confidence: 'low', category: 'build' },
  { pattern: /turbo/i, name: 'Turbopack', confidence: 'low', category: 'build' },

  // CSS
  { pattern: /tailwind/i, name: 'Tailwind CSS', confidence: 'high', category: 'css' },
  { pattern: /chakra-ui/i, name: 'Chakra UI', confidence: 'medium', category: 'css' },
  { pattern: /antd/i, name: 'Ant Design', confidence: 'medium', category: 'css' },
  { pattern: /material-ui|@mui\//, name: 'Material-UI', confidence: 'medium', category: 'css' }
];

/**
 * 后端技术栈推断：基于 HTTP 响应头。
 */
const BACKEND_HEADER_FINGERPRINTS = [
  { header: 'x-powered-by', patterns: [
    { pattern: /express/i, name: 'Express (Node.js)', confidence: 'high' },
    { pattern: /next\.js/i, name: 'Next.js (Node.js)', confidence: 'high' },
    { pattern: /php/i, name: 'PHP', confidence: 'high' },
    { pattern: /asp\.?net/i, name: 'ASP.NET', confidence: 'high' },
    { pattern: /rails/i, name: 'Ruby on Rails', confidence: 'high' },
    { pattern: /django/i, name: 'Django (Python)', confidence: 'medium' },
    { pattern: /flask/i, name: 'Flask (Python)', confidence: 'medium' }
  ]},
  { header: 'server', patterns: [
    { pattern: /nginx/i, name: 'Nginx', confidence: 'high' },
    { pattern: /apache/i, name: 'Apache', confidence: 'high' },
    { pattern: /cloudflare/i, name: 'Cloudflare', confidence: 'high' },
    { pattern: /caddy/i, name: 'Caddy', confidence: 'high' },
    { pattern: /vercel/i, name: 'Vercel', confidence: 'high' },
    { pattern: /netlify/i, name: 'Netlify', confidence: 'high' },
    { pattern: /gunicorn/i, name: 'Gunicorn (Python)', confidence: 'high' },
    { pattern: /uvicorn/i, name: 'Uvicorn (Python)', confidence: 'high' }
  ]},
  { header: 'cf-ray', patterns: [{ pattern: /./, name: 'Cloudflare CDN', confidence: 'high' }]},
  { header: 'x-vercel-id', patterns: [{ pattern: /./, name: 'Vercel', confidence: 'high' }]}
];

/**
 * API 端点模式提取：从 HTML/JS 中匹配常见 API 路径模式。
 */
const API_PATTERNS = [
  { pattern: /\/api\/v\d+\/[a-zA-Z]+/g, label: 'versioned_api' },
  { pattern: /\/graphql/g, label: 'graphql' },
  { pattern: /\/_next\/data\//g, label: 'next_data_fetch' },
  { pattern: /api\.\w+\.com/g, label: 'external_api_domain' },
  { pattern: /fetch\(["']([^"']+api[^"']*)["']/gi, label: 'js_fetch_api' },
  { pattern: /axios\.(?:get|post|put|delete)\(["']([^"']+)["']/gi, label: 'axios_call' }
];

/**
 * 从 HTML 中提取可能的 prompt/配置片段。
 */
const PROMPT_PATTERNS = [
  { pattern: /"system"?\s*:\s*"[^"]{20,}"/gi, label: 'system_prompt' },
  { pattern: /"prompt"?\s*:\s*"[^"]{20,}"/gi, label: 'llm_prompt' },
  { pattern: /<meta\s+[^>]*content="([^"]{100,})"/gi, label: 'long_meta_description' },
  { pattern: /api_key|apiKey|API_KEY/g, label: 'api_key_exposure' }
];

function stripHtml(html) {
  return String(html || '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaTags(html) {
  const tags = {};
  const metaPattern = /<meta\s+([^>]*?)>/gi;
  let match;
  while ((match = metaPattern.exec(html)) !== null) {
    const attrs = match[1];
    const nameMatch = attrs.match(/name=["']([^"']+)["']/i) || attrs.match(/property=["']([^"']+)["']/i);
    const contentMatch = attrs.match(/content=["']([^"']*)["']/i);
    if (nameMatch && contentMatch) {
      tags[nameMatch[1]] = contentMatch[1];
    }
  }
  return tags;
}

function extractScripts(html) {
  const scripts = [];
  const srcPattern = /<script[^>]*src=["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = srcPattern.exec(html)) !== null) {
    scripts.push(match[1]);
  }
  return scripts;
}

/**
 * 主入口：对指定 URL 执行网站逆向分析。
 *
 * @param {string} targetUrl - 目标网站 URL
 * @param {Object} options
 * @param {string} options.root - 项目根目录
 * @param {boolean} options.dryRun - 仅模拟，默认 false
 * @param {number} options.timeoutMs - 请求超时，默认 15000
 * @returns {Promise<Object>} report { ok, url, frameworks, backend, apiEndpoints, prompts, meta }
 *
 * Java 类比：
 *   这个过程相当于拿到一个 Spring Boot 应用的可访问端点列表，
 *   通过 /actuator/mappings 推断 Controller 结构，
 *   通过响应头推断用了什么中间件（Nacos/Sentinel/Gateway）。
 */
async function reverseSite(targetUrl, options = {}) {
  const url = String(targetUrl || '').trim();
  if (!url || !/^https?:\/\//.test(url)) {
    throw Object.assign(
      new Error(`Invalid URL: ${url}`),
      { code: 'INVALID_URL' }
    );
  }

  const root = String(options.root || process.cwd());
  const timeoutMs = Number(options.timeoutMs || 15000);
  const fetchedAt = nowIso();
  const traceId = `rev_${crypto.randomUUID()}`;
  const log = options.logger || createLogger({ root, module: 'site-reverse', traceId });

  // dry-run
  if (options.dryRun) {
    return {
      ok: true,
      dryRun: true,
      url,
      traceId,
      fetchedAt,
      frameworks: [{ name: 'React', confidence: 'low', evidence: 'dry-run fixture' }],
      backend: [],
      apiEndpoints: [],
      prompts: [],
      meta: { title: '[DRY-RUN]', description: '' },
      htmlSize: 0,
      scripts: []
    };
  }

  // fetch
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  log.info('fetch.start', { decision: 'reverse site', extra: { url } });

  let response, html;
  const fetchStart = Date.now();
  try {
    response = await fetch(url, {
      headers: {
        'User-Agent': 'AegisFlow-SiteReverse/0.1',
        Accept: 'text/html,application/json;q=0.9,*/*;q=0.8'
      },
      signal: controller.signal,
      redirect: 'follow'
    });
    html = await response.text();
  } catch (error) {
    throw Object.assign(
      new Error(`Failed to fetch ${url}: ${error.message}`),
      { code: error.name === 'AbortError' ? 'FETCH_TIMEOUT' : 'FETCH_FAILED' }
    );
  } finally {
    clearTimeout(timeout);
  }

  const fetchCost = Date.now() - fetchStart;

  if (!response.ok) {
    log.errorLog('fetch.failed', { error: new Error(`HTTP ${response.status}`), extra: { url, status: response.status }, costMs: fetchCost });
    throw Object.assign(
      new Error(`HTTP ${response.status} ${response.statusText}`),
      { code: 'HTTP_ERROR', status: response.status }
    );
  }

  // 前向识别
  const frameworks = [];
  for (const fp of FRAMEWORK_FINGERPRINTS) {
    if (fp.pattern.test(html)) {
      const existing = frameworks.find((f) => f.name === fp.name);
      if (existing) {
        if (fp.confidence === 'high' && existing.confidence !== 'high') {
          existing.confidence = fp.confidence;
        }
      } else {
        frameworks.push({
          name: fp.name,
          confidence: fp.confidence,
          category: fp.category,
          evidence: `${fp.pattern}`
        });
      }
    }
  }

  // 后端推断
  const responseHeaders = {};
  response.headers.forEach((value, key) => { responseHeaders[key] = value; });

  log.ok('fetch.html', { costMs: fetchCost, extra: { htmlSize: html.length, contentType: responseHeaders['content-type'] } });

  const backend = [];
  for (const bhf of BACKEND_HEADER_FINGERPRINTS) {
    const value = responseHeaders[bhf.header];
    if (!value) continue;
    for (const p of bhf.patterns) {
      if (p.pattern.test(String(value))) {
        backend.push({
          name: p.name,
          confidence: p.confidence,
          header: bhf.header,
          value: String(value).slice(0, 200)
        });
      }
    }
  }

  // API 端点提取
  const apiEndpoints = [];
  for (const ap of API_PATTERNS) {
    let match;
    ap.pattern.lastIndex = 0;
    while ((match = ap.pattern.exec(html)) !== null) {
      const endpoint = match[1] || match[0];
      if (!apiEndpoints.some((e) => e.value === endpoint)) {
        apiEndpoints.push({ pattern: ap.label, value: endpoint.slice(0, 200) });
      }
    }
  }

  // prompt/配置提取
  const prompts = [];
  for (const pp of PROMPT_PATTERNS) {
    pp.pattern.lastIndex = 0;
    const match = pp.pattern.exec(html);
    if (match) {
      prompts.push({
        pattern: pp.label,
        snippet: (match[1] || match[0]).slice(0, 300)
      });
    }
  }

  // meta 标签
  const metaTags = extractMetaTags(html);
  const scripts = extractScripts(html);

  // 一致性检查：标题和 meta 描述
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

  const report = {
    ok: true,
    url,
    traceId,
    fetchedAt,
    frameworks,
    backend,
    apiEndpoints: apiEndpoints.slice(0, 20),
    prompts: prompts.slice(0, 10),
    meta: {
      title: titleMatch ? stripHtml(titleMatch[1]).slice(0, 200) : '',
      description: metaTags.description || metaTags['og:description'] || '',
      keywords: metaTags.keywords || ''
    },
    htmlSize: html.length,
    responseHeaders: {
      'content-type': responseHeaders['content-type'],
      server: responseHeaders.server,
      'x-powered-by': responseHeaders['x-powered-by']
    },
    scripts: scripts.slice(0, 30),
    statusCode: response.status
  };

  log.ok('reverse.done', {
    extra: {
      frameworks: frameworks.map((f) => f.name).join(', '),
      backend: backend.map((b) => b.name).join(', '),
      apiEndpoints: apiEndpoints.length,
      prompts: prompts.length
    }
  });

  return report;
}

module.exports = {
  reverseSite,
  FRAMEWORK_FINGERPRINTS,
  BACKEND_HEADER_FINGERPRINTS,
  extractMetaTags,
  extractScripts
};
