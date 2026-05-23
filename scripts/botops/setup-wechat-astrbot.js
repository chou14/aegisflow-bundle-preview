#!/usr/bin/env node
// §13.4 微信 AstrBot 傻瓜配置脚本
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const ROOT = path.resolve(__dirname, '../..');
const BRIDGE_DIR = path.join(ROOT, 'integrations', 'astrbot', 'personal-os-bridge');
const CONFIG_TEMPLATE = path.join(BRIDGE_DIR, 'config.example.yaml');
const CONFIG_OUTPUT = path.join(BRIDGE_DIR, 'config.yaml');

function ask(rl, question) {
  return new Promise(resolve => {
    rl.question(question, answer => resolve(String(answer || '').trim()));
  });
}

async function main() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  console.log('=== AegisFlow × AstrBot 微信桥配置向导 ===\n');

  // §13.4 Step 1: 检查 AstrBot 是否存在
  const astrbotExists = fs.existsSync(path.join(ROOT, 'integrations', 'astrbot'));
  console.log(`[1/8] AstrBot bridge 目录: ${astrbotExists ? '✅ 已存在' : '⚠️ 未找到，将继续生成配置'}`);

  // §13.4 Step 2: 生成配置
  if (!fs.existsSync(CONFIG_TEMPLATE)) {
    console.log('❌ 缺少 config.example.yaml 模板，请先确认 integrations/astrbot/personal-os-bridge/ 目录完整。');
    rl.close();
    process.exit(1);
  }
  let template = fs.readFileSync(CONFIG_TEMPLATE, 'utf8');

  // §13.4 Step 3: AegisFlow baseUrl
  const baseUrl = await ask(rl, '[3/8] AegisFlow 服务地址 (例: https://app.example.com): ');
  template = template.replace(/baseUrl:\s*["']?.*["']?/i, `baseUrl: "${baseUrl || 'https://localhost:3000'}"`);

  // §13.4 Step 4: Bot token
  const botToken = await ask(rl, '[4/8] AegisFlow Bot Token: ');
  if (botToken) {
    template = template.replace(/token:\s*["']?.*["']?/i, `token: "${botToken}"`);
  }

  // §13.4 Step 5: 允许的微信群名
  const groups = await ask(rl, '[5/8] 允许的微信群名 (逗号分隔，留空=禁用): ');
  const groupList = groups ? groups.split(',').map(s => s.trim()).filter(Boolean) : [];
  template = template.replace(/allowGroups:\s*\[.*?\]/s, `allowGroups: [${groupList.map(g => `"${g}"`).join(', ')}]`);

  // §13.4 Step 6: auto_reply=false (强制)
  template = template.replace(/autoReply:\s*(true|false)/i, 'autoReply: false');
  console.log('[6/8] auto_reply 已强制设为 false ✅');

  // 写入配置
  fs.writeFileSync(CONFIG_OUTPUT, template);
  console.log(`[7/8] 配置已写入: ${path.relative(ROOT, CONFIG_OUTPUT)}`);

  // §13.4 Step 7: 提示扫码登录
  console.log('\n[7/8] 📱 请在 AstrBot WebUI 中扫码登录个人微信。');
  console.log('   AstrBot WebUI 地址通常为: http://<VPS_IP>:6180 或 https://bot.<domain>');
  console.log('   确保已安装 personal-os-bridge 插件并启用。');

  // §13.4 Step 8: 测试 /status 命令
  const testUrl = baseUrl ? `${baseUrl}/api/bot/command` : 'http://localhost:3000/api/bot/command';
  console.log(`\n[8/8] 🧪 测试命令: curl -X POST ${testUrl} -H "Content-Type: application/json" -d '{"command":"/status"}'`);

  rl.close();
  console.log('\n=== 配置完成 ===');
  process.exit(0);
}

main().catch(err => {
  console.error('配置失败:', err.message);
  process.exit(1);
});
