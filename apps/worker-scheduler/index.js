// §14 定时任务 Scheduler Worker — Docker 容器入口
// 任务书 §14 每日7项：healthcheck / daily-reading / founder-learning / trends / integration / feynman / backup
const { execSync } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const CHECK_INTERVAL_MS = 60_000; // 每分钟检查

const tasks = [
  { at: '08:30', name: 'healthcheck',   run: () => execSync('node scripts/daily-reading/healthcheck-snapshot.js', { cwd: ROOT, timeout: 30000 }) },
  { at: '09:00', name: 'daily-reading',  run: () => execSync('node scripts/daily-reading/run-daily-reading.js --dry-run-feishu', { cwd: ROOT, timeout: 120000 }) },
  { at: '10:00', name: 'founder-learning', run: () => { try { execSync('node scripts/personal-os/founder-learning-today.js', { cwd: ROOT, timeout: 120000 }); } catch (_) {} } },
  { at: '11:00', name: 'twitter-1',      run: () => { try { execSync('node scripts/botops/run-twitter.js', { cwd: ROOT, timeout: 120000 }); } catch (_) {} } },
  { at: '13:30', name: 'trends',         run: () => { try { execSync('node scripts/botops/run-trendshift.js', { cwd: ROOT, timeout: 120000 }); } catch (_) {} } },
  { at: '15:00', name: 'twitter-2',      run: () => { try { execSync('node scripts/botops/run-twitter.js', { cwd: ROOT, timeout: 120000 }); } catch (_) {} } },
  { at: '18:30', name: 'integration',    run: () => { try { execSync('node scripts/knowledge-integration/run.js', { cwd: ROOT, timeout: 60000 }); } catch (_) {} } },
  { at: '21:30', name: 'feynman',        run: () => { try { execSync('node scripts/publish/build-public-site.js', { cwd: ROOT, timeout: 60000 }); } catch (_) {} } },
  { at: '23:00', name: 'backup',         run: () => { try { execSync('bash deploy/vps/scripts/backup.sh', { cwd: ROOT, timeout: 120000 }); } catch (_) {} } }
];

const lastRun = new Map();

function hhmm() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function check() {
  const now = hhmm();
  for (const task of tasks) {
    if (task.at === now) {
      const last = lastRun.get(task.name);
      const today = new Date().toISOString().slice(0, 10);
      if (last === today) continue; // 当天已执行
      lastRun.set(task.name, today);
      console.log(`[scheduler] ${now} starting: ${task.name}`);
      try {
        task.run();
        console.log(`[scheduler] ${now} done: ${task.name}`);
      } catch (err) {
        console.error(`[scheduler] ${now} failed: ${task.name} — ${err.message}`);
      }
    }
  }
}

console.log('[scheduler] started, tasks:', tasks.map(t => `${t.at} ${t.name}`).join(', '));
console.log('[scheduler] check interval:', CHECK_INTERVAL_MS / 1000, 's');
console.log('[scheduler] current time:', hhmm());

// 首次立即检查（如果刚好是正点）
check();
setInterval(check, CHECK_INTERVAL_MS);
