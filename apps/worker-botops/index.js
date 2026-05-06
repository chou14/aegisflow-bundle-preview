const inboxRouter = require('./inbox-router');
const { botStatus } = require('./bot-status-reporter');
const { runTrend, fetchRealTrendItems } = require('./trend-scheduler');
const { consumeQueue } = require('./queue-worker');
const { pushToOutbox, pushWorkerResults, pushDecompositionSummary, pushDiagramCard } = require('./outbox-pusher');
const messageExtractor = require('./message-extractor');
const commandRouter = require('./command-router');
const xDailyAdapter = require('./x-daily-adapter');

module.exports = {
  ...inboxRouter,
  botStatus,
  runTrend,
  fetchRealTrendItems,
  consumeQueue,
  pushToOutbox,
  pushWorkerResults,
  pushDecompositionSummary,
  pushDiagramCard,
  messageExtractor,
  commandRouter,
  xDailyAdapter
};
