/**
 * Schema 校验器测试
 * 运行：node test/schema-validator.test.js
 */

const { strict: assert } = require('assert');
const {
  validateTaskSpec,
  validateWikiPage,
  validateSearchRequest,
  validateDailyLesson,
  validateRawSource,
  listSchemas
} = require('../packages/schema-validator');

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

console.log('\nSchema 校验器测试\n' + '─'.repeat(40));

/* 基础加载 */
test('加载所有 5 个 schema', () => {
  const schemas = listSchemas();
  assert.equal(schemas.length, 5);
});

/* TaskSpec */
test('taskspec: 完整合法数据通过', () => {
  const r = validateTaskSpec({
    id: 'task_20250101_001',
    task_type: 'create_project',
    title: 'Test Project',
    goal: 'Create a test project',
    inputs: [{ type: 'url', value: 'https://example.com' }],
    constraints: { autonomy_level: 'L1', sandbox_required: false, max_budget_usd: 0 },
    expected_artifacts: ['readme.md'],
    status: 'created'
  });
  assert.equal(r.valid, true);
});

test('taskspec: 缺少必填字段报错', () => {
  const r = validateTaskSpec({ id: 'x', title: 'x' });
  assert.equal(r.valid, false);
  assert.ok(r.errors.length > 0);
});

test('taskspec: id 格式不符合 pattern 报错', () => {
  const r = validateTaskSpec({
    id: 'bad-id',
    task_type: 'create_project',
    title: 'T',
    goal: 'G',
    inputs: [{ type: 'url', value: 'https://x.com' }],
    constraints: { autonomy_level: 'L1', sandbox_required: false, max_budget_usd: 0 },
    expected_artifacts: ['x'],
    status: 'created'
  });
  assert.equal(r.valid, false);
});

test('taskspec: task_type 不是枚举值报错', () => {
  const r = validateTaskSpec({
    id: 'task_20250101_001',
    task_type: 'invalid_type',
    title: 'T',
    goal: 'G',
    inputs: [{ type: 'url', value: 'https://x.com' }],
    constraints: { autonomy_level: 'L1', sandbox_required: false, max_budget_usd: 0 },
    expected_artifacts: ['x'],
    status: 'created'
  });
  assert.equal(r.valid, false);
});

/* WikiPage */
test('wiki_page: 完整合法数据通过', () => {
  const r = validateWikiPage({
    title: 'Test Wiki',
    page_type: 'wiki',
    status: 'draft',
    publish: false,
    tags: ['test'],
    source_refs: ['raw_001'],
    body: 'Some content'
  });
  assert.equal(r.valid, true);
});

test('wiki_page: 缺少必填字段报错', () => {
  const r = validateWikiPage({ title: 'X' });
  assert.equal(r.valid, false);
});

/* SearchRequest */
test('search_request: 不存在的 schema 也可加载', () => {
  /* search_request 存在于 contracts 中 */
  const schemas = listSchemas();
  assert.ok(schemas.includes('search_request'));
});

/* DailyLesson */
test('daily_lesson schema 已加载', () => {
  const schemas = listSchemas();
  assert.ok(schemas.includes('daily_lesson'));
});

/* RawSource */
test('raw_source schema 已加载', () => {
  const schemas = listSchemas();
  assert.ok(schemas.includes('raw_source'));
});

/* reload */
test('reloadValidator 重新加载', () => {
  const { reloadValidator, listSchemas: ls } = require('../packages/schema-validator');
  reloadValidator();
  const schemas = ls();
  assert.equal(schemas.length, 5);
});

console.log('\n' + '─'.repeat(40));
console.log(`结果: ${passed} 通过, ${failed} 失败`);
if (failed > 0) process.exit(1);
