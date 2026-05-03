/**
 * ComfyUI client — P2 预留。
 * 当前 ComfyUI 默认未启用，无 GPU 时返回 graceful fallback。
 */
'use strict';

const DEFAULT_BASE_URL = 'http://127.0.0.1:8188';

/**
 * ComfyUI 健康检查。
 */
async function healthCheck(baseUrl) {
  const url = (baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  try {
    const res = await fetch(url + '/system_stats');
    return res.ok ? { available: true } : { available: false, status: res.status };
  } catch (_) {
    return { available: false, error: 'ComfyUI not reachable on ' + url };
  }
}

/**
 * 提交图片生成工作流（P2 预留）。
 * 无 GPU 时返回 fallback。
 */
async function submitJob(_workflow) {
  return {
    ok: false,
    status: 'unavailable',
    reason: 'ComfyUI is P2 optional module. Currently disabled by default.'
  };
}

module.exports = { healthCheck, submitJob, DEFAULT_BASE_URL };
