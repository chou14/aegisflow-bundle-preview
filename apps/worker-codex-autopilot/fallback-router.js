/**
 * FallbackRouter — Codex 不可用时的任务降级路由
 * 
 * 当 Codex 因 rate limit 或窗口关闭而不可用时，
 * 自动切换到非 Codex 模型处理低价值任务。
 * 不绕过频率限制。
 */

const fs = require('fs');
const path = require('path');

class FallbackRouter {
  /**
   * @param {object} opts
   * @param {string} opts.root
   */
  constructor(opts = {}) {
    this.root = opts.root || process.cwd();
    this.handoffsDir = path.join(this.root, 'runtime', 'codex', 'handoffs');
    this._ensureDirs();
  }

  _ensureDirs() {
    fs.mkdirSync(this.handoffsDir, { recursive: true });
  }

  /**
   * 判断一个任务是否可以降级处理（不需要 Codex）
   * @param {object} stepSpec
   * @returns {boolean}
   */
  canFallback(stepSpec) {
    if (!stepSpec) return false;

    // 明确标记不需要 Codex 的步骤
    if (stepSpec.requires_codex === false) return true;

    // 纯文档类任务
    const docOnlyPatterns = [
      /^docs\//, /\.md$/, /README/,
      /requirements_refine/, /markdown_docs/,
      /mermaid/, /research/
    ];

    const allFiles = ['prompt_file', ...(stepSpec.acceptance || [])]
      .map(k => stepSpec[k])
      .filter(Boolean);

    const allDoc = allFiles.length > 0 && allFiles.every(f =>
      docOnlyPatterns.some(p => p.test(f))
    );

    if (allDoc) return true;

    // 低优先级且不需要代码修改的任务
    if (stepSpec.priority >= 4) return true;

    return false;
  }

  /**
   * 生成降级任务的 handoff 文件
   * @param {object} stepSpec
   * @returns {object} handoff
   */
  createHandoff(stepSpec) {
    const handoffId = `handoff_${Date.now()}`;
    const handoff = {
      handoff_id: handoffId,
      job_id: stepSpec.job_id,
      step_id: stepSpec.step_id,
      created_at: new Date().toISOString(),
      reason: 'codex_unavailable_fallback',
      original_prompt_file: stepSpec.prompt_file,
      fallback_task_type: this._classifyFallbackType(stepSpec),
      instructions: this._generateFallbackInstructions(stepSpec),
      status: 'pending_fallback'
    };

    const filePath = path.join(this.handoffsDir, `${handoffId}.json`);
    fs.writeFileSync(filePath, JSON.stringify(handoff, null, 2));
    return handoff;
  }

  _classifyFallbackType(stepSpec) {
    const title = (stepSpec.title || '').toLowerCase();
    if (/doc|readme|markdown|mermaid/.test(title)) return 'documentation';
    if (/plan|design|spec|architecture/.test(title)) return 'design';
    if (/test|acceptance|verify/.test(title)) return 'testing';
    if (/research|investigate|survey/.test(title)) return 'research';
    return 'general';
  }

  _generateFallbackInstructions(stepSpec) {
    return {
      note: '此任务在 Codex 不可用时生成。可用普通模型处理。',
      original_step: stepSpec.step_id,
      title: stepSpec.title,
      prompt_file: stepSpec.prompt_file,
      acceptance: stepSpec.acceptance || [],
      suggestion: '读取 prompt_file 内容，用文本模型完成分析和文档生成，不要修改代码文件。'
    };
  }

  /**
   * 获取所有待处理的 handoff
   */
  listPendingHandoffs() {
    try {
      const files = fs.readdirSync(this.handoffsDir).filter(f => f.endsWith('.json'));
      return files
        .map(f => JSON.parse(fs.readFileSync(path.join(this.handoffsDir, f), 'utf-8')))
        .filter(h => h.status === 'pending_fallback');
    } catch (_) {
      return [];
    }
  }

  /**
   * 将 handoff 标记为完成
   */
  completeHandoff(handoffId) {
    const filePath = path.join(this.handoffsDir, `${handoffId}.json`);
    if (!fs.existsSync(filePath)) return null;
    const handoff = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    handoff.status = 'completed';
    handoff.completed_at = new Date().toISOString();
    fs.writeFileSync(filePath, JSON.stringify(handoff, null, 2));
    return handoff;
  }
}

module.exports = { FallbackRouter };
