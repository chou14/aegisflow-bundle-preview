const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function nowIso() {
  return new Date().toISOString();
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function sha(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function appendJsonl(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.appendFileSync(filePath, JSON.stringify(value) + '\n');
}

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return fs.readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch (_) {
        return null;
      }
    })
    .filter(Boolean);
}

function relative(root, target) {
  return path.relative(root, target).replace(/\\/g, '/');
}

class ManualLogAdapter {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
    this.id = 'manual-log';
    this.name = 'Manual Log Adapter';
    this.authMode = 'manual';
    this.logPath = path.join(this.root, 'data', 'device-adapters', 'manual-log', 'events.jsonl');
    ensureDir(path.dirname(this.logPath));
  }

  async checkAuth() {
    return {
      ok: true,
      adapterId: this.id,
      authMode: this.authMode,
      status: 'ready',
      reason: 'manual input does not require external credentials'
    };
  }

  record(input = {}) {
    const event = {
      id: input.id || `device_manual_${sha(`${JSON.stringify(input)}:${nowIso()}`).slice(0, 12)}`,
      adapterId: this.id,
      collectedAt: input.collectedAt || nowIso(),
      type: input.type || 'manual_state',
      payload: {
        date: String(input.date || input.collectedAt || nowIso()).slice(0, 10),
        mood: input.mood || '',
        energy: input.energy == null ? null : Number(input.energy),
        stress: input.stress == null ? null : Number(input.stress),
        sleepHours: input.sleepHours == null ? null : Number(input.sleepHours),
        focusMinutes: input.focusMinutes == null ? null : Number(input.focusMinutes),
        notes: String(input.notes || '')
      },
      publish: false
    };
    appendJsonl(this.logPath, event);
    return { ...event, path: relative(this.root, this.logPath) };
  }

  async fetchRawEvents(since) {
    const sinceTime = since ? new Date(since).getTime() : 0;
    return readJsonl(this.logPath).filter((event) => new Date(event.collectedAt || 0).getTime() >= sinceTime);
  }

  async normalize(raw) {
    return [{
      id: `normalized_${raw.id}`,
      rawEventId: raw.id,
      adapterId: this.id,
      date: String(raw.payload?.date || raw.collectedAt || nowIso()).slice(0, 10),
      metrics: ['energy', 'stress', 'sleepHours', 'focusMinutes']
        .filter((key) => raw.payload?.[key] != null && Number.isFinite(Number(raw.payload[key])))
        .map((key) => ({ key, value: Number(raw.payload[key]) })),
      notes: raw.payload?.notes || '',
      normalizedAt: nowIso(),
      publish: false
    }];
  }
}

class LocalWearableLogAdapter {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
    this.id = 'mock-wearable';
    this.name = 'Local Wearable Export Adapter';
    this.authMode = 'local';
    this.logPath = path.join(this.root, 'data', 'device-adapters', 'mock-wearable', 'events.jsonl');
    ensureDir(path.dirname(this.logPath));
  }

  async checkAuth() {
    return {
      ok: fs.existsSync(this.logPath),
      adapterId: this.id,
      authMode: this.authMode,
      status: fs.existsSync(this.logPath) ? 'ready' : 'waiting_for_local_export',
      reason: 'reads local wearable export JSONL only; no synthetic events are generated'
    };
  }

  async fetchRawEvents(since) {
    const sinceTime = since ? new Date(since).getTime() : 0;
    return readJsonl(this.logPath).filter((event) => new Date(event.collectedAt || event.date || 0).getTime() >= sinceTime);
  }

  async normalize(raw) {
    const payload = raw.payload || raw;
    return [{
      id: `normalized_${raw.id || sha(JSON.stringify(raw)).slice(0, 12)}`,
      rawEventId: raw.id || '',
      adapterId: this.id,
      date: String(payload.date || raw.collectedAt || nowIso()).slice(0, 10),
      metrics: ['steps', 'restingHeartRate', 'sleepHours', 'activeEnergyKcal']
        .filter((key) => payload[key] != null && Number.isFinite(Number(payload[key])))
        .map((key) => ({ key, value: Number(payload[key]) })),
      normalizedAt: nowIso(),
      publish: false
    }];
  }
}

