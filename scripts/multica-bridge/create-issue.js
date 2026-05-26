#!/usr/bin/env node
const fs = require('fs');
const { MulticaBridge } = require('../../packages/multica-bridge');

function arg(name, fallback = '') {
  const prefix = `--${name}=`;
  const inline = process.argv.find((item) => item.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] || fallback : fallback;
}

function flag(name) {
  return process.argv.includes(`--${name}`);
}

function readPrompt() {
  const file = arg('prompt-file');
  if (file) return fs.readFileSync(file, 'utf8');
  const inline = arg('prompt') || arg('description');
  if (inline) return inline;
  try {
    const stat = fs.fstatSync(0);
    if (stat.size > 0 || !process.stdin.isTTY) return fs.readFileSync(0, 'utf8');
  } catch (_) {
    // ignore stdin probing errors
  }
  return '';
}

const acceptance = process.argv
  .filter((item) => item.startsWith('--acceptance='))
  .map((item) => item.slice('--acceptance='.length));

const contextRefs = process.argv
  .filter((item) => item.startsWith('--context-ref='))
  .map((item) => item.slice('--context-ref='.length));

const bridge = new MulticaBridge({ root: process.cwd() });

try {
  const result = bridge.createIssue({
    title: arg('title'),
    prompt: readPrompt(),
    traceId: arg('trace-id'),
    priority: arg('priority'),
    assignee: arg('assignee'),
    assigneeId: arg('assignee-id'),
    project: arg('project'),
    status: arg('status'),
    allowDuplicate: flag('allow-duplicate'),
    dryRun: flag('live') ? false : undefined,
    acceptance,
    contextRefs
  });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message || error);
  process.exit(1);
}
