/**
 * 本地仓库证据采集。
 *
 * 用于分析 /Users/... 下自己的项目。不会访问网络，不读取 .git/node_modules/runtime 大文件。
 */

const fs = require('fs');
const path = require('path');

const IGNORE_DIRS = new Set(['.git', 'node_modules', '__MACOSX', 'runtime', 'artifacts', 'dist', 'build', '.next', '.cache']);
const MANIFESTS = ['package.json', 'pyproject.toml', 'go.mod', 'Cargo.toml', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'Makefile'];
const TEXT_EXTENSIONS = new Set(['.md', '.js', '.json', '.ts', '.tsx', '.jsx', '.html', '.css', '.yaml', '.yml', '.sh', '.txt']);

function safeRead(filePath, limit = 8000) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > 1024 * 1024) return null;
    return fs.readFileSync(filePath, 'utf8').slice(0, limit);
  } catch (_) {
    return null;
  }
}

function listDir(dirPath) {
  try {
    return fs.readdirSync(dirPath, { withFileTypes: true })
      .filter((entry) => !IGNORE_DIRS.has(entry.name))
      .map((entry) => ({
        name: entry.name,
        type: entry.isDirectory() ? 'dir' : 'file',
        size: entry.isFile() ? fs.statSync(path.join(dirPath, entry.name)).size : 0
      }));
  } catch (_) {
    return [];
  }
}

function walkFiles(root, options = {}) {
  const maxFiles = options.maxFiles || 220;
  const maxDepth = options.maxDepth || 4;
  const files = [];
  function walk(current, depth) {
    if (files.length >= maxFiles || depth > maxDepth) return;
    for (const entry of listDir(current)) {
      const fullPath = path.join(current, entry.name);
      const relPath = path.relative(root, fullPath).replace(/\\/g, '/');
      if (entry.type === 'dir') {
        walk(fullPath, depth + 1);
      } else {
        files.push({ path: relPath, size: entry.size, ext: path.extname(entry.name).toLowerCase() });
      }
    }
  }
  walk(root, 0);
  return files;
}

function readSelectedFiles(root, files) {
  const candidates = files.filter((file) => {
    const base = path.basename(file.path);
    if (MANIFESTS.includes(base)) return true;
    if (/^(README|AGENTS|DESIGN|LICENSE|COMMERCIAL|PATENTS)/i.test(base)) return true;
    if (/^(server|index|app|main)\.(js|ts|mjs|cjs)$/i.test(base)) return true;
    if (/prompts\//.test(file.path)) return true;
    if (/scripts\/ingest\//.test(file.path)) return true;
    if (/packages\/.*\.(js|md|json)$/.test(file.path)) return true;
    if (/public\/personal-os\.(html|js)$/.test(file.path)) return true;
    return false;
  }).slice(0, 80);

  const result = {};
  for (const file of candidates) {
    const ext = path.extname(file.path).toLowerCase();
    if (!TEXT_EXTENSIONS.has(ext) && !MANIFESTS.includes(path.basename(file.path))) continue;
    const content = safeRead(path.join(root, file.path), 6000);
    if (content) result[file.path] = content;
  }
  return result;
}

function summarizeDir(root, dirName) {
  const dirPath = path.join(root, dirName);
  const entries = listDir(dirPath);
  return {
    dir: dirName,
    total: entries.length,
    files: entries.filter((entry) => entry.type === 'file').map((entry) => entry.name).slice(0, 40),
    dirs: entries.filter((entry) => entry.type === 'dir').map((entry) => entry.name).slice(0, 40)
  };
}

function fetchLocalRepoEvidence(repoPath) {
  const root = path.resolve(String(repoPath || ''));
  if (!root || !fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error(`本地仓库路径不可用：${repoPath}`);
  }

  const rootTree = listDir(root);
  const allFiles = walkFiles(root, { maxFiles: 280, maxDepth: 5 });
  const packageManifests = {};
  for (const file of allFiles.filter((item) => MANIFESTS.includes(path.basename(item.path)))) {
    packageManifests[file.path] = safeRead(path.join(root, file.path), 5000);
  }

  const readme = safeRead(path.join(root, 'README.md'), 8000) || safeRead(path.join(root, 'README.zh-CN.md'), 8000) || '';
  const selectedFiles = readSelectedFiles(root, allFiles);
  const packageJson = packageManifests['package.json'] ? JSON.parse(packageManifests['package.json']) : null;

  return {
    target: {
      type: 'local_repo',
      url: `file://${root}`,
      repo: path.basename(root),
      path: root,
      fetched_at: new Date().toISOString()
    },
    meta: {
      full_name: path.basename(root),
      description: packageJson?.description || 'local repository',
      language: packageJson ? 'JavaScript/Node.js' : 'unknown',
      stargazers_count: 0,
      topics: ['local', 'personal-os'],
      pushed_at: null
    },
    readme,
    root_tree: rootTree,
    all_files: allFiles.slice(0, 260),
    selected_files: selectedFiles,
    package_manifests: packageManifests,
    docs_summary: summarizeDir(root, 'docs'),
    examples_summary: summarizeDir(root, 'examples'),
    src_summary: summarizeDir(root, 'packages'),
    workflows: summarizeDir(root, '.github/workflows').files || [],
    license: safeRead(path.join(root, 'LICENSE'), 1200) ? 'see LICENSE' : null,
    topics: ['local-repo', 'deep-read'],
    errors: []
  };
}

module.exports = { fetchLocalRepoEvidence };
