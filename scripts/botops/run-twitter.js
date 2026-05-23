#!/usr/bin/env node
/**
 * Twitter/X 采集脚本。
 *
 * 从指定 X 账户拉取近期推文，提取 GitHub URL，
 * 归一化后送入 BotOps inbox 生成工程拆解队列项。
 *
 * 使用方式：
 *   node scripts/botops/run-twitter.js
 *   node scripts/botops/run-twitter.js --accounts alice2024,some_dev
 *   node scripts/botops/run-twitter.js --limit 20 --dry-run
 *
 * Java 类比：
 *   这个脚本相当于 Spring Boot 的 CommandLineRunner，
 *   启动后执行一次批处理，然后退出。
 */

const path = require('path');
const ROOT = path.resolve(__dirname, '../..');

const { fetchRecentTweets } = require('../../apps/worker-botops/twitter-api-adapter');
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
    if (arg === '--accounts') options.accounts = String(argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (arg === '--limit') options.limit = Number(argv[++i]);
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--help') {
      console.log([
        'Twitter/X 采集脚本',
        '',
        'Usage: node scripts/botops/run-twitter.js [options]',
        '',
        'Options:',
        '  --accounts <a,b,...>  目标 X 账户（逗号分隔，不含 @）',
        '  --limit <N>           每账户最大推文数（默认 10）',
        '  --dry-run             不实际调用 API',
        '  --help                显示帮助'
      ].join('\n'));
      process.exit(0);
    }
  }
  return options;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const dateKey = todayKey();

  if (opts.dryRun) {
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

  let result;
  try {
    result = await fetchRecentTweets({
      root: ROOT,
      accounts: opts.accounts || [],
      limit: opts.limit,
      dryRun: false
    });
  } catch (error) {
    console.log(JSON.stringify({
      ok: false,
      date: dateKey,
      error: String(error.message || error),
      code: error.code || 'TWITTER_FETCH_FAILED'
    }, null, 2));
    process.exit(1);
    return;
  }

  if (!result.ok) {
    console.log(JSON.stringify({
      ok: false,
      date: dateKey,
      errors: result.errors,
      items: 0
    }, null, 2));
    process.exit(1);
    return;
  }

  // 仅把含 GitHub URL 的推文送入 inbox
  const githubItems = result.items.filter((i) => i.githubUrls.length > 0);
  const inboxResults = [];

  for (const item of githubItems) {
    const primaryUrl = item.githubUrls[0];
    const result = handleInbox(ROOT, {
      platform: 'twitter',
      channelId: 'twitter-daily',
      messageId: item.id,
      sender: { id: `@${item.username}`, name: item.username },
      raw: {
        text: `${item.text} ${primaryUrl}`,
        timestamp: item.createdAt || item.fetchedAt
      },
      extracted: {
        links: item.githubUrls,
        commands: [],
        mentionsBot: false
      }
    });
    inboxResults.push(result);
  }

  const summary = {
    ok: true,
    date: dateKey,
    source: 'twitter_api',
    tweetsFetched: result.items.length,
    withGithubUrl: githubItems.length,
    errors: result.errors,
    inboxAccepted: inboxResults.filter((r) => r.ok).length,
    queueItemsCreated: inboxResults.reduce(
      (sum, r) => sum + (r.extractedItems || []).filter(
        (i) => i.routing === 'engineering_decomposition'
      ).length,
      0
    ),
    repos: githubItems.map((i) => ({
      tweetId: i.tweetId,
      username: i.username,
      urls: i.githubUrls,
      text: (i.text || '').slice(0, 120)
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
