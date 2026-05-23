/**
 * 策略引擎单元测试
 * 运行：node test/policy-engine.test.js
 */

const { strict: assert } = require('assert');
const {
  checkCollectionAccess,
  checkSandboxAction,
  checkAutonomyLimits,
  assessRisk,
  retrievalSettings,
  memorySettings
} = require('../packages/policy-engine');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`  ✗ ${name}: ${err.message}`);
  }
}

console.log('\n策略引擎测试\n' + '─'.repeat(40));

/* checkCollectionAccess */
test('允许 GitHub 公开 API 访问', () => {
  const r = checkCollectionAccess('https://api.github.com/repos/test');
  assert.equal(r.allowed, true);
});

test('拒绝 bypass_login 模式', () => {
  const r = checkCollectionAccess('https://example.com/bypasslogin');
  assert.equal(r.allowed, false);
});

test('拒绝 collect_private_data_without_authorization', () => {
  const r = checkCollectionAccess('https://example.com/collectprivatedatawithoutauthorization');
  assert.equal(r.allowed, false);
});

/* checkSandboxAction */
test('允许低风险操作 create_sandbox', () => {
  const r = checkSandboxAction('create_sandbox');
  assert.equal(r.allowed, true);
  assert.equal(r.requiresApproval, false);
});

test('拒绝 push_to_main（deny 列表）', () => {
  const r = checkSandboxAction('push_to_main');
  assert.equal(r.allowed, false);
});

test('sandbox 策略中 send_external_message 需要人工审批', () => {
  const r = checkSandboxAction('send_external_message');
  assert.equal(r.allowed, true);
  assert.equal(r.requiresApproval, true);
});

test('拒绝不在 allow_domains 中的域名', () => {
  const r = checkSandboxAction('run_tests', { domain: 'evil.com' });
  assert.equal(r.allowed, false);
});

test('允许在 allow_domains 中的域名', () => {
  const r = checkSandboxAction('run_tests', { domain: 'github.com' });
  assert.equal(r.allowed, true);
});

/* checkAutonomyLimits */
test('默认限额：maxDailyCost 5 USD', () => {
  const r = checkAutonomyLimits({ action: 'create_sandbox' });
  assert.equal(r.limits.maxDailyCostUsd, 5);
});

test('超过日限额需要审批', () => {
  const r = checkAutonomyLimits({ action: 'analyze_repo', estimatedCostUsd: 10 });
  assert.equal(r.allowed, false);
  assert.equal(r.requiresApproval, true);
});

test('auto_merge 和 auto_publish 默认 false', () => {
  const r = checkAutonomyLimits({ action: 'test' });
  assert.equal(r.limits.autoMerge, false);
  assert.equal(r.limits.autoPublish, false);
});

/* assessRisk 综合评估 */
test('assessRisk: 合法操作全通过', () => {
  const r = assessRisk({
    url: 'https://github.com/test',
    action: 'create_sandbox',
    domain: 'github.com',
    estimatedCostUsd: 1
  });
  assert.equal(r.allowed, true);
  assert.equal(r.requiresApproval, false);
});

test('assessRisk: 非法 URL 被拒', () => {
  const r = assessRisk({
    url: 'https://example.com/bypasslogin',
    action: 'create_sandbox'
  });
  assert.equal(r.allowed, false);
});

/* retrievalSettings */
test('retrievalSettings 默认 hybrid 模式', () => {
  const s = retrievalSettings();
  assert.equal(s.mode, 'hybrid');
  assert.ok(s.engines.pagefind);
  assert.ok(s.engines.meilisearch);
});

/* memorySettings */
test('memorySettings 返回完整配置', () => {
  const s = memorySettings();
  assert.equal(s.canonicalStore, 'markdown_git');
  assert.equal(s.markdown.default_status, 'draft');
  assert.equal(s.openviking.enabled, true);
});

console.log('\n' + '─'.repeat(40));
console.log(`结果: ${passed} 通过, ${failed} 失败`);
if (failed > 0) process.exit(1);
