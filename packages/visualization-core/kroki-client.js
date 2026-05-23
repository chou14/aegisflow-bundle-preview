/**
 * Kroki client — 通过 HTTP API 调用自托管 Kroki 服务渲染图表。
 * 只允许连接 localhost 或内网地址。
 */
'use strict';

const http = require('http');
const https = require('https');
const URL = require('url');
const { sanitize } = require('./sanitize-diagram-source');

const DEFAULT_BASE_URL = 'http://127.0.0.1:8000';
const ALLOWED_HOSTS = ['127.0.0.1', 'localhost', 'kroki'];

/**
 * 检查 URL 是否只指向允许的主机。
 */
function isHostAllowed(urlStr) {
  try {
    const parsed = URL.parse(urlStr);
    const hostname = (parsed.hostname || '').toLowerCase();
    return ALLOWED_HOSTS.some((allowed) => hostname === allowed || hostname.endsWith('.' + allowed));
  } catch (_) {
    return false;
  }
}

/**
 * POST 请求 Kroki /{engine}/{format} 接口。
 * @param {string} engine - mermaid, plantuml, d2, graphviz
 * @param {string} source - 图源码
 * @param {string} format - svg, png, pdf
 * @param {string} baseUrl - Kroki 服务地址
 * @returns {Promise<{ok: boolean, data?: Buffer, contentType?: string, error?: string}>}
 */
function render(engine, source, format, baseUrl) {
  return new Promise((resolve) => {
    const krokiUrl = (baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
    if (!isHostAllowed(krokiUrl)) {
      resolve({ ok: false, error: 'Kroki base URL is not in allowed hosts: ' + krokiUrl });
      return;
    }

    const cleaned = sanitize(source, engine);
    if (!cleaned) {
      resolve({ ok: false, error: 'Empty diagram source' });
      return;
    }

    const krokiEngineMap = {
      mermaid: 'mermaid',
      plantuml: 'plantuml',
      d2: 'd2',
      graphviz: 'graphviz'
    };

    const krokiEngine = krokiEngineMap[engine];
    if (!krokiEngine) {
      resolve({ ok: false, error: 'Unsupported engine for Kroki: ' + engine });
      return;
    }

    const outputFormat = format || 'svg';
    const apiPath = `/${krokiEngine}/${outputFormat}`;
    const isHttps = krokiUrl.startsWith('https');
    const transport = isHttps ? https : http;

    const data = Buffer.from(cleaned, 'utf8');

    const parsed = URL.parse(krokiUrl);
    const options = {
      hostname: parsed.hostname,
      port: parsed.port || (isHttps ? 443 : 80),
      path: apiPath,
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': data.length
      },
      timeout: 30000
    };

    const req = transport.request(options, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const body = Buffer.concat(chunks);
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({
            ok: true,
            data: body,
            contentType: res.headers['content-type'] || 'image/svg+xml'
          });
        } else {
          const errMsg = body.toString('utf8').slice(0, 500);
          resolve({
            ok: false,
            error: `Kroki error ${res.statusCode}: ${errMsg}`
          });
        }
      });
    });

    req.on('error', (err) => {
      resolve({ ok: false, error: 'Kroki connection error: ' + err.message });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: 'Kroki request timeout' });
    });

    req.write(data);
    req.end();
  });
}

/**
 * 检查 Kroki 服务健康状态（GET /）。
 */
function healthCheck(baseUrl) {
  return new Promise((resolve) => {
    const krokiUrl = (baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
    if (!isHostAllowed(krokiUrl)) {
      resolve({ ok: false, error: 'Kroki base URL is not in allowed hosts: ' + krokiUrl });
      return;
    }

    const isHttps = krokiUrl.startsWith('https');
    const transport = isHttps ? https : http;
    const parsed = URL.parse(krokiUrl);

    const options = {
      hostname: parsed.hostname,
      port: parsed.port || (isHttps ? 443 : 80),
      path: '/',
      method: 'GET',
      timeout: 5000
    };

    const req = transport.request(options, (res) => {
      resolve({ ok: res.statusCode >= 200 && res.statusCode < 400, status: res.statusCode });
    });

    req.on('error', (err) => {
      resolve({ ok: false, error: err.message });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: 'Health check timeout' });
    });

    req.end();
  });
}

module.exports = { render, healthCheck, isHostAllowed, DEFAULT_BASE_URL };
