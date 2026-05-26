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

function readPayload() {
  const file = arg('payload-file');
  if (file) return JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!process.stdin.isTTY) {
    const raw = fs.readFileSync(0, 'utf8').trim();
    if (raw) return JSON.parse(raw);
  }
  return {
    traceId: arg('trace-id'),
    issueId: arg('issue-id'),
    issueIdentifier: arg('issue-identifier'),
    status: arg('status', 'done'),
    summary: arg('summary')
  };
}

const bridge = new MulticaBridge({ root: process.cwd() });

try {
  const result = bridge.recordCompletion(readPayload());
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message || error);
  process.exit(1);
}
