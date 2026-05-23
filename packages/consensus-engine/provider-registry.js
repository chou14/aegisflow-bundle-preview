const fs = require('fs');
const path = require('path');
const providerResolver = require('../model-router/provider-resolver');

function readYamlIfAvailable(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    const YAML = require('yaml');
    return YAML.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return null;
  }
}

function defaultConsensusProfile() {
  return {
    strictRequiredModels: true,
    allowPartialConsensus: false,
    participants: [
      {
        id: 'grok_product',
        profile: process.env.GROK_CONSENSUS_PROFILE || 'grok_product',
        role: '趋势/产品直觉'
      },
      {
        id: 'deepseek_engineering',
        profile: process.env.DEEPSEEK_CONSENSUS_PROFILE || 'deepseek_engineering',
        role: '代码结构和工程推理'
      },
      {
        id: 'gpt_architect',
        profile: process.env.OPENAI_CONSENSUS_PROFILE || 'gpt_architect',
        role: '架构审查和收敛'
      }
    ],
    judge: {
      id: 'gpt_architect',
      profile: process.env.OPENAI_JUDGE_PROFILE || process.env.OPENAI_CONSENSUS_PROFILE || 'gpt_architect',
      role: '架构裁判和共识收敛'
    }
  };
}

function expandEnvDefault(value) {
  const text = String(value || '').trim();
  const match = text.match(/^\$\{([A-Z0-9_]+):-([^}]+)\}$/);
  if (!match) return text;
  return process.env[match[1]] || match[2];
}

function loadConsensusPolicy(root) {
  const policyPath = path.join(root, 'policies', 'consensus_policy.yaml');
  const parsed = readYamlIfAvailable(policyPath) || {};
  const profile = parsed.consensus_profiles?.default || parsed.default || {};
  const base = defaultConsensusProfile();
  return {
    strictRequiredModels: parsed.consensus_policy?.strict_required_models ?? profile.strictRequiredModels ?? base.strictRequiredModels,
    allowPartialConsensus: parsed.consensus_policy?.allow_partial_consensus ?? profile.allowPartialConsensus ?? base.allowPartialConsensus,
    participants: Array.isArray(profile.participants) && profile.participants.length ? profile.participants : base.participants,
    judge: profile.judge || base.judge,
    policyPath: fs.existsSync(policyPath) ? path.relative(root, policyPath).replace(/\\/g, '/') : null
  };
}

function resolveParticipant(config, participant) {
  const profileName = expandEnvDefault(participant.profile || participant.id);
  const provider = providerResolver.resolveProfile(config, profileName);
  return {
    ...participant,
    profile: profileName,
    provider: provider ? {
      modelMode: provider.modelMode,
      baseUrl: provider.baseUrl,
      model: provider.model,
      profileKey: provider.profileKey,
      hasKey: provider.hasKey,
      enableThinking: provider.enableThinking,
      reasoningEffort: provider.reasoningEffort,
      apiKey: provider.apiKey
    } : null
  };
}

function resolveConsensusProfile(root, profileName = 'default') {
  if (profileName !== 'default') {
    const error = new Error(`unsupported consensus profile: ${profileName}`);
    error.code = 'CONSENSUS_PROFILE_NOT_FOUND';
    throw error;
  }
  const config = providerResolver.loadProviderConfig();
  const policy = loadConsensusPolicy(root);
  const participants = policy.participants.map((participant) => resolveParticipant(config, participant));
  const judge = resolveParticipant(config, policy.judge);
  const missing = [...participants, judge]
    .filter((item) => !item.provider || !item.provider.hasKey)
    .map((item) => ({
      id: item.id,
      profile: item.profile,
      reason: item.provider ? 'missing_api_key' : 'missing_profile'
    }));
  return {
    profileName,
    policy,
    participants,
    judge,
    missing,
    ready: missing.length === 0
  };
}

module.exports = {
  defaultConsensusProfile,
  loadConsensusPolicy,
  resolveConsensusProfile
};
