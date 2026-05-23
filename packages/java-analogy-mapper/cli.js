/**
 * Java 类比映射 CLI。
 *
 * 使用方式：
 *   node packages/java-analogy-mapper/cli.js --concept Nacos
 *   node packages/java-analogy-mapper/cli.js --concept Docker --category devops
 *   node packages/java-analogy-mapper/cli.js --chain  打印类比链
 */

const { mapAnalogy, getAnalogyChain } = require('./index');

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--concept') opts.concept = argv[++i];
    else if (argv[i] === '--category') opts.category = argv[++i];
    else if (argv[i] === '--chain') opts.chain = true;
    else if (argv[i] === '--description') opts._desc = argv[++i];
    else if (argv[i] === '--help') {
      console.log([
        'Java 工程类比映射',
        '',
        'Usage: node packages/java-analogy-mapper/cli.js [options]',
        '',
        'Options:',
        '  --concept <名称>      要映射的概念（如 Nacos, Docker, React）',
        '  --category <分类>     标签（infra/devops/frontend/api/build）',
        '  --chain               打印 Java 工程类比链',
        '  --help                显示帮助'
      ].join('\n'));
      process.exit(0);
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));

if (opts.chain) {
  const chain = getAnalogyChain();
  console.log(JSON.stringify(chain, null, 2));
  process.exit(0);
}

if (opts.concept) {
  const card = mapAnalogy({
    concept: opts.concept,
    category: opts.category || undefined
  });
  console.log(JSON.stringify(card, null, 2));
  process.exit(0);
}

console.log(JSON.stringify({ error: 'Use --concept <name> or --chain', usage: '--help for details' }, null, 2));
