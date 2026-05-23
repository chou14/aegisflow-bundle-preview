#!/usr/bin/env node

/**
 * 生成安全导出包，默认排除本地密钥、运行日志、node_modules、.git。
 */

const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');

const ROOT = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(ROOT, '..', 'aegisflow-personal-os-engineering-clean.zip'));

const DENY_DIRS = new Set(['.git', 'node_modules', '__MACOSX', 'runtime', 'logs', '.cache', 'dist', 'build']);
const DENY_FILES = new Set(['config/providers.local.json', '.env', '.env.local']);
const DENY_SUFFIX = ['.log', '.token', '.key'];

function toPosix(p) { return p.replace(/\\/g, '/'); }

function shouldSkip(relativePath, stat) {
  const posix = toPosix(relativePath);
  const parts = posix.split('/');
  if (parts.some((part) => DENY_DIRS.has(part))) return true;
  if (DENY_FILES.has(posix)) return true;
  if (/^runtime\//.test(posix)) return true;
  if (/^artifacts\/diagrams\/(png|svg|pdf|errors)\//.test(posix)) return true;
  if (/providers\.local\.json$/.test(posix)) return true;
  if (/\.DS_Store$/.test(posix)) return true;
  if (DENY_SUFFIX.some((suffix) => posix.endsWith(suffix))) return true;
  if (stat?.isFile() && stat.size > 12 * 1024 * 1024) return true;
  return false;
}

function addDir(zip, dir, base = ROOT) {
  for (const name of fs.readdirSync(dir)) {
    const absolute = path.join(dir, name);
    const rel = path.relative(base, absolute);
    const stat = fs.statSync(absolute);
    if (shouldSkip(rel, stat)) continue;
    if (stat.isDirectory()) addDir(zip, absolute, base);
    else zip.addLocalFile(absolute, path.dirname(rel) === '.' ? '' : path.dirname(rel));
  }
}

const zip = new AdmZip();
addDir(zip, ROOT, ROOT);
zip.writeZip(out);
console.log(JSON.stringify({ ok: true, output: out }, null, 2));
