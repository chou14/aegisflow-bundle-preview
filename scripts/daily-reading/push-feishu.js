#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const CONFIG_PATH = path.join(ROOT, 'config', 'providers.local.json');

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function feishuConfig() {
  const config = readJson(CONFIG_PATH, {});
  return {
    enabled: process.env.FEISHU_ENABLED ? process.env.FEISHU_ENABLED === '1' : !!config.feishu?.enabled,
    webhookUrl: process.env.FEISHU_WEBHOOK_URL || config.feishu?.webhookUrl || ''
  };
}

function buildCard(summary) {
  const lines = [
    `日期: ${summary.date}`,
    `卡片: ${summary.cards}`,
    `采集: ${summary.collected}`,
    `摘要: ${summary.summaryPath}`,
    `费曼复述: ${summary.feynmanPath}`,
    '',
    ...(summary.cardPaths || []).slice(0, 8).map((item) => `- ${item}`)
  ];
  if (summary.errors?.length) {
    lines.push('', '采集告警:', ...summary.errors.map((item) => `- ${item.source}: ${item.error}`));
  }
  return {
    msg_type: 'interactive',
    card: {
      header: {
        title: {
          tag: 'plain_text',
          content: `AegisFlow Daily Reading · ${summary.date}`
        }
      },
      elements: [
        {
          tag: 'markdown',
          content: lines.join('\n').slice(0, 3800)
        }
      ]
    }
  };
}

async function pushFeishuSummary(summary, options = {}) {
  const config = feishuConfig();
  const payload = buildCard(summary);
  if (options.dryRun || !config.enabled || !config.webhookUrl) {
    return {
      ok: true,
      skipped: true,
      reason: options.dryRun ? 'dry-run' : 'feishu-disabled-or-missing-webhook',
      payload
    };
  }
  const response = await fetch(config.webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const body = await response.text();
  return {
    ok: response.ok,
    status: response.status,
    body: body.slice(0, 1000)
  };
}

if (require.main === module) {
  const summaryPath = process.argv[2];
  const dryRun = process.argv.includes('--dry-run');
  const summary = summaryPath ? readJson(path.resolve(ROOT, summaryPath), null) : null;
  if (!summary) {
    console.error('Usage: node scripts/daily-reading/push-feishu.js <summary-json> [--dry-run]');
    process.exit(1);
  }
  pushFeishuSummary(summary, { dryRun })
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}

module.exports = {
  pushFeishuSummary,
  buildCard
};

