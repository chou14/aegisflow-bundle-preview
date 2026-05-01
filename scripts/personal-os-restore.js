const { PersonalOsRuntime } = require('../packages/personal-os-runtime');

const backupPath = process.argv[2];
const apply = process.argv.includes('--apply');

if (!backupPath) {
  console.error('Usage: node scripts/personal-os-restore.js <backup.zip> [--apply]');
  process.exit(1);
}

const runtime = new PersonalOsRuntime({ root: process.cwd() });
const result = runtime.restoreBackup(backupPath, { apply });
console.log(JSON.stringify(result, null, 2));
