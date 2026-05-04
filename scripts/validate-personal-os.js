const fs = require('fs');
const path = require('path');
const Ajv = require('ajv/dist/2020');
const addFormats = require('ajv-formats');
const YAML = require('yaml');

const ROOT = path.resolve(__dirname, '..');
const args = new Set(process.argv.slice(2));

const checks = {
  contracts: !args.size || args.has('--contracts'),
  policies: !args.size || args.has('--policies'),
  compose: !args.size || args.has('--compose'),
  wiki: !args.size || args.has('--wiki')
};

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));
}

function readYaml(relativePath) {
  return YAML.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));
}

function requireFile(relativePath) {
  const absolutePath = path.join(ROOT, relativePath);
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Missing required file: ${relativePath}`);
  }
  return absolutePath;
}

function createAjv() {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  return ajv;
}

function validateJsonExample(ajv, schemaPath, examplePath) {
  const schema = readJson(schemaPath);
  const example = readJson(examplePath);
  const validate = ajv.compile(schema);
  if (!validate(example)) {
    const details = ajv.errorsText(validate.errors, { separator: '\n' });
    throw new Error(`${examplePath} failed ${schemaPath}\n${details}`);
  }
  console.log(`ok contracts ${examplePath}`);
}

function validateContracts() {
  const ajv = createAjv();
  validateJsonExample(
    ajv,
    'contracts/schemas/search_request.schema.json',
    'examples/personal-os/contracts/search_request.example.json'
  );
  validateJsonExample(
    ajv,
    'contracts/schemas/taskspec.schema.json',
    'examples/personal-os/contracts/taskspec.example.json'
  );
  requireFile('contracts/schemas/raw_source.schema.json');
  requireFile('contracts/schemas/wiki_page.schema.json');
  requireFile('contracts/schemas/daily_lesson.schema.json');
  requireFile('schemas/product-loop/raw_event.schema.json');
  requireFile('schemas/product-loop/normalized_event.schema.json');
  requireFile('schemas/product-loop/daily_state.schema.json');
  requireFile('schemas/product-loop/recommendation.schema.json');
  requireFile('schemas/product-loop/feedback.schema.json');
  requireFile('schemas/product-loop/weekly_report.schema.json');
  requireFile('schemas/teamops/task_card.schema.json');
  requireFile('schemas/teamops/risk_report.schema.json');
  requireFile('packages/botops-contracts/BotInboxEvent.schema.json');
  requireFile('packages/botops-contracts/BotExtractedItem.schema.json');
  requireFile('packages/botops-contracts/BotCommand.schema.json');
  requireFile('packages/botops-contracts/ConsensusJob.schema.json');
  requireFile('packages/botops-contracts/TrendItem.schema.json');
  requireFile('packages/feynman-publishing/index.js');
  requireFile('scripts/feynman/generate-output-task.js');
  requireFile('scripts/feynman/create-feynman-draft.js');
  requireFile('scripts/feynman/scan-sensitive-content.js');
  requireFile('scripts/publish/sync-publishable-notes.js');
  requireFile('scripts/publish/build-public-site.js');
}

function validatePolicies() {
  const policyFiles = [
    'policies/collection_policy.yaml',
    'policies/memory_policy.yaml',
    'policies/personal_policy.yaml',
    'policies/privacy_policy.yaml',
    'policies/retrieval_policy.yaml',
    'policies/sandbox_policy.yaml',
    'policies/teamops_policy.yaml',
    'policies/publishing_policy.yaml',
    'policies/botops_policy.yaml',
    'policies/consensus_policy.yaml',
    'policies/channel_policy.yaml',
    'policies/no_fallback_policy.yaml'
  ];

  for (const policyFile of policyFiles) {
    const parsed = readYaml(policyFile);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`${policyFile} must parse to a YAML object`);
    }
    console.log(`ok policies ${policyFile}`);
  }

  const personalPolicy = readYaml('policies/personal_policy.yaml');
  const sandboxPolicy = readYaml('policies/sandbox_policy.yaml');
  if (personalPolicy?.autonomy?.auto_merge !== false) {
    throw new Error('policies/personal_policy.yaml must keep autonomy.auto_merge=false');
  }
  if (!Array.isArray(sandboxPolicy?.deny) || !sandboxPolicy.deny.includes('push_to_main')) {
    throw new Error('policies/sandbox_policy.yaml must deny push_to_main');
  }
  const privacyPolicy = readYaml('policies/privacy_policy.yaml');
  const teamopsPolicy = readYaml('policies/teamops_policy.yaml');
  const publishingPolicy = readYaml('policies/publishing_policy.yaml');
  if (privacyPolicy?.default_publish !== false) {
    throw new Error('policies/privacy_policy.yaml must keep default_publish=false');
  }
  if (!Array.isArray(teamopsPolicy?.risk_detection?.forbidden_labels) || !teamopsPolicy.risk_detection.forbidden_labels.includes('不靠谱')) {
    throw new Error('policies/teamops_policy.yaml must define forbidden personality labels');
  }
  if (publishingPolicy?.publishing?.default_publish !== false || publishingPolicy?.publishing?.require_sensitivity_public !== true) {
    throw new Error('policies/publishing_policy.yaml must keep public publishing gated');
  }
}

function validateCompose() {
  const compose = readYaml('infra/docker/docker-compose.personal-os.yml');
  const requiredServices = ['postgres', 'redis', 'meilisearch', 'openviking', 'api', 'worker-knowledge'];
  for (const serviceName of requiredServices) {
    if (!compose?.services?.[serviceName]) {
      throw new Error(`infra/docker/docker-compose.personal-os.yml missing service: ${serviceName}`);
    }
  }
  console.log('ok compose infra/docker/docker-compose.personal-os.yml');
}

function validateWikiExample() {
  const wikiPath = 'examples/personal-os/contracts/wiki_page.example.md';
  const raw = fs.readFileSync(path.join(ROOT, wikiPath), 'utf8');
  const match = raw.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) {
    throw new Error(`${wikiPath} must include YAML frontmatter`);
  }
  const frontmatter = YAML.parse(match[1]);
  for (const key of ['title', 'page_type', 'status', 'tags', 'source_refs']) {
    if (!(key in frontmatter)) {
      throw new Error(`${wikiPath} frontmatter missing ${key}`);
    }
  }
  const ajv = createAjv();
  const validate = ajv.compile(readJson('contracts/schemas/wiki_page.schema.json'));
  const page = {
    ...frontmatter,
    body: raw.replace(/^---\n[\s\S]*?\n---\n?/, '').trim()
  };
  if (!validate(page)) {
    const details = ajv.errorsText(validate.errors, { separator: '\n' });
    throw new Error(`${wikiPath} failed contracts/schemas/wiki_page.schema.json\n${details}`);
  }
  console.log(`ok wiki ${wikiPath}`);
}

try {
  if (checks.contracts) validateContracts();
  if (checks.policies) validatePolicies();
  if (checks.compose) validateCompose();
  if (checks.wiki) validateWikiExample();
  console.log('personal-os validation passed');
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
