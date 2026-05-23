module.exports = {
  ingest: require('./analysis-quality-gate'),
  repoCard: require('./repo-card-gate'),
  consensus: require('./consensus-gate')
};
