/**
 * Sidecar Manager 测试
 * 运行：node test/sidecar-manager.test.js
 */

const { strict: assert } = require('assert');
const { SidecarManager, SIDECAR_DEFS } = require('../packages/sidecar-manager');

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

console.log('\nSidecar Manager 测试\n' + '─'.repeat(40));

/* 定义检查 */
test('SIDECAR_DEFS 包含 5 个 sidecar', () => {
  const keys = Object.keys(SIDECAR_DEFS);
  assert.ok(keys.includes('aionui-modkit'));
  assert.ok(keys.includes('claude-mem-bridge'));
  assert.ok(keys.includes('cherry-studio'));
  assert.ok(keys.includes('generic-agent-bridge'));
  assert.ok(keys.includes('hermes-runbook'));
});

/* status */
test('status 返回所有 sidecar 状态', () => {
  const sm = new SidecarManager();
  const status = sm.status();
  assert.ok(status['aionui-modkit']);
  assert.equal(status['aionui-modkit'].label, 'AionUi Modkit');
  assert.equal(status['aionui-modkit'].embedded, true);
});

test('各 sidecar 有正确的 mode 属性', () => {
  const sm = new SidecarManager();
  const status = sm.status();
  assert.equal(status['aionui-modkit'].embedded, true);  /* static mode */
  assert.equal(status['cherry-studio'].embedded, false);  /* external-optional mode */
});

/* processRunning 初始为 false */
test('初始状态所有 sidecar processRunning 为 false', () => {
  const sm = new SidecarManager();
  const status = sm.status();
  for (const key of Object.keys(status)) {
    assert.equal(status[key].processRunning, false, `${key} should not be running`);
  }
});

/* start 静态 sidecar */
test('start 静态 sidecar 返回 running:false 不启动进程', () => {
  const sm = new SidecarManager();
  const result = sm.start('aionui-modkit');
  assert.equal(result.running, false);
  assert.ok(result.note.includes('static'));
});

/* start 不存在的 sidecar 抛错 */
test('start 未知 sidecar 抛错', () => {
  const sm = new SidecarManager();
  assert.throws(() => sm.start('nonexistent'), /unknown sidecar/);
});

/* stop 无进程的 sidecar */
test('stop 无进程 sidecar 正常返回', () => {
  const sm = new SidecarManager();
  const result = sm.stop('aionui-modkit');
  assert.equal(result.running, false);
});

/* stopAll */
test('stopAll 返回空数组（无运行中进程）', () => {
  const sm = new SidecarManager();
  const results = sm.stopAll();
  assert.ok(Array.isArray(results));
});

/* 事件触发 */
test('start 触发 sidecar.started 事件（同步验证）', () => {
  let fired = false;
  const sm = new SidecarManager();
  sm.on('sidecar.started', () => { fired = true; });
  sm.start('aionui-modkit');
  assert.equal(fired, true);
});

console.log('\n' + '─'.repeat(40));
console.log(`结果: ${passed} 通过, ${failed} 失败`);
if (failed > 0) process.exit(1);
