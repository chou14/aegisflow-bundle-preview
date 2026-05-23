const providerResolver = require('../model-router/provider-resolver');

function buildJudgePrompt(question, participantOutputs) {
  return [
    `问题：${question}`,
    '',
    '三模型原始观点摘要：',
    JSON.stringify(participantOutputs.map((item) => ({
      id: item.id,
      role: item.role,
      model: item.model,
      summary: item.summary,
      content: String(item.content || '').slice(0, 5000)
    })), null, 2),
    '',
    '请输出 JSON，字段必须包括：disagreements, agreements, objections, finalJudgement, personalOsMigration, tasks, mermaid, uncertainties。不要输出占位和 fallback。'
  ].join('\n');
}

async function runJudge(judge, question, participantOutputs, options = {}) {
  const provider = judge.provider;
  if (!provider?.hasKey) {
    const error = new Error(`judge profile not ready: ${judge.profile}`);
    error.code = 'CONSENSUS_JUDGE_NOT_READY';
    throw error;
  }
  const systemPrompt = [
    '你是 AegisFlow Consensus Judge。',
    '你负责把三模型观点收敛成可执行方案。',
    '你必须显式写出分歧点、共识点、反对意见、最终判断、迁移建议、任务、Mermaid DAG、不确定点。',
    '证据不足时要失败式表达，不得编造成功。'
  ].join('\n');
  const result = await providerResolver.callLLM(provider, systemPrompt, buildJudgePrompt(question, participantOutputs), {
    maxRetries: options.maxRetries ?? 0,
    requestTimeoutMs: options.requestTimeoutMs ?? 90000,
    temperature: 0.2,
    responseFormat: 'json_object',
    emit: options.emit
  });
  try {
    return JSON.parse(result.content);
  } catch (error) {
    error.code = 'CONSENSUS_JUDGE_INVALID_JSON';
    throw error;
  }
}

module.exports = {
  buildJudgePrompt,
  runJudge
};