class ExternalPlaceholderAdapter {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
    this.id = options.id;
    this.name = options.name;
    this.authMode = options.authMode || 'oauth2';
    this.requiredEnv = options.requiredEnv || '';
  }

  async checkAuth() {
    const configured = this.requiredEnv ? !!process.env[this.requiredEnv] : false;
    return {
      ok: configured,
      adapterId: this.id,
      authMode: this.authMode,
      status: configured ? 'configured' : 'not_configured',
      reason: configured
        ? `${this.requiredEnv} is configured`
        : 'connector is registered but will not emit data until credentials or a bridge are configured'
    };
  }

  async fetchRawEvents() {
    const auth = await this.checkAuth();
    if (!auth.ok) return [];
    throw new Error(`${this.id} adapter requires the provider-specific fetch implementation before use`);
  }

  async normalize(raw) {
    return [{
      id: `normalized_${raw.id || sha(JSON.stringify(raw)).slice(0, 12)}`,
      rawEventId: raw.id || '',
      adapterId: this.id,
      date: String(raw.date || raw.collectedAt || nowIso()).slice(0, 10),
      metrics: [],
      normalizedAt: nowIso(),
      publish: false
    }];
  }
}

const ADAPTER_DEFINITIONS = [
  { id: 'manual-log', name: 'Manual Log Adapter', kind: 'manual' },
  { id: 'mock-wearable', name: 'Local Wearable Export Adapter', kind: 'local' },
  { id: 'calendar-task', name: 'Calendar and Task Adapter', authMode: 'local', requiredEnv: 'CALENDAR_TASK_BRIDGE_PATH' },
  { id: 'health-connect', name: 'Android Health Connect Adapter', authMode: 'bridge', requiredEnv: 'HEALTH_CONNECT_BRIDGE_URL' },
  { id: 'apple-healthkit-bridge', name: 'Apple HealthKit Bridge Adapter', authMode: 'bridge', requiredEnv: 'APPLE_HEALTHKIT_BRIDGE_URL' },
  { id: 'oura', name: 'Oura API Adapter', authMode: 'oauth2', requiredEnv: 'OURA_ACCESS_TOKEN' },
  { id: 'garmin', name: 'Garmin Health API Adapter', authMode: 'oauth2', requiredEnv: 'GARMIN_ACCESS_TOKEN' },
  { id: 'fitbit', name: 'Fitbit Web API Adapter', authMode: 'oauth2', requiredEnv: 'FITBIT_ACCESS_TOKEN' },
  { id: 'harmonyos-terminal', name: 'HarmonyOS Terminal Adapter', authMode: 'bridge', requiredEnv: 'HARMONYOS_TERMINAL_BRIDGE_URL' },
  { id: 'android-xr-terminal', name: 'Android XR Terminal Adapter', authMode: 'bridge', requiredEnv: 'ANDROID_XR_TERMINAL_BRIDGE_URL' }
];

function createAdapter(id, options = {}) {
  if (id === 'manual-log') return new ManualLogAdapter(options);
  if (id === 'mock-wearable') return new LocalWearableLogAdapter(options);
  const definition = ADAPTER_DEFINITIONS.find((item) => item.id === id);
  if (!definition) throw new Error(`unknown device adapter: ${id}`);
  return new ExternalPlaceholderAdapter({ ...definition, ...options });
}

function listAdapters(options = {}) {
  return ADAPTER_DEFINITIONS.map((definition) => {
    const adapter = createAdapter(definition.id, options);
    return {
      id: adapter.id,
      name: adapter.name,
      authMode: adapter.authMode,
      requiredEnv: definition.requiredEnv || '',
      implemented: ['manual-log', 'mock-wearable'].includes(adapter.id),
      emitsSyntheticData: false
    };
  });
}

async function collectNormalizedEvents(options = {}) {
  const root = options.root || process.cwd();
  const since = options.since || new Date(Date.now() - 86400000).toISOString();
  const adapters = (options.adapters || ['manual-log', 'mock-wearable']).map((id) => createAdapter(id, { root }));
  const normalized = [];
  const raw = [];
  for (const adapter of adapters) {
    const events = await adapter.fetchRawEvents(since);
    raw.push(...events.map((event) => ({ ...event, adapterId: adapter.id })));
    for (const event of events) {
      normalized.push(...await adapter.normalize(event));
    }
  }
  return { raw, normalized, since, collectedAt: nowIso(), publish: false };
}

function recordManualLog(input = {}, options = {}) {
  const adapter = new ManualLogAdapter(options);
  return adapter.record(input);
}

module.exports = {
  ManualLogAdapter,
  LocalWearableLogAdapter,
  createAdapter,
  listAdapters,
  collectNormalizedEvents,
  recordManualLog
};
