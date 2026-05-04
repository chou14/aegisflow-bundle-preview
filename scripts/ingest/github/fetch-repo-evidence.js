/**
 * GitHub 仓库证据采集模块。
 *
 * 采集轻量证据：repo metadata、README、目录树、package manifest、
 * docs/examples/workflows 摘要、LICENSE、topics、stars、最近更新时间。
 *
 * 不 clone 全仓。先用 GitHub API 采集轻量证据；如果判断值得深读，
 * 再生成 questions-for-codex.md。
 */

const crypto = require('crypto');

/**
 * 从 GitHub URL 提取 owner 和 repo。
 * 支持格式：https://github.com/owner/repo 或 https://github.com/owner/repo.git
 */
function parseRepoUrl(url) {
  const cleaned = String(url || '')
    .replace(/^https:\/\/github\.com\//, '')
    .replace(/\/$/, '')
    .replace(/\.git$/, '')
    .split('?')[0]
    .split('#')[0];
  const parts = cleaned.split('/');
  if (parts.length < 2) return null;
  return { owner: parts[0], repo: parts[1], fullName: `${parts[0]}/${parts[1]}` };
}

/**
 * 调用 GitHub API，带认证和错误处理。
 */
async function fetchGithub(apiPath, options = {}) {
  const headers = {
    'User-Agent': 'AegisFlow-Engineering-Decomposer/0.2',
    Accept: 'application/vnd.github.v3+json',
    ...options.headers
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const response = await fetch(`https://api.github.com${apiPath}`, {
    headers,
    signal: options.signal
  });

  if (response.status === 404) return null;
  if (response.status === 403) {
    const remaining = response.headers.get('x-ratelimit-remaining');
    if (remaining === '0') throw new Error('GitHub API rate limit exceeded');
    throw new Error(`GitHub API forbidden (status 403) for ${apiPath}`);
  }
  if (!response.ok) throw new Error(`GitHub API error ${response.status} for ${apiPath}`);

  const accept = String(headers.Accept || '').toLowerCase();
  if (accept.includes('.raw') || accept.includes('raw')) {
    return response.text();
  }

  return response.json();
}

/**
 * 采集 repo 基本信息。
 */
async function fetchRepoMeta(owner, repo) {
  return fetchGithub(`/repos/${owner}/${repo}`);
}

/**
 * 采集 README。
 */
async function fetchReadme(owner, repo) {
  const data = await fetchGithub(`/repos/${owner}/${repo}/readme`, {
    headers: { Accept: 'application/vnd.github.v3.raw' }
  });
  // For raw content, the API returns text directly
  if (typeof data === 'string') return data;
  // If it returned JSON with content, decode it
  if (data?.content) {
    return Buffer.from(data.content, data.encoding || 'base64').toString('utf8');
  }
  return null;
}

/**
 * 采集根目录文件列表。
 */
async function fetchRootContents(owner, repo) {
  return fetchGithub(`/repos/${owner}/${repo}/contents/`) || [];
}

/**
 * 尝试采集子目录文件列表。
 */
async function fetchDirContents(owner, repo, dirPath) {
  return fetchGithub(`/repos/${owner}/${repo}/contents/${dirPath}`) || [];
}

/**
 * 检测 package manifest 文件。
 */
function detectPackageManifest(contents) {
  const manifestFiles = [
    'package.json', 'pyproject.toml', 'go.mod', 'Cargo.toml',
    'pom.xml', 'build.gradle', 'build.gradle.kts', 'Gemfile',
    'CMakeLists.txt', 'Makefile', 'setup.py', 'setup.cfg',
    'composer.json', 'mix.exs', 'pubspec.yaml'
  ];
  return (contents || []).filter((f) => f.type === 'file' && manifestFiles.includes(f.name));
}

/**
 * 列出关键目录。
 */
function listKeyDirs(contents) {
  const keyDirs = ['src', 'packages', 'apps', 'services', 'lib', 'docs', 'examples', 'tests', 'test'];
  return (contents || []).filter((f) => f.type === 'dir' && keyDirs.includes(f.name));
}

/**
 * 采集包清单内容。
 */
async function fetchPackageManifests(owner, repo, manifests) {
  const results = {};
  for (const m of (manifests || [])) {
    try {
      const data = await fetchGithub(`/repos/${owner}/${repo}/contents/${m.name}`, {
        headers: { Accept: 'application/vnd.github.v3.raw' }
      });
      if (data) {
        // For raw, it returns text; for JSON API it returns { content }
        results[m.name] = typeof data === 'string'
          ? data.slice(0, 4000)
          : (data?.content ? Buffer.from(data.content, data.encoding || 'base64').toString('utf8').slice(0, 4000) : null);
      }
    } catch (_) {
      results[m.name] = null;
    }
  }
  return results;
}

/**
 * 采集目录摘要（文件名列表 + 子目录名列表）。
 */
async function buildDirSummary(owner, repo, dirName, maxFiles = 30) {
  try {
    const contents = await fetchDirContents(owner, repo, dirName);
    return {
      dir: dirName,
      files: (contents || []).filter((f) => f.type === 'file').slice(0, maxFiles).map((f) => f.name),
      dirs: (contents || []).filter((f) => f.type === 'dir').map((f) => f.name),
      total: (contents || []).length
    };
  } catch (_) {
    return { dir: dirName, files: [], dirs: [], total: 0, error: String(_.message || _) };
  }
}

/**
 * 采集 LICENSE。
 */
async function fetchLicense(owner, repo) {
  try {
    const data = await fetchGithub(`/repos/${owner}/${repo}/license`);
    return data?.license?.spdx_id || data?.license?.name || null;
  } catch (_) {
    return null;
  }
}

/**
 * 采集 topics。
 */
async function fetchTopics(owner, repo) {
  try {
    const data = await fetchGithub(`/repos/${owner}/${repo}/topics`, {
      headers: { Accept: 'application/vnd.github.mercy-preview+json' }
    });
    return data?.names || [];
  } catch (_) {
    return [];
  }
}

/**
 * 采集 workflows 摘要。
 */
async function fetchWorkflowsSummary(owner, repo) {
  try {
    const contents = await fetchGithub(`/repos/${owner}/${repo}/contents/.github/workflows`);
    return (contents || []).filter((f) => f.type === 'file').map((f) => f.name);
  } catch (_) {
    return [];
  }
}

/**
 * 主入口：采集完整证据包。
 *
 * @param {string} url - GitHub URL
 * @param {object} options - { signal: AbortSignal, timeoutMs: number }
 * @returns {object} 证据包
 */
async function fetchRepoEvidence(url, options = {}) {
  const parsed = parseRepoUrl(url);
  if (!parsed) {
    throw new Error(`Invalid GitHub URL: ${url}`);
  }
  const { owner, repo, fullName } = parsed;

  const evidence = {
    target: {
      type: 'github_repo',
      url: `https://github.com/${fullName}`,
      repo: fullName,
      fetched_at: new Date().toISOString()
    },
    meta: null,
    readme: null,
    root_tree: [],
    package_manifests: {},
    docs_summary: { dir: 'docs', files: [], dirs: [], total: 0 },
    examples_summary: { dir: 'examples', files: [], dirs: [], total: 0 },
    src_summary: { dir: 'src', files: [], dirs: [], total: 0 },
    workflows: [],
    license: null,
    topics: [],
    key_dirs: [],
    errors: []
  };

  try {
    // 并行采集所有信息
    const [meta, rootContents, license, topics, workflows] = await Promise.allSettled([
      fetchRepoMeta(owner, repo),
      fetchRootContents(owner, repo),
      fetchLicense(owner, repo),
      fetchTopics(owner, repo),
      fetchWorkflowsSummary(owner, repo)
    ]);

    if (meta.status === 'fulfilled' && meta.value) {
      evidence.meta = {
        full_name: meta.value.full_name,
        description: meta.value.description,
        homepage: meta.value.homepage,
        language: meta.value.language,
        stargazers_count: meta.value.stargazers_count,
        forks_count: meta.value.forks_count,
        open_issues_count: meta.value.open_issues_count,
        pushed_at: meta.value.pushed_at,
        created_at: meta.value.created_at,
        updated_at: meta.value.updated_at,
        default_branch: meta.value.default_branch,
        size: meta.value.size,
        archived: meta.value.archived,
        topics: meta.value.topics || []
      };
    } else {
      evidence.errors.push({ source: 'meta', error: String(meta.reason?.message || meta.reason) });
    }

    if (rootContents.status === 'fulfilled' && rootContents.value) {
      evidence.root_tree = (rootContents.value || []).map((f) => ({
        name: f.name,
        type: f.type,
        path: f.path,
        size: f.size
      }));
      evidence.key_dirs = listKeyDirs(rootContents.value).map((d) => d.name);

      // 检测包清单
      const manifests = detectPackageManifest(rootContents.value);
      if (manifests.length > 0) {
        evidence.package_manifests = await fetchPackageManifests(owner, repo, manifests);
      }
    } else {
      evidence.errors.push({ source: 'root_tree', error: String(rootContents.reason?.message || rootContents.reason) });
    }

    if (license.status === 'fulfilled') evidence.license = license.value;
    else evidence.errors.push({ source: 'license', error: String(license.reason?.message || license.reason) });

    if (topics.status === 'fulfilled') evidence.topics = topics.value;
    else evidence.errors.push({ source: 'topics', error: String(topics.reason?.message || topics.reason) });

    if (workflows.status === 'fulfilled') evidence.workflows = workflows.value;
    else evidence.errors.push({ source: 'workflows', error: String(workflows.reason?.message || workflows.reason) });

    // 采集 README
    try {
      evidence.readme = await fetchReadme(owner, repo);
    } catch (err) {
      evidence.errors.push({ source: 'readme', error: String(err.message || err) });
    }

    // 并行采集关键目录
    const keyDirs = evidence.key_dirs;
    const dirResults = await Promise.allSettled(
      keyDirs.map((dir) => buildDirSummary(owner, repo, dir))
    );
    for (const result of dirResults) {
      if (result.status === 'fulfilled' && result.value) {
        const summary = result.value;
        if (summary.dir === 'docs') evidence.docs_summary = summary;
        else if (summary.dir === 'examples') evidence.examples_summary = summary;
        else if (['src', 'packages', 'apps', 'services', 'lib'].includes(summary.dir)) {
          if (!evidence.src_summary || summary.dir === 'src') {
            evidence.src_summary = summary;
          }
        }
      }
    }
  } catch (error) {
    evidence.errors.push({ source: 'global', error: String(error.message || error) });
  }

  return evidence;
}

module.exports = {
  parseRepoUrl,
  fetchRepoEvidence,
  fetchRepoMeta,
  fetchReadme
};
