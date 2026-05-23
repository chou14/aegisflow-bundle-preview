const fs = require('fs');
const path = require('path');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');

const SCHEMAS_DIR = path.join(__dirname, '..', '..', 'contracts', 'schemas');

let _ajv = null;

function loadValidator() {
  if (_ajv) return _ajv;

  const ajv = new Ajv({ allErrors: true, strict: false, meta: false, validateSchema: false });
  addFormats(ajv);

  const files = fs.readdirSync(SCHEMAS_DIR).filter((f) => f.endsWith('.json'));
  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(SCHEMAS_DIR, file), 'utf8'));
    /* 移除 $schema / $id 以免触发外部 meta-schema 获取 */
    const schema = { ...raw };
    delete schema.$schema;
    delete schema.$id;
    const key = file.replace('.schema.json', '');
    ajv.addSchema(schema, key);
  }

  _ajv = ajv;
  return _ajv;
}

function reloadValidator() {
  _ajv = null;
  return loadValidator();
}

/* 根据 schema 名校验数据，返回 { valid, errors } */
function validate(schemaName, data) {
  const ajv = loadValidator();
  const valid = ajv.validate(schemaName, data);
  return {
    valid,
    errors: valid ? [] : (ajv.errors || []).map((err) => ({
      path: err.instancePath || '/',
      message: err.message,
      keyword: err.keyword,
      params: err.params
    }))
  };
}

/* 具名校验函数 */
function validateTaskSpec(data) {
  return validate('taskspec', data);
}

function validateWikiPage(data) {
  return validate('wiki_page', data);
}

function validateSearchRequest(data) {
  return validate('search_request', data);
}

function validateDailyLesson(data) {
  return validate('daily_lesson', data);
}

function validateRawSource(data) {
  return validate('raw_source', data);
}

/* 列出所有已注册的 schema 名 */
function listSchemas() {
  const ajv = loadValidator();
  return Object.keys(ajv.schemas).filter((k) => !k.startsWith('http'));
}

module.exports = {
  loadValidator,
  reloadValidator,
  validate,
  validateTaskSpec,
  validateWikiPage,
  validateSearchRequest,
  validateDailyLesson,
  validateRawSource,
  listSchemas
};
