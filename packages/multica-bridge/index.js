const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { createLogger } = require('../structured-logger');

function nowIso() {
  return new Date().toISOString();
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function writeJson(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2));
}

function safeId(value, fallback = 'multica') {
  const clean = String(value || '')
    .trim()
    .replace(/[^A-Za-z0-9_.:-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120);
  return clean || fallback;
}

function relative(root, target) {
  return path.relative(root, target).replace(/\\/g, '/');
}

function firstExisting(paths) {
  return paths.find((candidate) => candidate && fs.existsSync(candidate)) || paths.filter(Boolean).slice(-1)[0] || '';
}

function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [
      key,
      /(token|secret|password|authorization|cookie|api.?key)/i.test(key) ? '[redacted]' : redact(child)
    ]));
  }
  if (typeof value === 'string') {
    return value
      .replace(/(Bearer\s+)[A-Za-z0-9._-]{10,}/gi, '$1[redacted]')
      .replace(/(mul_)[A-Za-z0-9._-]{10,}/g, '$1[redacted]')
      .replace(/(awt_)[A-Za-z0-9._-]{10,}/g, '$1[redacted]');
  }
  return value;
}

class MulticaBridge {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
    const siblingMultica = path.resolve(this.root, '..', 'multica');
    const siblingPersonalOs = path.resolve(this.root, '..', 'aegisflow-personal-os-engineering');
    this.config = {
      multicaRepoPath: process.env.MULTICA_REPO_PATH || options.multicaRepoPath || siblingMultica,
      personalOsRepoPath: process.env.AEGISFLOW_PERSONAL_OS_PATH || options.personalOsRepoPath || this.root,
      multicaBin: process.env.MULTICA_BIN || options.multicaBin || firstExisting([
        path.join(siblingMultica, 'server', 'bin', 'multica'),
        path.join(process.env.HOME || '', 'go', 'bin', 'multica'),
        'multica'
      ]),
      multicaServerUrl: process.env.MULTICA_SERVER_URL || options.multicaServerUrl || 'http://127.0.0.1:8080',
      multicaAppUrl: process.env.MULTICA_APP_URL || options.multicaAppUrl || 'http://127.0.0.1:3000',
      defaultPriority: process.env.AEGISFLOW_MULTICA_DEFAULT_PRIORITY || options.defaultPriority || 'medium',
      dryRunDefault: process.env.AEGISFLOW_MULTICA_DRY_RUN !== '0',
      cliTimeoutMs: Number(process.env.AEGISFLOW_MULTICA_CLI_TIMEOUT_MS || options.cliTimeoutMs || 20000)
    };
    if (process.env.AEGISFLOW_PERSONAL_OS_PATH) {
      this.config.personalOsRepoPath = process.env.AEGISFLOW_PERSONAL_OS_PATH;
    } else if (!options.personalOsRepoPath && fs.existsSync(siblingPersonalOs) && !fs.existsSync(path.join(this.root, '.git'))) {
      this.config.personalOsRepoPath = siblingPersonalOs;
    }
    this.runtimeDir = path.join(this.root, 'runtime', 'multica-bridge');
    this.issueDir = path.join(this.runtimeDir, 'issues');
    this.completionDir = path.join(this.runtimeDir, 'completions');
    this.dashboardPath = path.join(this.runtimeDir, 'dashboard.json');
    this.acceptanceDir = path.join(this.root, 'artifacts', 'acceptance');
    this.policyPath = path.join(this.root, 'policies', 'multica_bridge_policy.yaml');
    this.logger = createLogger({ root: this.root, module: 'multica-bridge' });
    this.ensureLayout();
  }

  ensureLayout() {
    [this.runtimeDir, this.issueDir, this.completionDir, this.acceptanceDir].forEach(ensureDir);
    if (!fs.existsSync(this.dashboardPath)) {
      writeJson(this.dashboardPath, {
        ok: true,
        updatedAt: nowIso(),
        counts: { issued: 0, completions: 0, accepted: 0, failed: 0 },
        latestIssues: [],
        latestCompletions: []
      });
    }
  }

  guardrails() {
    return {
      directMainPushAllowed: false,
      productionDeployAllowed: false,
      publishRequiresHumanApproval: true,
      agentWritebackRoots: [
        'artifacts/acceptance',
        'runtime/multica-bridge',
        'knowledge/team-learning'
      ],
      policyPath: relative(this.root, this.policyPath)
    };
  }

  status() {
    const multicaRepoPath = path.resolve(this.config.multicaRepoPath);
    const personalOsRepoPath = path.resolve(this.config.personalOsRepoPath || this.root);
    const multicaBin = this.config.multicaBin;
    const dashboard = this.dashboard();
    return {
      ok: true,
      phase: 'P0-P3',
      mode: this.config.dryRunDefault ? 'dry-run-by-default' : 'live-cli',
      p0: {
        sideBySideDeployment: true,
        multicaOwnsAgentExecution: true,
        aegisflowOwnsKnowledgeAcceptanceBusinessEntry: true,
        multicaRepoPath,
        multicaRepoExists: fs.existsSync(multicaRepoPath),
        personalOsRepoPath,
        personalOsRepoExists: fs.existsSync(personalOsRepoPath)
      },
      p1: {
        bridgeEnabled: true,
        createIssueCommand: 'multica issue create',
        runtimeIssueDir: relative(this.root, this.issueDir)
      },
      p2: {
        completionWritebackEnabled: true,
        completionEndpoint: '/api/personal-os/multica/bridge/completion',
        acceptanceDir: relative(this.root, this.acceptanceDir)
      },
      p3: this.guardrails(),
      cli: {
        bin: multicaBin,
        configuredServerUrl: this.config.multicaServerUrl,
        configuredAppUrl: this.config.multicaAppUrl
      },
      dashboard
    };
  }

  buildIssueDescription(input, traceId) {
    const acceptance = Array.isArray(input.acceptance) ? input.acceptance : [];
    const contextRefs = Array.isArray(input.contextRefs) ? input.contextRefs : [];
    return [
      `AegisFlow trace: ${traceId}`,
      '',
      '## Goal',
      '',
      String(input.prompt || input.description || input.title || '').trim(),
      '',
      '## Collaboration Contract',
      '',
      '- P0: Multica owns agent execution; AegisFlow owns knowledge, acceptance, and business entry.',
      '- P1: This issue was created through the AegisFlow -> Multica bridge.',
      '- P2: When finished, post completion evidence back to AegisFlow via `/api/personal-os/multica/bridge/completion` or `node scripts/multica-bridge/record-completion.js`.',
      '- P3: Do not push to main, publish public content, or deploy production directly. Leave a reviewable branch, diff, or PR for human approval.',
      '',
      '## Acceptance Commands',
      '',
      ...(acceptance.length ? acceptance.map((cmd) => `- ${cmd}`) : ['- npm run validate:personal-os', '- npm run personal-os:smoke', '- bash scripts/verify_all.sh']),
      '',
      '## Context Refs',
      '',
      ...(contextRefs.length ? contextRefs.map((ref) => `- ${ref}`) : ['- docs/团队协作ide.md', '- docs/acceptance/ACCEPTANCE_MATRIX.md']),
      ''
    ].join('\n');
  }

  createIssue(input = {}) {
    if (input.allowDirectMainPush || input.allowProductionDeploy || input.allowDirectPublish) {
      throw new Error('P3 guard rejected: direct main push, production deploy, and direct publish are not allowed');
    }
    const title = String(input.title || '').trim();
    if (!title) throw new Error('title is required');
    const traceId = safeId(input.traceId || `af-multica-${crypto.randomUUID()}`);
    const dryRun = input.dryRun == null ? this.config.dryRunDefault : input.dryRun !== false;
    const priority = String(input.priority || this.config.defaultPriority);
    const description = this.buildIssueDescription(input, traceId);
    const descriptionPath = path.join(this.issueDir, `${traceId}.description.md`);
    fs.writeFileSync(descriptionPath, description, 'utf8');

    const args = ['issue', 'create', '--title', title, '--description-file', descriptionPath, '--priority', priority, '--output', 'json'];
    if (input.status) args.push('--status', String(input.status));
    if (input.assigneeId) args.push('--assignee-id', String(input.assigneeId));
    else if (input.assignee) args.push('--assignee', String(input.assignee));
    if (input.project) args.push('--project', String(input.project));
    if (input.allowDuplicate) args.push('--allow-duplicate');

    const record = {
      ok: true,
      type: 'aegisflow_multica_issue_handoff',
      traceId,
      dryRun,
      createdAt: nowIso(),
      title,
      priority,
      phase: 'P1',
      command: {
        bin: this.config.multicaBin,
        args,
        cwd: this.config.multicaRepoPath
      },
      descriptionPath: relative(this.root, descriptionPath),
      guardrails: this.guardrails(),
      issue: null,
      cli: null
    };

    if (!dryRun) {
      const started = Date.now();
      const result = spawnSync(this.config.multicaBin, args, {
        cwd: fs.existsSync(this.config.multicaRepoPath) ? this.config.multicaRepoPath : this.root,
        encoding: 'utf8',
        timeout: this.config.cliTimeoutMs,
        maxBuffer: 1024 * 1024,
        env: {
          ...process.env,
          MULTICA_SERVER_URL: this.config.multicaServerUrl,
          MULTICA_APP_URL: this.config.multicaAppUrl
        }
      });
      record.cli = redact({
        status: result.status,
        signal: result.signal,
        error: result.error ? String(result.error.message || result.error) : null,
        stdout: String(result.stdout || '').slice(0, 4000),
        stderr: String(result.stderr || '').slice(0, 4000),
        costMs: Date.now() - started
      });
      if (result.status !== 0 || result.error) {
        record.ok = false;
        record.error = record.cli.error || record.cli.stderr || 'multica issue create failed';
      } else {
        record.issue = readJsonFromText(result.stdout);
        this.setIssueMetadata(record.issue?.id || record.issue?.identifier, {
          aegisflow_trace_id: traceId,
          aegisflow_bridge: 'true',
          aegisflow_writeback: '/api/personal-os/multica/bridge/completion'
        });
      }
    }

    const recordPath = path.join(this.issueDir, `${traceId}.json`);
    writeJson(recordPath, record);
    this.logger.log({
      op: 'issue_handoff',
      status: record.ok ? 'ok' : 'error',
      decision: dryRun ? 'record_dry_run_handoff' : 'create_multica_issue',
      reason: 'AegisFlow keeps acceptance ownership while Multica owns execution',
      extra: { traceId, dryRun, recordPath: relative(this.root, recordPath) }
    });
    this.updateDashboard();
    return { ...record, recordPath: relative(this.root, recordPath) };
  }

  setIssueMetadata(issueRef, metadata) {
    if (!issueRef) return [];
    const results = [];
    for (const [key, value] of Object.entries(metadata || {})) {
      const result = spawnSync(this.config.multicaBin, [
        'issue', 'metadata', 'set', String(issueRef),
        '--key', key,
        '--value', String(value),
        '--type', 'string',
        '--output', 'json'
      ], {
        cwd: fs.existsSync(this.config.multicaRepoPath) ? this.config.multicaRepoPath : this.root,
        encoding: 'utf8',
        timeout: this.config.cliTimeoutMs,
        maxBuffer: 1024 * 512,
        env: {
          ...process.env,
          MULTICA_SERVER_URL: this.config.multicaServerUrl,
          MULTICA_APP_URL: this.config.multicaAppUrl
        }
      });
      results.push(redact({
        key,
        status: result.status,
        error: result.error ? String(result.error.message || result.error) : null,
        stderr: String(result.stderr || '').slice(0, 800)
      }));
    }
    return results;
  }

  recordCompletion(input = {}) {
    const traceId = safeId(input.traceId || input.aegisflowTraceId || `af-multica-${crypto.randomUUID()}`);
    const issueId = safeId(input.issueId || input.issueIdentifier || input.issue || 'unknown-issue');
    const status = String(input.status || input.result || 'done').toLowerCase();
    const acceptance = Array.isArray(input.acceptance) ? input.acceptance : [];
    const artifacts = Array.isArray(input.artifacts) ? input.artifacts : [];
    const completion = {
      ok: true,
      type: 'multica_completion_writeback',
      traceId,
      issueId,
      issueIdentifier: input.issueIdentifier || null,
      source: input.source || 'multica',
      status,
      summary: String(input.summary || input.message || '').slice(0, 4000),
      acceptance,
      artifacts,
      guardrails: this.guardrails(),
      receivedAt: nowIso()
    };

    const completionPath = path.join(this.completionDir, `${traceId}-${issueId}.json`);
    writeJson(completionPath, completion);
    const reportPath = this.writeAcceptanceReport(completion);
    completion.completionPath = relative(this.root, completionPath);
    completion.acceptanceReportPath = relative(this.root, reportPath);
    writeJson(completionPath, completion);

    this.logger.log({
      op: 'completion_writeback',
      status: /fail|block|cancel/.test(status) ? 'warn' : 'ok',
      decision: 'write_acceptance_artifact_and_dashboard_state',
      reason: 'Multica completion evidence must be traceable inside AegisFlow',
      extra: { traceId, issueId, reportPath: completion.acceptanceReportPath }
    });
    this.updateDashboard();
    return completion;
  }

  writeAcceptanceReport(completion) {
    const date = new Date().toISOString().slice(0, 10);
    const reportPath = path.join(this.acceptanceDir, `multica-bridge-${date}-${safeId(completion.traceId)}.md`);
    const acceptanceLines = completion.acceptance.length
      ? completion.acceptance.map((item) => {
        if (typeof item === 'string') return `- ${item}`;
        return `- ${item.command || item.name || 'acceptance'}: ${item.passed === false || item.status === 'failed' ? 'FAIL' : 'PASS'}${item.artifact ? ` (${item.artifact})` : ''}`;
      })
      : ['- No acceptance commands supplied by Multica completion payload.'];
    const artifactLines = completion.artifacts.length
      ? completion.artifacts.map((item) => {
        if (typeof item === 'string') return `- ${item}`;
        return `- ${item.label || item.path || item.url || 'artifact'}${item.path ? `: ${item.path}` : ''}${item.url ? `: ${item.url}` : ''}`;
      })
      : ['- No external artifact references supplied.'];
    const md = [
      '# Multica Bridge Acceptance Report',
      '',
      `- Trace ID: ${completion.traceId}`,
      `- Multica Issue: ${completion.issueIdentifier || completion.issueId}`,
      `- Status: ${completion.status}`,
      `- Received At: ${completion.receivedAt}`,
      `- Publish: false`,
      '',
      '## Summary',
      '',
      completion.summary || 'No summary supplied.',
      '',
      '## Acceptance Evidence',
      '',
      ...acceptanceLines,
      '',
      '## Artifacts',
      '',
      ...artifactLines,
      '',
      '## Guardrails',
      '',
      '- Direct push to main: blocked',
      '- Production deploy by agent: blocked',
      '- Public publish: requires human approval',
      ''
    ].join('\n');
    fs.writeFileSync(reportPath, md, 'utf8');
    return reportPath;
  }

  listRecords(dir, limit = 8) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => {
        const filePath = path.join(dir, name);
        const record = readJson(filePath, null);
        if (!record) return null;
        const stat = fs.statSync(filePath);
        return { ...record, recordPath: relative(this.root, filePath), updatedAt: stat.mtime.toISOString() };
      })
      .filter(Boolean)
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
      .slice(0, limit);
  }

  updateDashboard() {
    const issues = this.listRecords(this.issueDir, 50);
    const completions = this.listRecords(this.completionDir, 50);
    const accepted = completions.filter((item) => !/fail|block|cancel/.test(String(item.status || ''))).length;
    const failed = completions.length - accepted;
    const payload = {
      ok: true,
      updatedAt: nowIso(),
      mode: this.config.dryRunDefault ? 'dry-run-by-default' : 'live-cli',
      counts: {
        issued: issues.length,
        completions: completions.length,
        accepted,
        failed
      },
      latestIssues: issues.slice(0, 8).map((item) => ({
        traceId: item.traceId,
        title: item.title,
        dryRun: item.dryRun,
        ok: item.ok,
        issueIdentifier: item.issue?.identifier || item.issue?.id || null,
        recordPath: item.recordPath,
        updatedAt: item.updatedAt
      })),
      latestCompletions: completions.slice(0, 8).map((item) => ({
        traceId: item.traceId,
        issueId: item.issueIdentifier || item.issueId,
        status: item.status,
        summary: String(item.summary || '').slice(0, 240),
        acceptanceReportPath: item.acceptanceReportPath,
        updatedAt: item.updatedAt
      })),
      guardrails: this.guardrails()
    };
    writeJson(this.dashboardPath, payload);
    return payload;
  }

  dashboard() {
    const current = readJson(this.dashboardPath, null);
    if (!current) return this.updateDashboard();
    return {
      ...this.updateDashboard(),
      p0: {
        multicaRepoExists: fs.existsSync(path.resolve(this.config.multicaRepoPath)),
        personalOsRepoExists: fs.existsSync(path.resolve(this.config.personalOsRepoPath || this.root))
      }
    };
  }
}

function readJsonFromText(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (_) {
    const start = raw.lastIndexOf('{');
    if (start >= 0) {
      try {
        return JSON.parse(raw.slice(start));
      } catch (_) {
        return null;
      }
    }
  }
  return null;
}

module.exports = {
  MulticaBridge
};
