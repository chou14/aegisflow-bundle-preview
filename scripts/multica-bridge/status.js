#!/usr/bin/env node
const { MulticaBridge } = require('../../packages/multica-bridge');

const bridge = new MulticaBridge({ root: process.cwd() });
console.log(JSON.stringify(bridge.status(), null, 2));
