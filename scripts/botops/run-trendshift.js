#!/usr/bin/env node
/**
 * TrendShift Top10 批量拉取脚本。
 *
 * 从 trendshift.io 抓取当日 GitHub Trending Top N 项目，
 * 解析出实际 GitHub 仓库地址，送入 BotOps inbox 生成工程拆解队列项。
 *
 * 使用方式：
 *   node scripts/botops/run-trendshift.js
 *   node scripts/botops/run-trendshift.js --date 2026-05-06 --limit 10
 *   node scripts/botops/run-trendshift.js --dry-run
 */

const path = require('path');
const ROOT = path.resolve(__dirname, '../..');

const { fetchRealTrendItems } = require('../../apps/worker-botops/trend-scheduler');
const { handleInbox } = require('../../apps/worker-botops/inbox-router');

function nowIso() {
  return new Date().toISOString();
}

function todayKey() {
  return nowIso().slice(0, 10);
}

function parseArgs(argv) {
  const options = { limit: 10 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--date') options.date = argv[++i];
    else if (arg === '--limit') options.limit = Number(argv[++i]);
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--help') {
      console.log([
        'TrendShift Top10 拉取',
        '',
        'Usage: node scripts/botops/run-trendshift.js [options]',
        '',
        'Options:',
        '  --date <YYYY-MM-DD>  日期（默认当天）',
        '  --limit <N>          拉取数量（默认 10）',
        '  --dry-run            不实际拉取',
        '  --help               显示帮助'
      ].join('\n'));
      process.exit(0);
    }
  }
  return options;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const dateKey = opts.date || todayKey();
  const dryRun = opts.dryRun === true;

  if (dryRun) {
    console.log(JSON.stringify({
      ok: true,
      date: dateKey,
      dryRun: true,
      items: 0,
      withGithubUrl: 0,
      message: 'Dry-run mode: no external API calls made'
    }, null, 2));
    return;
  }

  let items;
  try {
    items = await fetchRealTrendItems('trendshift', opts.limit);
  } catch (error) {
    console.log(JSON.stringify({
      ok: false,
      date: dateKey,
      error: String(error.message || error),
      code: error.code || 'TRENDSHIFT_FETCH_FAILED'
    }, null, 2));
    process.exit(1);
    return;
  }

  // 送入 inbox → 生成队列项
  const inboxResults = [];
  for (const item of items) {
    if (!item.url || !item.url.includes('github.com')) continue;
    const result = handleInbox(ROOT, {
      platform: 'trendshift',
      channelId: 'trendshift-daily',
      messageId: item.id,
      sender: { id: 'trendshift', name: 'TrendShift' },
      raw: {
        text: `${item.title} ${item.url}`,
        timestamp: item.createdAt
      },
      extracted: {
        links: [item.url],
        commands: [],
        mentionsBot: false
      }
    });
    inboxResults.push(result);
  }

  const summary = {
    ok: true,
    date: dateKey,
    source: 'trendshift',
    items: items.length,
    withGithubUrl: items.filter((i) => i.url && i.url.includes('github.com')).length,
    inboxAccepted: inboxResults.filter((r) => r.ok).length,
    queueItemsCreated: inboxResults.reduce(
      (sum, r) => sum + (r.extractedItems || []).filter(
        (i) => i.routing === 'engineering_decomposition'
      ).length,
      0
    ),
    repos: items
      .filter((i) => i.url && i.url.includes('github.com'))
      .map((i) => ({
        rank: i.rank,
        url: i.url,
        title: i.title,
        description: (i.description || '').slice(0, 120)
      }))
  };

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.log(JSON.stringify({
    ok: false,
    error: String(error.message || error),
    code: error.code || 'UNEXPECTED_ERROR'
  }, null, 2));
  process.exit(1);
});
