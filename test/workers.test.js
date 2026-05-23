/**
 * Worker 模块集成测试
 * 运行：node test/workers.test.js
 */

const { strict: assert } = require('assert');
const path = require('path');
const fs = require('fs');

const TEST_ROOT = path.join(__dirname, '..', 'data', 'personal-os-test');
const { KnowledgeWorker } = require('../apps/worker-knowledge');
const { SandboxWorker } = require('../apps/worker-sandbox');
const { IndexerWorker } = require('../apps/worker-indexer');
const { FactoryWorker } = require('../apps/worker-factory');
const { LearningWorker } = require('../apps/worker-learning');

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

async function asyncTest(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`  ✗ ${name}: ${err.message}`);
  }
}

/* 确保测试数据目录存在 */
fs.mkdirSync(TEST_ROOT, { recursive: true });

console.log('\nWorker 模块测试\n' + '─'.repeat(40));

/* ── KnowledgeWorker ── */
console.log('\n[KnowledgeWorker]');

test('ingestSource: 从文本内容采集', () => {
  const kw = new KnowledgeWorker({ dataRoot: TEST_ROOT });
  /* 同步调用（不含 fetch） */
  kw._extract({ sourceId: 'test_001', content: '<h1>Hello World</h1><p>Test paragraph content here for testing purposes.</p>', url: 'https://example.com', title: 'Test Page' });
  /* _extract 不抛异常即为通过 */
  assert.ok(true);
});

test('_compileWiki: 生成 Markdown', () => {
  const kw = new KnowledgeWorker({ dataRoot: TEST_ROOT });
  const extracted = { title: 'Test', text: 'Some text content for the wiki page.', claims: [{ id: 'c1', claim: 'Test claim with enough length to pass filter.', confidence: 0.7 }] };
  const wiki = kw._compileWiki({
    sourceId: 'test_002',
    metadata: { uri: 'https://example.com' },
    extracted,
    tags: ['test']
  });
  assert.ok(wiki.path.endsWith('.md'));
  assert.equal(wiki.status, 'draft');
});

/* ── SandboxWorker ── */
console.log('\n[SandboxWorker]');

test('createWorkspace: 创建工作区', () => {
  const sw = new SandboxWorker({ sandboxRoot: path.join(TEST_ROOT, 'sandboxes') });
  const ws = sw.createWorkspace('test-project');
  assert.ok(ws.id.startsWith('ws_test-project_'));
  assert.equal(ws.status, 'created');
});

test('writeFile + readFile: 写入并读取', () => {
  const sw = new SandboxWorker({ sandboxRoot: path.join(TEST_ROOT, 'sandboxes') });
  const ws = sw.createWorkspace('test-rw');
  sw.writeFile(ws.id, 'test.txt', 'Hello from sandbox');
  const content = sw.readFile(ws.id, 'test.txt');
  assert.equal(content, 'Hello from sandbox');
});

test('execCommand: 执行 shell 命令', () => {
  const sw = new SandboxWorker({ sandboxRoot: path.join(TEST_ROOT, 'sandboxes') });
  const ws = sw.createWorkspace('test-exec');
  const result = sw.execCommand(ws.id, 'echo "hello"');
  assert.equal(result.success, true);
  assert.ok(result.stdout.includes('hello'));
});

test('execCommand: 失败命令返回 error', () => {
  const sw = new SandboxWorker({ sandboxRoot: path.join(TEST_ROOT, 'sandboxes') });
  const ws = sw.createWorkspace('test-fail');
  const result = sw.execCommand(ws.id, 'nonexistent_command_xyz', { shell: '/bin/bash' });
  assert.equal(result.success, false);
});

test('listFiles: 列出文件', () => {
  const sw = new SandboxWorker({ sandboxRoot: path.join(TEST_ROOT, 'sandboxes') });
  const ws = sw.createWorkspace('test-list');
  sw.writeFile(ws.id, 'a.txt', 'a');
  sw.writeFile(ws.id, 'b.txt', 'b');
  const files = sw.listFiles(ws.id);
  assert.equal(files.length, 2);
});

test('cleanupWorkspace: 清理工作区', () => {
  const sw = new SandboxWorker({ sandboxRoot: path.join(TEST_ROOT, 'sandboxes') });
  const ws = sw.createWorkspace('test-clean');
  sw.cleanupWorkspace(ws.id);
  const exists = fs.existsSync(path.join(TEST_ROOT, 'sandboxes', ws.id));
  assert.equal(exists, false);
});

test('status: 返回状态', () => {
  const sw = new SandboxWorker({ sandboxRoot: path.join(TEST_ROOT, 'sandboxes') });
  const s = sw.status();
  assert.ok(typeof s.activeWorkspaces === 'number');
});

