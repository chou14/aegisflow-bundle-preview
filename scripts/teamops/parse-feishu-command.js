#!/usr/bin/env node
const { parseFeishuCommand } = require('../../packages/teamops');

function arg(name, fallback = '') {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const parsed = parseFeishuCommand(arg('text', process.argv.slice(2).join(' ')));
console.log(JSON.stringify({ ok: true, ...parsed }, null, 2));
