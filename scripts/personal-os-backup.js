const { PersonalOsRuntime } = require('../packages/personal-os-runtime');

const runtime = new PersonalOsRuntime({ root: process.cwd() });
const backup = runtime.createBackup();
console.log(JSON.stringify(backup, null, 2));