/* ── FactoryWorker ── */
console.log('\n[FactoryWorker]');

test('createPlan: 生成 create_project 计划', () => {
  const fw = new FactoryWorker({ checkpointsRoot: path.join(TEST_ROOT, 'checkpoints') });
  const plan = fw.createPlan({
    task_type: 'create_project',
    title: 'Test',
    goal: 'Build test project'
  });
  assert.equal(plan.status, 'planned');
  assert.equal(plan.steps.length, 6);
  assert.equal(plan.steps[0].status, 'pending');
});

test('createPlan: generate_lesson 计划有人工闸门', () => {
  const fw = new FactoryWorker({ checkpointsRoot: path.join(TEST_ROOT, 'checkpoints') });
  const plan = fw.createPlan({ task_type: 'generate_lesson', title: 'Learn X', goal: 'Master X' });
  assert.ok(plan.humanGates.length > 0);
});

test('advanceStep: 推进步骤', () => {
  const fw = new FactoryWorker({ checkpointsRoot: path.join(TEST_ROOT, 'checkpoints') });
  const plan = fw.createPlan({ task_type: 'create_project', title: 'Test', goal: 'Build' });
  const updated = fw.advanceStep(plan, 0, { ok: true });
  assert.equal(updated.steps[0].status, 'completed');
  assert.equal(updated.steps[1].status, 'active');
});

test('saveCheckpoint: 保存检查点', () => {
  const fw = new FactoryWorker({ checkpointsRoot: path.join(TEST_ROOT, 'checkpoints') });
  const plan = fw.createPlan({ task_type: 'create_project', title: 'Test', goal: 'Build' });
  const cp = fw.saveCheckpoint(plan.id, 1, { state: 'after_context_bundle' });
  assert.ok(cp.step.includes('step_'));
});

/* ── LearningWorker ── */
console.log('\n[LearningWorker]');

test('importTarget: 导入学习目标', () => {
  const lw = new LearningWorker({ learningRoot: path.join(TEST_ROOT, 'learning') });
  const target = lw.importTarget({ title: 'Learn JavaScript', description: 'Master JS fundamentals', tags: ['js', 'frontend'] });
  assert.ok(target.id.startsWith('lt_'));
  assert.equal(target.status, 'active');
  assert.equal(target.masteryScore, 0);
});

test('generateLesson: 从目标生成课程', () => {
  const lw = new LearningWorker({ learningRoot: path.join(TEST_ROOT, 'learning') });
  const target = lw.importTarget({ title: 'Learn JS', description: 'Basics' });
  const lesson = lw.generateLesson({
    targetId: target.id,
    sources: [{ id: 's1', excerpt: 'JavaScript is a programming language...', text: 'JavaScript is a programming language.' }]
  });
  assert.ok(lesson.id.startsWith('ls_'));
  assert.equal(lesson.status, 'draft');
  assert.equal(lesson.masteryLevel, 'new');
});

test('submitReview: 完成复习后更新掌握度', () => {
  const lw = new LearningWorker({ learningRoot: path.join(TEST_ROOT, 'learning') });
  const target = lw.importTarget({ title: 'Learn Python', description: 'Python basics' });
  const lesson = lw.generateLesson({ targetId: target.id, sources: [{ id: 's2', excerpt: 'Python code...' }] });
  const reviewed = lw.submitReview({ lessonId: lesson.id, score: 0.9, feedback: 'Good!' });
  assert.equal(reviewed.masteryLevel, 'mastered');
  assert.equal(reviewed.reviewCount, 1);
});

test('listTargets + listLessons: 列表查询', () => {
  const lw = new LearningWorker({ learningRoot: path.join(TEST_ROOT, 'learning') });
  lw.importTarget({ title: 'T1', description: 'D1' });
  lw.importTarget({ title: 'T2', description: 'D2' });
  const targets = lw.listTargets();
  assert.ok(targets.length >= 2);
});

/* ── IndexerWorker ── */
console.log('\n[IndexerWorker]');

test('buildSearchIndex: 生成本地搜索索引', () => {
  const iw = new IndexerWorker({ indexRoot: path.join(TEST_ROOT, 'index'), contentRoot: path.join(__dirname, '..', 'knowledge-base', 'content') });
  const result = iw.buildSearchIndex();
  assert.ok(typeof result.documents === 'number');
});

/* 清理测试数据 */
try {
  fs.rmSync(TEST_ROOT, { recursive: true, force: true });
} catch (_) {}

console.log('\n' + '─'.repeat(40));
console.log(`结果: ${passed} 通过, ${failed} 失败`);
if (failed > 0) process.exit(1);
