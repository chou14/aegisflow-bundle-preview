const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { assertConsensusReport } = require('../quality-gate/consensus-gate');

function nowIso() {
  return new Date().toISOString();
}

function slugify(value) {
  const clean = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/https?:\/\//g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
  return clean || 'consensus';
}

function listLines(values) {
  return (values || []).map((value) => `- ${String(value || '').trim()}`).join('\n') || '- 无';
}

function consensusMarkdown(report) {
  return [
    '---',
    `title: "${String(report.title || '共识方案').replace(/"/g, '\\"')}"`,
    'type: consensus_report',
    `status: ${report.status || 'inbox'}`,
    'publish: false',
    `created: "${report.createdAt.slice(0, 10)}"`,
    'models:',
    ...report.models.map((model) => `  - ${model}`),
    `judge: ${report.judge}`,
    `job_id: ${report.id}`,
    '---',
    '',
    '# 问题',
    '',
    report.question,
    '',
    '# 三模型原始观点摘要',
    '',
    listLines(report.participantSummaries),
    '',
    '# 分歧点',
    '',
    listLines(report.disagreements),
    '',
    '# 共识点',
    '',
    listLines(report.agreements),
    '',
    '# 反对意见',
    '',
    listLines(report.objections),
    '',
    '# 最终判断',
    '',
    report.finalJudgement,
    '',
    '# 对 Personal OS 的迁移建议',
    '',
    listLines(report.personalOsMigration),
    '',
    '# 可执行任务',
    '',
    listLines(report.tasks),
    '',
    '# Mermaid：方案 DAG',
    '',
    '```mermaid',
    report.mermaid,
    '```',
    '',
    '# 不确定点',
    '',
    listLines(report.uncertainties),
    '',
    '# 原始消息来源',
    '',
    report.sourceEventId ? `- sourceEventId: ${report.sourceEventId}` : '- sourceEventId: manual',
    report.sourcePath ? `- sourcePath: ${report.sourcePath}` : ''
  ].filter((line) => line !== '').join('\n');
}

function writeConsensusReport(root, report) {
  const checked = { ...report, publish: false };
  assertConsensusReport(checked);
  const day = checked.createdAt.slice(0, 10);
  const outDir = path.join(root, 'knowledge', 'outputs', 'consensus');
  fs.mkdirSync(outDir, { recursive: true });
  const filename = `${day}-${slugify(checked.question)}-${checked.id.slice(0, 8)}.md`;
  const outputPath = path.join(outDir, filename);
  fs.writeFileSync(outputPath, `${consensusMarkdown(checked)}\n`);

  const jobDir = path.join(root, 'runtime', 'botops', 'consensus-jobs');
  fs.mkdirSync(jobDir, { recursive: true });
  const jobPath = path.join(jobDir, `${day}.jsonl`);
  const job = {
    id: checked.id,
    question: checked.question,
    status: 'completed',
    reportPath: path.relative(root, outputPath).replace(/\\/g, '/'),
    participants: checked.models,
    judge: checked.judge,
    createdAt: checked.createdAt,
    publish: false
  };
  fs.appendFileSync(jobPath, `${JSON.stringify(job)}\n`);
  return {
    ok: true,
    reportPath: job.reportPath,
    jobPath: path.relative(root, jobPath).replace(/\\/g, '/'),
    job
  };
}

function writeConsensusFailure(root, failure) {
  const day = nowIso().slice(0, 10);
  const jobDir = path.join(root, 'runtime', 'botops', 'consensus-jobs');
  fs.mkdirSync(jobDir, { recursive: true });
  const jobPath = path.join(jobDir, `${day}.jsonl`);
  const job = {
    id: failure.id || `consensus_${crypto.randomUUID()}`,
    question: failure.question || '',
    status: 'failed',
    error: String(failure.error || '').slice(0, 1200),
    code: failure.code || 'CONSENSUS_FAILED',
    details: failure.details || null,
    createdAt: nowIso(),
    publish: false
  };
  fs.appendFileSync(jobPath, `${JSON.stringify(job)}\n`);
  return {
    ok: false,
    jobPath: path.relative(root, jobPath).replace(/\\/g, '/'),
    job
  };
}

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return fs.readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch (_) {
        return { raw: line };
      }
    });
}

function listConsensusJobs(root, limit = 50) {
  const jobDir = path.join(root, 'runtime', 'botops', 'consensus-jobs');
  if (!fs.existsSync(jobDir)) return [];
  return fs.readdirSync(jobDir)
    .filter((name) => name.endsWith('.jsonl'))
    .sort()
    .reverse()
    .flatMap((name) => readJsonl(path.join(jobDir, name)).reverse())
    .slice(0, Math.max(1, Math.min(200, Number(limit || 50))));
}

function getConsensusJob(root, id) {
  return listConsensusJobs(root, 200).find((job) => job.id === id) || null;
}

module.exports = {
  writeConsensusReport,
  writeConsensusFailure,
  consensusMarkdown,
  listConsensusJobs,
  getConsensusJob
};
