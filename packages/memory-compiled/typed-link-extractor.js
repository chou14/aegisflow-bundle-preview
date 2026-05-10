// §7 gbrain P0-2: Typed Links 提取器
// 从 Markdown frontmatter 或 inline link 声明中提取结构化 typed links
// 支持 10 种 link type: uses_component, extends_concept, conflicts_with, supersedes,
//   evidence_for, implements_pattern, inspired_by, belongs_to_moc, requires_skill, feeds_project

const VALID_TYPES = new Set([
  'uses_component', 'extends_concept', 'conflicts_with',
  'supersedes', 'evidence_for', 'implements_pattern',
  'inspired_by', 'belongs_to_moc', 'requires_skill', 'feeds_project'
]);

/**
 * @param {string} content - Markdown 内容（含 frontmatter）
 * @returns {{ from: string, type: string, to: string }[]}
 */
function extractLinks(content) {
  const links = [];

  // 解析 YAML frontmatter 中的 links 数组
  const fm = extractFrontmatter(content);
  if (fm && fm.links && Array.isArray(fm.links)) {
    for (const link of fm.links) {
      if (link.type && VALID_TYPES.has(link.type) && link.from && link.to) {
        links.push({ from: link.from, type: link.type, to: link.to });
      }
    }
  }

  // 解析 inline link 声明: <!-- link: type from -> to -->
  const inline = content.matchAll(/<!--\s*link:\s*(\w+)\s+(.+?)\s*->\s*(.+?)\s*-->/g);
  for (const m of inline) {
    const type = m[1];
    if (VALID_TYPES.has(type)) {
      links.push({ from: m[2].trim(), type, to: m[3].trim() });
    }
  }

  return links;
}

function extractFrontmatter(content) {
  const m = content.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return null;
  try {
    // 简易 YAML 解析（仅支持嵌套 1 层数组）
    const obj = {};
    let currentKey = null;
    let inArray = false;
    const lines = m[1].split('\n');
    for (const line of lines) {
      if (inArray && line.match(/^\s+- /)) {
        const item = {};
        const kv = line.trim().replace(/^- /, '').split(':');
        if (kv.length >= 2) item[kv[0].trim()] = kv.slice(1).join(':').trim();
        obj[currentKey].push(item);
        continue;
      }
      inArray = false;
      const kv = line.split(':');
      if (kv.length >= 2) {
        const key = kv[0].trim();
        const val = kv.slice(1).join(':').trim();
        if (val === '') { obj[key] = []; currentKey = key; inArray = true; }
        else obj[key] = val;
      }
    }
    return obj;
  } catch { return null; }
}

module.exports = { extractLinks, VALID_TYPES };
