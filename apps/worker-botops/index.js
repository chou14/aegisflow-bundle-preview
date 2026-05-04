const inboxRouter = require('./inbox-router');
const { botStatus } = require('./bot-status-reporter');
const { runTrend } = require('./trend-scheduler');
const messageExtractor = require('./message-extractor');
const commandRouter = require('./command-router');
const xDailyAdapter = require('./x-daily-adapter');

module.exports = {
  ...inboxRouter,
  botStatus,
  runTrend,
  messageExtractor,
  commandRouter,
  xDailyAdapter
};
