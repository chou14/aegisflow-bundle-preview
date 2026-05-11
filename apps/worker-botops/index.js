const inboxRouter = require('./inbox-router');
const { botStatus } = require('./bot-status-reporter');
const { runTrend, fetchRealTrendItems } = require('./trend-scheduler');
const { consumeQueue, processItem } = require('./queue-worker');
const { pushToOutbox, pushWorkerResults, pushDecompositionSummary, pushCachedDecomposition, pushDiagramCard, recoverOutboxDelivery } = require('./outbox-pusher');
const messageExtractor = require('./message-extractor');
const commandRouter = require('./command-router');
const xDailyAdapter = require('./x-daily-adapter');

module.exports = {
  ...inboxRouter,
  botStatus,
  runTrend,
  fetchRealTrendItems,
  consumeQueue,
  processItem,
  pushToOutbox,
  pushWorkerResults,
  pushDecompositionSummary,
  pushCachedDecomposition,
  pushDiagramCard,
  recoverOutboxDelivery,
  messageExtractor,
  commandRouter,
  xDailyAdapter
};
