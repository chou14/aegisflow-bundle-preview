const state = {
  projects: [],
  sessions: [],
  events: [],
  config: {},
  integrations: {},
  selectedProjectId: null,
  selectedSessionId: null,
  currentSession: null,
  diagnosis: null
};

const roleTone = {
  lead: 'lavender',
  scopeBreaker: 'sky',
  timeAuditor: 'sand',
  runtimeTriage: 'mint',
  challenger: 'cyan',
  riskExposerPlus: 'coral',
  implementer: 'apricot',
  reviewer: 'periwinkle',
  risk: 'rose',
  memory: 'lilac',
  evolver: 'sage',
  dailyReadingCurator: 'mint'
};

const toneDot = {
  lavender: '#9a7bd7',
  sky: '#5f96de',
  sand: '#d59b48',
  mint: '#50af95',
  cyan: '#3ca6bd',
  coral: '#d97868',
  apricot: '#dc8c55',
  periwinkle: '#6f86d9',
  rose: '#d86f86',
  lilac: '#ad78c9',
  sage: '#73a66d'
};

const qs = (id) => document.getElementById(id);

const INTERVAL_PRESETS = [
  { label: '保守 10s', seconds: 10 },
  { label: '均衡 6s', seconds: 6 },
  { label: '激进 3s', seconds: 3 }
];

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineMarkdown(value) {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, '<code class="markdown-inline-code">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

function renderMarkdownTextBlock(value) {
  const lines = String(value || '').split('\n');
  let html = '';
  let paragraph = [];
  let listType = '';
  let listItems = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    html += `<p>${paragraph.join('<br />')}</p>`;
    paragraph = [];
  };
  const flushList = () => {
    if (!listItems.length) return;
    html += `<${listType}>${listItems.map((item) => `<li>${item}</li>`).join('')}</${listType}>`;
    listItems = [];
    listType = '';
  };
  const openList = (type) => {
    if (listType && listType !== type) flushList();
    listType = type;
  };

  lines.forEach((line) => {
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    const unordered = line.match(/^\s*[-*]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+\.\s+(.+)$/);
    const quote = line.match(/^>\s?(.+)$/);

    if (!line.trim()) {
      flushParagraph();
      flushList();
      return;
    }
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      html += `<h${level}>${renderInlineMarkdown(heading[2])}</h${level}>`;
      return;
    }
    if (unordered) {
      flushParagraph();
      openList('ul');
      listItems.push(renderInlineMarkdown(unordered[1]));
      return;
    }
    if (ordered) {
      flushParagraph();
      openList('ol');
      listItems.push(renderInlineMarkdown(ordered[1]));
      return;
    }
    if (quote) {
      flushParagraph();
      flushList();
      html += `<blockquote>${renderInlineMarkdown(quote[1])}</blockquote>`;
      return;
    }

    flushList();
    paragraph.push(renderInlineMarkdown(line));
  });

  flushParagraph();
  flushList();
  return html;
}

function renderMarkdown(value) {
  const text = String(value || '').replace(/\r\n/g, '\n');
  if (!text.trim()) return '';
  const fencePattern = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let html = '';
  let cursor = 0;
  let match;

  while ((match = fencePattern.exec(text)) !== null) {
    html += renderMarkdownTextBlock(text.slice(cursor, match.index));
    const lang = (match[1] || 'text').toLowerCase();
    const body = escapeHtml(match[2].replace(/\n$/u, ''));
    const isMermaid = lang === 'mermaid';
    html += `
      <div class="markdown-code-shell ${isMermaid ? 'markdown-mermaid' : ''}">
        <div class="markdown-code-title">${isMermaid ? 'Mermaid / DAG' : escapeHtml(lang)}</div>
        <pre><code>${body}</code></pre>
      </div>
    `;
    cursor = fencePattern.lastIndex;
  }
  html += renderMarkdownTextBlock(text.slice(cursor));
  return html;
}

function setMarkdownContent(node, value) {
  if (!node) return;
  node.classList.add('markdown-body');
  node.innerHTML = renderMarkdown(value || '当前还没有可展示的正文。');
}

function compactText(value, limit = 160) {
  const normalized = String(value || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return '无';
  return normalized.length > limit ? normalized.slice(0, limit - 1) + '…' : normalized;
}

function shortTimeLabel(value) {
  if (!value) return '--:--:--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toLocaleTimeString('zh-CN', { hour12: false });
}

function isSentinelSession(session) {
  return session?.roundMode === 'sentinel';
}

function totalRoundsLabel(session) {
  return isSentinelSession(session) ? '哨兵模式' : `共 ${session?.maxRounds || '-'} 轮`;
}

function roundLabel(roundNo) {
  return `第 ${roundNo} 轮`;
}

function showToast(message, tone = 'info') {
  const stack = qs('toast-stack');
  if (!stack || !message) return;
  const toast = document.createElement('div');
  toast.className = `toast ${tone}`;
  toast.textContent = String(message);
  stack.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('visible'));
  setTimeout(() => {
    toast.classList.remove('visible');
    setTimeout(() => toast.remove(), 180);
  }, 2600);
}

async function runUiAction(button, pendingLabel, successMessage, action) {
  const originalLabel = button?.textContent || '';
  if (button) {
    button.disabled = true;
    button.dataset.pending = 'true';
    if (pendingLabel) button.textContent = pendingLabel;
  }
  if (pendingLabel) showToast(pendingLabel, 'info');
  try {
    const result = await action();
    if (successMessage) showToast(successMessage, 'success');
    return result;
  } catch (error) {
    showToast(error.message || String(error), 'error');
    throw error;
  } finally {
    if (button) {
      button.disabled = false;
      delete button.dataset.pending;
      button.textContent = originalLabel;
    }
  }
}

function eventBelongsToSession(event, sessionId) {
  if (!sessionId) return true;
  const payload = event?.payload || {};
  return payload.sessionId === sessionId || payload.session?.id === sessionId;
}

function selectedSessionEvents(limit = 80) {
  const stream = state.selectedSessionId
    ? (state.events || []).filter((event) => eventBelongsToSession(event, state.selectedSessionId))
    : (state.events || []);
  return stream.slice(0, limit);
}

function selectedSessionEventsAscending(limit = 80) {
  return [...selectedSessionEvents(limit)].reverse();
}

function eventSummary(event) {
  const payload = event?.payload || {};
  switch (event.type) {
    case 'round.started':
      return `${roundLabel(payload.roundNo || '?')} 开始`;
    case 'agent.thinking':
      return `${payload.roleId || 'agent'} 正在生成本轮发言`;
    case 'turn.completed':
      return `${payload.turn?.roleLabel || payload.turn?.role || 'agent'} 完成：${compactText(payload.turn?.message, 180)}`;
    case 'round.closed':
      return `${roundLabel(payload.roundNo || '?')} 已收口，共识 ${payload.metrics?.avgConsensus ?? '-'}，分歧 ${payload.metrics?.avgDivergence ?? '-'}`;
    case 'context.requests.created':
      return `新增 ${(payload.requests || []).length} 个 context-request，下一轮会尝试补读。`;
    case 'context.requests.injected':
      return `已补读 ${(payload.resolved || []).filter((item) => item.status === 'injected').length} 个 context-request。`;
    case 'session.force_stopped':
      return `已强行停止：${payload.runnerActive ? '当前 provider 请求返回后才会完全释放 runner' : 'runner 已空闲'}`;
    case 'session.force_stop.ack':
      return `停止确认：${payload.phase || 'unknown'}${payload.roleId ? ` · ${payload.roleId}` : ''}`;
    case 'human.injected':
      return `人工介入 -> ${(payload.intervention?.targetAgent || 'all')}：${compactText(payload.intervention?.content, 140)}`;
    case 'workspace.writeback.persisted':
      return `已写回 ${(payload.written || []).length} 个会话产物`;
    case 'artifact.generated':
      return `生成 ${(payload.written || []).length} 个脚手架 / 桥接文件`;
    case 'provider.error':
      return `${payload.roleId || 'agent'} 调用失败：${compactText(payload.error, 160)}`;
    case 'provider.circuit.open':
      return `共享 URL 限流熔断：${compactText(payload.bucketKey || payload.reopenAt, 120)}`;
    default:
      return compactText(JSON.stringify(payload), 180);
  }
}

function rateLimitWarnings() {
  return state.integrations?.workbench?.rateLimitWarnings || [];
}

function rateLimitWarningForAgent(agentId) {
  return rateLimitWarnings().find((item) => (item.agentIds || []).includes(agentId)) || null;
}

function deriveFolderName(files) {
  const first = Array.isArray(files) ? files[0] : null;
  const relative = String(first?.webkitRelativePath || first?.name || '').trim();
  if (!relative) return '';
  return relative.includes('/') ? relative.split('/')[0] : relative.replace(/\.[^.]+$/u, '');
}

function currentRuntimeLogCandidates() {
  return state.currentSession?.projectSummary?.runtimeLogCandidates || [];
}

function copyTargetOptions(sourceAgentId) {
  const options = [
    '<option value="all-other">复制到全部其他 agent</option>',
    ...Object.entries(state.config.agentProfiles || {})
      .filter(([agentId]) => agentId !== sourceAgentId)
      .map(([agentId, agent]) => `<option value="${agentId}">${agent.label || agentId}</option>`)
  ];
  return options.join('');
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || response.statusText);
  }
  const type = response.headers.get('content-type') || '';
  return type.includes('application/json') ? response.json() : response.text();
}

function statusClass(status) {
  return ['closed', 'running', 'awaiting-human', 'consensus'].includes(status) ? status : 'pending';
}

function sessionDateLabel(value) {
  if (!value) return '无日期';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Invalid Date';
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
}

function renderProjects() {
  const list = qs('project-list');
  const select = qs('session-project');
  list.innerHTML = '';
  select.innerHTML = '';
  state.projects.forEach((project) => {
    const item = document.createElement('div');
    item.className = 'project-chip' + (state.selectedProjectId === project.id ? ' active' : '');
    item.innerHTML = `
      <strong>${project.name}</strong>
      <div>${project.fileCount || 0} files · ${project.sourceType}</div>
    `;
    item.onclick = () => {
      state.selectedProjectId = project.id;
      renderProjects();
      renderArtifacts();
    };
    list.appendChild(item);

    const option = document.createElement('option');
    option.value = project.id;
    option.textContent = project.name;
    if (state.selectedProjectId === project.id) option.selected = true;
    select.appendChild(option);
  });
}

function renderArtifacts() {
  const list = qs('artifact-list');
  list.innerHTML = '';
  const session = state.currentSession;
  const artifacts = session?.projectSummary?.artifacts || [];
  if (!artifacts.length) {
    list.innerHTML = '<div class="artifact-chip">还没有桥接产物或脚手架。</div>';
    return;
  }
  artifacts.slice(0, 18).forEach((artifact) => {
    const item = document.createElement('div');
    item.className = 'artifact-chip';
    item.textContent = artifact;
    list.appendChild(item);
  });
}

function renderSessions() {
  const list = qs('session-list');
  list.innerHTML = '';
  state.sessions.forEach((session) => {
    const item = document.createElement('div');
    item.className = 'room-item' + (state.selectedSessionId === session.id ? ' active' : '');
    item.innerHTML = `
      <div class="room-title-row">
        <div class="room-title">${session.topic}</div>
        <button type="button" class="delete-session-btn" data-action="delete-session" data-session-id="${session.id}" title="删除这个会话标签">删除</button>
      </div>
      <div class="room-meta">
        <span class="status-chip ${statusClass(session.status)}">${session.status}</span>
        <span>${sessionDateLabel(session.createdAt)}</span>
        <span>${roundLabel(Math.max(1, session.currentRound || 1))}</span>
      </div>
    `;
    item.onclick = async () => {
      state.selectedSessionId = session.id;
      await refreshSelectedSession();
      renderSessions();
    };
    list.appendChild(item);
  });
}

function renderRoundRail() {
  const rail = qs('round-rail');
  rail.innerHTML = '';
  const session = state.currentSession;
  if (!session) {
    rail.innerHTML = '<div class="phase-marker pending">等待会话</div>';
    return;
  }
  const totalMarkers = isSentinelSession(session)
    ? Math.max(4, session.currentRound + 2)
    : Math.max(session.maxRounds || 2, 2);
  const phaseLabels = ['开场', ...Array.from({ length: Math.max(totalMarkers - 1, 0) }, (_, index) => roundLabel(index + 2))];
  if (!isSentinelSession(session)) {
    phaseLabels.push('已收口');
  } else {
    phaseLabels.push('持续观察');
  }
  phaseLabels.forEach((label, index) => {
    const marker = document.createElement('div');
    const complete = index <= session.currentRound;
    marker.className = 'phase-marker' + (complete ? ' active' : ' pending');
    marker.textContent = `${complete ? '✓' : '·'} ${label}`;
    rail.appendChild(marker);
  });
}

function debateCardNode(turn, roundNo, phase) {
  const card = document.createElement('div');
  const tone = roleTone[turn.role] || 'purple';
  card.className = `debate-card ${tone}`;
  card.dataset.roleId = turn.role || '';
  card.dataset.roundNo = String(roundNo || '');
  card.innerHTML = `
    <div class="debate-top">
        <div class="agent-line">
          <div class="agent-name">${turn.roleLabel || turn.role}</div>
          <span class="agent-subtag">${phase || 'live'}</span>
        <span class="agent-subtag">${roundLabel(roundNo || '?')}</span>
        </div>
      <div class="score-line">
        <span class="consensus">共识 ${turn.consensusScore ?? '-'}</span>
        <span class="divergence">分歧 ${turn.divergenceScore ?? '-'}</span>
        ${turn.conceded ? '<span class="yielding">让步</span>' : ''}
      </div>
    </div>
    <div class="debate-text"></div>
    <div class="debate-foot">
      <span>${turn.providerRef || ''}${turn.proposedFiles?.length ? ` · ${turn.proposedFiles.join('，')}` : ''}</span>
      <button type="button" class="agent-log-btn" data-action="show-agent-log" data-role-id="${turn.role || ''}" data-round-no="${roundNo || ''}" title="查看这个 agent 的请求、日志和错误">?</button>
    </div>
    ${turn.contextRequests?.length ? `<div class="context-request-strip">${turn.contextRequests.map((item) => `<span>补读 ${escapeHtml(item.path || item)}</span>`).join('')}</div>` : ''}
  `;
  setMarkdownContent(card.querySelector('.debate-text'), turn.message);
  return card;
}

function renderAgentLogOverlay(data) {
  const old = document.querySelector('.agent-log-overlay');
  if (old) old.remove();
  const overlay = document.createElement('div');
  overlay.className = 'agent-log-overlay';
  const eventRows = (data.events || []).map((event) => {
    const payload = event.payload || {};
    const detail = payload.error || payload.providerRef || payload.baseUrl || payload.turn?.providerRef || '';
    return `<div class="agent-log-line">
      <strong>${escapeHtml(event.type)}</strong>
      <span>${escapeHtml(shortTimeLabel(event.createdAt))}</span>
      <div>${escapeHtml(compactText(detail || JSON.stringify(payload), 220))}</div>
    </div>`;
  }).join('');
  const turnRows = (data.turns || []).map((item) => {
    const turn = item.turn || {};
    return `<div class="agent-log-line success">
      <strong>${escapeHtml(roundLabel(item.roundNo))} 完成发言</strong>
      <span>${escapeHtml(turn.providerRef || 'unknown')}</span>
      <div>共识 ${turn.consensusScore ?? '-'} · 分歧 ${turn.divergenceScore ?? '-'} · 建议收口 ${turn.recommendsClose ? '是' : '否'}</div>
      <div>${escapeHtml(compactText(turn.message, 420))}</div>
    </div>`;
  }).join('');
  overlay.innerHTML = `
    <div class="agent-log-dialog">
      <div class="agent-log-head">
        <div>
          <div class="eyebrow">Agent Runtime Log</div>
          <h3>${escapeHtml(data.roleId)} · ${data.roundNo ? escapeHtml(roundLabel(data.roundNo)) : '全部轮次'}</h3>
        </div>
        <button type="button" class="ghost-btn compact-btn" data-action="close-agent-log">关闭</button>
      </div>
      <div class="field-hint">这里展示该 agent 的 thinking、provider request、provider error、turn completed 等事件。没有事件通常说明请求还没发出或旧事件已被恢复逻辑清掉。</div>
      <h4>请求 / 事件</h4>
      <div class="agent-log-list">${eventRows || '<div class="agent-log-line">暂无事件。</div>'}</div>
      <h4>已完成发言</h4>
      <div class="agent-log-list">${turnRows || '<div class="agent-log-line">暂无完成发言。</div>'}</div>
    </div>
  `;
  document.body.appendChild(overlay);
}

async function showAgentLog(roleId, roundNo) {
  if (!state.selectedSessionId || !roleId) return;
  const query = roundNo ? `?round=${encodeURIComponent(roundNo)}` : '';
  const data = await api(`/api/sessions/${state.selectedSessionId}/agent-logs/${encodeURIComponent(roleId)}${query}`);
  renderAgentLogOverlay(data);
}

function timelineEventNode(title, detail = '', tone = 'info') {
  const node = document.createElement('div');
  node.className = `timeline-event ${tone}`;
  node.innerHTML = `
    <div class="timeline-event-title">${escapeHtml(title)}</div>
    ${detail ? `<div class="timeline-event-detail">${escapeHtml(detail)}</div>` : ''}
  `;
  return node;
}

function renderTimelineFromClosedRounds(timeline, session) {
  session.rounds.forEach((round) => {
    round.turns.forEach((turn) => {
      timeline.appendChild(debateCardNode(turn, round.roundNo, round.phase));
    });
  });
}

function renderTimeline() {
  const timeline = qs('timeline');
  const title = qs('session-title');
  const meta = qs('session-meta');
  const note = qs('timeline-note');
  const interventionList = qs('intervention-list');
  timeline.innerHTML = '';
  interventionList.innerHTML = '';

  const session = state.currentSession;
  if (!session) {
    title.textContent = '深度辩论聊天室';
    meta.textContent = '把 AionUi、claude-mem、GenericAgent 串成真实可介入的内部工具线。';
    note.textContent = '先导入项目，再创建会话。当前系统会把会话摘要自动写进导入项目的 .aegisflow/sessions。';
    timeline.innerHTML = '<div class="meeting-start">等待会议开始</div>';
    return;
  }

  title.textContent = session.topic;
  meta.textContent = `${session.status} · 项目 ${session.project?.name || session.projectId} · 当前 ${roundLabel(Math.max(1, session.currentRound || 1))} · ${totalRoundsLabel(session)}`;
  const liveEvents = selectedSessionEventsAscending(100);
  note.textContent = liveEvents.length
    ? `实时事件 ${liveEvents.length} 条，agent 一完成就会直接冒到这里。人工介入 ${session.interventions?.length || 0} 次。`
    : `当前共 ${session.rounds.length} 轮，人工介入 ${session.interventions?.length || 0} 次。结果会自动沉淀到 .aegisflow/sessions，桥接包和脚手架继续按需导出。`;

  const meetingStart = document.createElement('div');
  meetingStart.className = 'meeting-start';
  meetingStart.textContent = '🏛 会议开始';
  timeline.appendChild(meetingStart);

  if (liveEvents.length) {
    // 先收集已完成的 (roundNo, roleId) 对，用于过滤过时的 thinking 占位行
    const completedKeys = new Set();
    liveEvents.forEach((event) => {
      if (event.type === 'turn.completed') {
        const p = event.payload || {};
        completedKeys.add(`${p.roundNo}:${(p.turn || {}).role}`);
      }
    });

    liveEvents.forEach((event) => {
      const payload = event.payload || {};
      if (event.type === 'round.started') {
        timeline.appendChild(timelineEventNode(`${roundLabel(payload.roundNo || '?')} 开始`, '团队已经进入这一轮。', 'info'));
        return;
      }
      if (event.type === 'agent.thinking') {
        if (session.status !== 'running') return;
        // 如果该角色在本轮已有 turn.completed，跳过 thinking 占位行
        if (completedKeys.has(`${payload.roundNo}:${payload.roleId}`)) return;
        const think = document.createElement('div');
        think.className = 'thinking-row';
        think.dataset.roundRole = `${payload.roundNo}:${payload.roleId}`;
        think.innerHTML = `<span class="thinking-dot" style="background:${toneDot[roleTone[payload.roleId]] || '#7e9fca'}"></span>${payload.roleId || 'agent'} 思考中...<button type="button" class="agent-log-btn inline" data-action="show-agent-log" data-role-id="${payload.roleId || ''}" data-round-no="${payload.roundNo || ''}" title="查看这个 agent 的请求、日志和错误">?</button>`;
        timeline.appendChild(think);
        return;
      }
      if (event.type === 'turn.completed') {
        timeline.appendChild(debateCardNode(payload.turn || {}, payload.roundNo, roundLabel(payload.roundNo || '?')));
        return;
      }
      if (event.type === 'human.injected') {
        timeline.appendChild(
          timelineEventNode(
            `人工介入 · ${payload.intervention?.targetAgent || 'all'}`,
            payload.intervention?.content || '',
            'accent'
          )
        );
        return;
      }
      if (event.type === 'round.closed') {
        timeline.appendChild(
          timelineEventNode(
            `${roundLabel(payload.roundNo || '?')} 已收口`,
            `共识 ${payload.metrics?.avgConsensus ?? '-'} · 分歧 ${payload.metrics?.avgDivergence ?? '-'} · closeVotes ${payload.metrics?.closeVotes ?? '-'}`,
            'success'
          )
        );
        return;
      }
      if (event.type === 'context.requests.created' || event.type === 'context.requests.injected') {
        timeline.appendChild(timelineEventNode('上下文补读', eventSummary(event), 'context'));
        return;
      }
      if (event.type === 'workspace.writeback.persisted') {
        timeline.appendChild(
          timelineEventNode('会话产物已写回', (payload.written || []).join(' · '), 'success')
        );
        return;
      }
      if (event.type === 'provider.error' || event.type === 'provider.circuit.open') {
        timeline.appendChild(timelineEventNode(event.type, eventSummary(event), 'danger'));
      }
    });
  } else {
    renderTimelineFromClosedRounds(timeline, session);
  }

  (session.interventions || []).forEach((item) => {
    const node = document.createElement('div');
    node.className = 'mini-item';
    node.innerHTML = `
      <strong>${item.targetAgent || 'all'} · ${item.kind}</strong>
      <div>${item.content}</div>
      <div>${item.applied ? '已应用' : '待应用'} · 自 ${roundLabel(item.effectiveFromRound || 1)} 生效</div>
    `;
    interventionList.appendChild(node);
  });

  (session.contextRequests || []).slice(-8).forEach((item) => {
    const node = document.createElement('div');
    node.className = 'mini-item context-request-mini';
    node.innerHTML = `
      <strong>${escapeHtml(item.status || 'pending')} · ${escapeHtml(item.path || '')}</strong>
      <div>${escapeHtml(item.reason || '等待下一轮补读')}</div>
      <div>${escapeHtml(item.requestedByLabel || item.requestedBy || 'agent')} · ${roundLabel(item.requestedRound || 1)}</div>
    `;
    interventionList.appendChild(node);
  });
}

function renderTargetAgentOptions() {
  const select = qs('target-agent');
  const current = select.value || 'all';
  const options = [
    '<option value="all">作用于全部 agent</option>',
    ...Object.entries(state.config.agentProfiles || {}).map(
      ([agentId, agent]) => `<option value="${agentId}">${agent.label || agentId}</option>`
    )
  ];
  select.innerHTML = options.join('');
  if (Array.from(select.options).some((item) => item.value === current)) {
    select.value = current;
  }
}

function runtimeTriageFields(agent) {
  const autoCandidates = currentRuntimeLogCandidates();
  const manualPaths = Array.isArray(agent.logPaths) ? agent.logPaths.join('\n') : '';
  return `
    <label class="editor-label">日志发现模式</label>
    <select data-field="logDiscoveryMode">
      <option value="auto+manual" ${agent.logDiscoveryMode === 'manual' || agent.logDiscoveryMode === 'auto' ? '' : 'selected'}>自动发现 + 手动补充</option>
      <option value="auto" ${agent.logDiscoveryMode === 'auto' ? 'selected' : ''}>仅自动发现</option>
      <option value="manual" ${agent.logDiscoveryMode === 'manual' ? 'selected' : ''}>仅手动路径</option>
    </select>
    <label class="editor-label">手动日志路径</label>
    <textarea data-field="logPaths" placeholder="每行一个相对路径，例如：logs/dev.log&#10;.next/dev/logs/next.log">${manualPaths}</textarea>
    <div class="field-hint">默认策略是自动发现优先，手动路径只负责兜底或覆盖掉找不到的日志入口。</div>
    <div class="runtime-candidate-wrap">
      <div class="editor-label">当前会话自动发现的日志候选</div>
      ${
        autoCandidates.length
          ? `<div class="runtime-chip-list">${autoCandidates.map((item) => `<span class="runtime-chip">${escapeHtml(item)}</span>`).join('')}</div>`
          : '<div class="field-hint">当前还没有可展示的日志候选。先导入项目并打开一个会话后，这里会显示系统自动发现到的运行日志入口。</div>'
      }
    </div>
  `;
}

function agentCard(agentId, agent) {
  const warning = rateLimitWarningForAgent(agentId);
  const isRuntimeTriage = agentId === 'runtimeTriage';
  return `
    <div class="editor-card${agent.enabled ? '' : ' is-disabled'}" data-agent-id="${agentId}">
      <div class="editor-top">
        <div>
          <div class="editor-name">${agent.label || agentId}</div>
          <div class="editor-meta">${agentId}</div>
        </div>
        <div class="editor-top-actions">
          ${warning ? `<span class="warning-badge">同 URL 多模型 · 60s</span>` : ''}
          <label class="agent-switch">
            <input type="checkbox" data-field="enabled" ${agent.enabled ? 'checked' : ''} />
            <span class="agent-switch-ui" aria-hidden="true"></span>
            <span class="agent-switch-text" data-role="agent-enabled-label">${agent.enabled ? '页面开启' : '页面关闭'}</span>
          </label>
        </div>
      </div>
      <label class="editor-label">任务设定</label>
      <textarea data-field="mission">${agent.mission || ''}</textarea>
      <label class="editor-label">系统说明</label>
      <textarea data-field="instructions">${agent.instructions || ''}</textarea>
      <label class="editor-label">执行模式</label>
      <select data-field="modelMode">
        <option value="openai-compatible" ${agent.modelMode === 'mock' ? '' : 'selected'}>OpenAI-Compatible</option>
        <option value="mock" ${agent.modelMode === 'mock' ? 'selected' : ''}>Mock</option>
      </select>
      <label class="editor-label">Base URL</label>
      <input data-field="baseUrl" value="${agent.baseUrl || ''}" placeholder="https://api.openai.com/v1" />
      <label class="editor-label">Model</label>
      <input data-field="model" value="${agent.model || ''}" placeholder="gpt-4.1-mini" />
      <label class="editor-label">API Key</label>
      <input type="password" autocomplete="off" data-field="apiKey" value="${agent.apiKey || ''}" placeholder="sk-..." />
      <div class="copy-row">
        <select data-field="copyTarget">${copyTargetOptions(agentId)}</select>
        <button type="button" class="ghost-btn compact-btn" data-action="copy-provider">复制 URL + Key</button>
      </div>
      <div class="field-hint">只复制 Base URL 和 API Key，不改目标 agent 的 model、prompt 和开关状态。</div>
      ${isRuntimeTriage ? runtimeTriageFields(agent) : ''}
      ${warning ? `<div class="field-hint danger">${escapeHtml(warning.note)} 当前共用 URL：${escapeHtml(warning.baseUrl)}</div>` : '<div class="field-hint">每个 agent 现在完全独立持有自己的 prompt、baseUrl、model 和 apiKey。</div>'}
    </div>
  `;
}

function syncAgentCardStates() {
  document.querySelectorAll('[data-agent-id]').forEach((card) => {
    const enabledField = card.querySelector('[data-field="enabled"]');
    const enabled = !!enabledField?.checked;
    card.classList.toggle('is-disabled', !enabled);
    const label = card.querySelector('[data-role="agent-enabled-label"]');
    if (label) {
      label.textContent = enabled ? '页面开启' : '页面关闭';
    }
  });
}

function renderEditors() {
  qs('agent-editor').innerHTML = Object.entries(state.config.agentProfiles || {})
    .map(([agentId, agent]) => agentCard(agentId, agent))
    .join('');
  renderTargetAgentOptions();
  syncAgentCardStates();
}

function renderOverview() {
  const container = qs('overview-cards');
  if (!container) return;
  const workbench = state.integrations?.workbench || {};
  const sessions = workbench.sessions || {};
  const writeback = workbench.writeback || {};
  const warnings = rateLimitWarnings();
  container.innerHTML = `
    <article class="overview-card">
      <div class="overview-kicker">会话制度</div>
      <h3>一会话绑定一导入项目</h3>
      <p>当前是 ${escapeHtml(sessions.granularity || 'one-session-to-one-imported-project')}。你可以同时给不同项目各自开会话，也可以给同一项目开多个不同议题会话。</p>
      <div class="overview-metrics">
        <span>${Number(sessions.totalProjects || 0)} 个项目</span>
        <span>${Number(sessions.totalSessions || 0)} 个会话</span>
        <span>${Number(sessions.activeRunners || 0)} 个运行中</span>
      </div>
    </article>
    <article class="overview-card accent-cyan">
      <div class="overview-kicker">写回状态</div>
      <h3>结果会写进导入项目</h3>
      <p>当前会自动写入 ${Array.isArray(writeback.artifactRoots) ? writeback.artifactRoots.map((item) => escapeHtml(item)).join(' / ') : '.aegisflow'}。这会真实影响导入项目副本，但还不会直接 patch 原业务源码。</p>
      <div class="overview-metrics">
        <span>${writeback.writesIntoImportedProject ? '已写回导入项目' : '未写回'}</span>
        <span>${writeback.directBusinessSourceMutation ? '会改业务源码' : '不直接改业务源码'}</span>
      </div>
    </article>
    <article class="overview-card accent-amber">
      <div class="overview-kicker">并发与限流</div>
      <h3>支持多会话并行</h3>
      <p>${sessions.multiSessionParallel ? '不同会话可以并行跑，不用一个结束再等下一个。' : '当前不支持并行。'} ${sessions.multiProjectParallel ? '不同项目也能分别跑。' : ''}</p>
      <div class="overview-metrics">
        <span>${warnings.length} 个 URL 风险点</span>
        <span>同 URL 多模型最少 60000ms</span>
      </div>
    </article>
  `;
}

function renderDiagnosis() {
  const panel = qs('diagnosis-panel');
  if (!panel) return;
  const diagnosis = state.diagnosis;
  if (!state.selectedSessionId) {
    panel.innerHTML = '<div class="field-hint">先选择一个会话。</div>';
    return;
  }
  if (!diagnosis) {
    panel.innerHTML = '<div class="field-hint">正在读取诊断...</div>';
    return;
  }
  const tone = diagnosis.latestError || diagnosis.timedOutLikely ? 'danger' : diagnosis.sameUrlRateLimited ? 'warning' : diagnosis.status === 'running' ? 'running' : 'idle';
  panel.innerHTML = `
    <div class="diagnosis-card ${tone}">
      <div class="diagnosis-top">
        <strong>${escapeHtml(diagnosis.status || 'unknown')}</strong>
        <span>${diagnosis.activeRunner ? 'runner active' : 'runner idle'}</span>
      </div>
      <div class="diagnosis-main">${escapeHtml(diagnosis.diagnosis || '暂无诊断。')}</div>
      <div class="diagnosis-grid">
        <span>Agent</span><strong>${escapeHtml(diagnosis.activeAgent || '-')}</strong>
        <span>Model</span><strong>${escapeHtml(diagnosis.model || diagnosis.providerRef || '-')}</strong>
        <span>URL</span><strong>${escapeHtml(diagnosis.baseUrl || '-')}</strong>
        <span>等待</span><strong>${Number(diagnosis.waitingSeconds || 0)}s / 超时 ${Number(diagnosis.requestTimeoutSeconds || 0)}s</strong>
        <span>同 URL 限流</span><strong>${diagnosis.sameUrlRateLimited ? `是，${Number(diagnosis.nextAllowedInSeconds || 0)}s` : '否'}</strong>
      </div>
      <div class="field-hint">${escapeHtml(diagnosis.recommendedAction || '')}</div>
    </div>
  `;
}

function renderIntegrations() {
  const list = qs('integration-list');
  list.innerHTML = '';
  const integrations = state.integrations || {};
  const hints = integrations.shellHints || {};
  const knowledge = integrations.knowledge || {};
  const workbench = integrations.workbench || {};
  const warnings = workbench.rateLimitWarnings || [];
  const shellCard = document.createElement('div');
  shellCard.className = 'bridge-card';
  shellCard.style.padding = '10px 12px';
  shellCard.innerHTML = `
    <strong>AionUi / Shell 能力</strong>
    <div>Hermes: ${hints.hermesSupportedByAionUiSource ? 'yes' : 'no'}</div>
    <div>Lark: ${hints.larkSupportedByAionUiSource ? 'yes' : 'no'}</div>
    <div>Slack: ${hints.slackSupportedByAionUiSource ? 'yes' : 'no'}</div>
    <div>Word/PPT/DAG: ${hints.wordPptDagAvailableByAionUiSource ? 'yes' : 'no'}</div>
  `;
  list.appendChild(shellCard);

  const knowledgeCard = document.createElement('div');
  knowledgeCard.className = 'bridge-card';
  knowledgeCard.style.padding = '10px 12px';
  knowledgeCard.innerHTML = `
    <strong>Knowledge Routing</strong>
    <div>enabled: ${knowledge.enabled ? 'yes' : 'no'}</div>
    <div>preferred: ${knowledge.preferredHost || 'n/a'}</div>
    <div>fallback: ${knowledge.fallbackHost || 'n/a'}</div>
    <div>claude-mem corpus: ${knowledge.claudeMemKnowledgeReady ? 'ready' : 'missing'}</div>
    <div>${(knowledge.roots || []).map((item) => `${item.label}: ${item.exists ? 'ready' : 'missing'}`).join(' · ') || 'no roots'}</div>
  `;
  list.appendChild(knowledgeCard);

  const writebackCard = document.createElement('div');
  writebackCard.className = 'bridge-card';
  writebackCard.style.padding = '10px 12px';
  writebackCard.innerHTML = `
    <strong>Workspace Write-Back</strong>
    <div>imported project: ${workbench.writeback?.writesIntoImportedProject ? 'yes' : 'no'}</div>
    <div>direct business files: ${workbench.writeback?.directBusinessSourceMutation ? 'yes' : 'no'}</div>
    <div>${(workbench.writeback?.artifactRoots || []).join(' · ') || 'n/a'}</div>
  `;
  list.appendChild(writebackCard);

  const sessionCard = document.createElement('div');
  sessionCard.className = 'bridge-card';
  sessionCard.style.padding = '10px 12px';
  sessionCard.innerHTML = `
    <strong>Session Parallelism</strong>
    <div>granularity: ${workbench.sessions?.granularity || 'n/a'}</div>
    <div>running now: ${Number(workbench.sessions?.activeRunners || 0)}</div>
    <div>multi-session: ${workbench.sessions?.multiSessionParallel ? 'yes' : 'no'} · multi-project: ${workbench.sessions?.multiProjectParallel ? 'yes' : 'no'}</div>
  `;
  list.appendChild(sessionCard);

  if (warnings.length) {
    const warningCard = document.createElement('div');
    warningCard.className = 'bridge-card warning-card';
    warningCard.style.padding = '10px 12px';
    warningCard.innerHTML = `
      <strong>Same URL Multi-Model Warnings</strong>
      ${warnings.map((item) => `
        <div class="warning-line rate-limit-line" data-endpoint-key="${escapeHtml(item.baseUrl)}">
          <div>${escapeHtml(item.baseUrl)}</div>
          <div>${escapeHtml((item.models || []).join(' / '))}</div>
          <div>agents: ${escapeHtml((item.agentLabels || []).join('，'))}</div>
          <div class="rate-limit-editor">
            <label class="editor-label inline-label">间隔秒数</label>
            <input
              type="number"
              min="1"
              step="1"
              data-field="sharedMinIntervalSeconds"
              value="${Math.max(1, Math.round(Number((item.configuredMinIntervalMs || item.enforcedMinIntervalMs || 60000)) / 1000))}"
            />
          </div>
          <div class="rate-limit-presets">
            ${INTERVAL_PRESETS.map((preset) => `
              <button
                type="button"
                class="ghost-btn compact-btn"
                data-action="apply-interval-preset"
                data-seconds="${preset.seconds}"
              >${preset.label}</button>
            `).join('')}
          </div>
          <div>当前执行间隔: ${Math.round(Number(item.enforcedMinIntervalMs || 0) / 1000)}s</div>
          <div class="field-hint danger">${escapeHtml(item.note)}</div>
        </div>
      `).join('')}
    `;
    list.appendChild(warningCard);
  }

  Object.entries(integrations.sidecars || {}).forEach(([key, sidecar]) => {
    const item = document.createElement('div');
    item.className = 'bridge-card';
    item.style.padding = '10px 12px';
    item.innerHTML = `
      <strong>${key}</strong>
      <div>source ${sidecar.sourceReady ? 'ready' : 'missing'}</div>
      <div>overlay ${sidecar.overlayReady ? 'ready' : 'missing'}</div>
      <div>embedded ${sidecar.embedded ? 'yes' : 'no'}</div>
      ${sidecar.fallbackCommand ? `<div>fallback ${sidecar.fallbackCommand}</div>` : ''}
      <div>${sidecar.command || ''}</div>
    `;
    list.appendChild(item);
  });
}

function renderEvents() {
  const log = qs('event-log');
  log.innerHTML = '';
  const events = state.selectedSessionId ? selectedSessionEvents(40) : (state.events || []).slice(0, 40);
  if (!events.length) {
    log.innerHTML = '<div class="event-item">当前还没有实时事件。</div>';
    return;
  }
  events.forEach((event) => {
    const row = document.createElement('div');
    row.className = 'event-item';
    row.innerHTML = `
      <div class="event-row-top">
        <span class="event-time">${shortTimeLabel(event.createdAt)}</span>
        <strong>${event.type}</strong>
      </div>
      <div>${escapeHtml(eventSummary(event))}</div>
    `;
    log.appendChild(row);
  });
}

function copyProviderSettingsFromCard(card) {
  const sourceId = card.getAttribute('data-agent-id');
  const targetValue = card.querySelector('[data-field="copyTarget"]')?.value || 'all-other';
  const baseUrl = card.querySelector('[data-field="baseUrl"]')?.value.trim();
  const apiKey = card.querySelector('[data-field="apiKey"]')?.value.trim();
  if (!baseUrl || !apiKey) {
    showToast('先在当前 agent 填好 Base URL 和 API Key，再执行复制。', 'warning');
    return;
  }

  const targets = Array.from(document.querySelectorAll('[data-agent-id]')).filter((node) => {
    const targetId = node.getAttribute('data-agent-id');
    return targetValue === 'all-other' ? targetId !== sourceId : targetId === targetValue;
  });
  if (!targets.length) {
    showToast('当前没有可复制的目标 agent。', 'warning');
    return;
  }

  targets.forEach((target) => {
    const baseUrlField = target.querySelector('[data-field="baseUrl"]');
    const apiKeyField = target.querySelector('[data-field="apiKey"]');
    if (baseUrlField) baseUrlField.value = baseUrl;
    if (apiKeyField) apiKeyField.value = apiKey;
  });
  showToast(`已把当前 URL + Key 复制到 ${targets.length} 个 agent，记得点“保存 Agent 配置”。`, 'success');
}

function collectAgentConfig() {
  const profiles = { ...(state.config.agentProfiles || {}) };
  const config = {
    ...state.config,
    rateLimits: {
      ...(state.config.rateLimits || {}),
      defaults: { ...(state.config.rateLimits?.defaults || {}) },
      endpointBuckets: { ...(state.config.rateLimits?.endpointBuckets || {}) },
      modelOverrides: { ...(state.config.rateLimits?.modelOverrides || {}) }
    }
  };
  document.querySelectorAll('[data-agent-id]').forEach((card) => {
    const agentId = card.getAttribute('data-agent-id');
    const logDiscoveryModeField = card.querySelector('[data-field="logDiscoveryMode"]');
    const logPathsField = card.querySelector('[data-field="logPaths"]');
    profiles[agentId] = {
      ...(profiles[agentId] || {}),
      enabled: card.querySelector('[data-field="enabled"]').checked,
      mission: card.querySelector('[data-field="mission"]').value.trim(),
      instructions: card.querySelector('[data-field="instructions"]').value.trim(),
      modelMode: card.querySelector('[data-field="modelMode"]').value,
      baseUrl: card.querySelector('[data-field="baseUrl"]').value.trim(),
      model: card.querySelector('[data-field="model"]').value.trim(),
      apiKey: card.querySelector('[data-field="apiKey"]').value.trim(),
      ...(logDiscoveryModeField
        ? {
            logDiscoveryMode: logDiscoveryModeField.value,
            logPaths: logPathsField.value
              .split(/\r?\n/)
              .map((item) => item.trim())
              .filter(Boolean)
          }
        : {})
    };
  });
  document.querySelectorAll('[data-endpoint-key]').forEach((node) => {
    const endpointKey = node.getAttribute('data-endpoint-key');
    const seconds = Number(node.querySelector('[data-field="sharedMinIntervalSeconds"]')?.value || 0);
    if (!endpointKey || !Number.isFinite(seconds) || seconds <= 0) return;
    const existing = { ...(config.rateLimits.endpointBuckets?.[endpointKey] || {}) };
    config.rateLimits.endpointBuckets[endpointKey] = {
      ...existing,
      minIntervalMs: Math.round(seconds * 1000),
      cooldownMs: Math.round(seconds * 1000)
    };
  });
  config.agentProfiles = profiles;
  state.config = config;
  return config;
}

function syncSessionModeUi() {
  const mode = qs('session-mode')?.value || 'fixed';
  const roundsInput = qs('session-rounds');
  const hint = qs('session-mode-hint');
  if (!roundsInput || !hint) return;
  const sentinel = mode === 'sentinel';
  roundsInput.disabled = sentinel;
  roundsInput.style.opacity = sentinel ? '0.65' : '1';
  hint.textContent = sentinel
    ? '哨兵模式：忽略固定轮数，直到 80% 非 lead agent 同意且 lead 也同意才结束。'
    : '固定轮次：最多跑到你填的总轮数，提前达成共识也会结束。';
}

async function refreshState() {
  const data = await api('/api/state');
  state.projects = data.projects || [];
  state.sessions = data.sessions || [];
  state.events = data.events || [];
  state.config = data.config || {};
  state.integrations = data.integrations || {};
  if (!state.selectedProjectId && state.projects[0]) state.selectedProjectId = state.projects[0].id;
  if (!state.selectedSessionId && state.sessions[0]) state.selectedSessionId = state.sessions[0].id;
  renderProjects();
  renderSessions();
  renderEditors();
  renderOverview();
  renderIntegrations();
  renderEvents();
  await refreshSelectedSession();
}

async function refreshSelectedSession() {
  if (!state.selectedSessionId) {
    state.currentSession = null;
    state.diagnosis = null;
    renderEditors();
    renderRoundRail();
    renderTimeline();
    renderArtifacts();
    renderDiagnosis();
    return;
  }
  state.currentSession = await api(`/api/sessions/${state.selectedSessionId}`);
  state.diagnosis = await api(`/api/sessions/${state.selectedSessionId}/diagnosis`);
  if (!state.selectedProjectId) state.selectedProjectId = state.currentSession.projectId;
  renderEditors();
  renderRoundRail();
  renderTimeline();
  renderArtifacts();
  renderDiagnosis();
}

let socketRefreshTimer = null;

function connectSocket() {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  const socket = new WebSocket(`${protocol}://${location.host}/live`);
  socket.onmessage = () => {
    if (socketRefreshTimer) clearTimeout(socketRefreshTimer);
    socketRefreshTimer = setTimeout(() => {
      refreshState().catch((error) => showToast(error.message || String(error), 'error'));
    }, 160);
  };
  socket.onclose = () => setTimeout(connectSocket, 1500);
}

qs('zip-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const file = qs('zip-file').files[0];
  if (!file) return;
  const button = event.submitter || qs('zip-form').querySelector('button[type="submit"]');
  try {
    await runUiAction(button, '正在导入 zip...', 'zip 导入完成。', async () => {
      const form = new FormData();
      form.append('archive', file);
      form.append('name', qs('project-name').value || file.name.replace(/\.zip$/i, ''));
      const response = await fetch('/api/projects/import-zip', { method: 'POST', body: form });
      if (!response.ok) throw new Error(await response.text());
      const project = await response.json();
      state.selectedProjectId = project.id;
      await refreshState();
    });
  } catch (_) {}
});

qs('folder-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const files = Array.from(qs('folder-files').files || []);
  if (!files.length) return;
  const button = event.submitter || qs('folder-form').querySelector('button[type="submit"]');
  try {
    await runUiAction(button, '正在导入文件夹...', '文件夹导入完成。', async () => {
      const form = new FormData();
      files.forEach((file) => {
        form.append('files', file, file.webkitRelativePath || file.name);
      });
      form.append('sourceType', 'folder');
      form.append('name', qs('project-name').value || deriveFolderName(files));
      const response = await fetch('/api/projects/import-files', { method: 'POST', body: form });
      if (!response.ok) throw new Error(await response.text());
      const project = await response.json();
      state.selectedProjectId = project.id;
      await refreshState();
    });
  } catch (_) {}
});

qs('session-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter || qs('session-form').querySelector('button[type="submit"]');
  try {
    await runUiAction(button, '正在创建会话...', '会话已创建，会议室纪要流会实时生成。', async () => {
      const roundMode = qs('session-mode').value;
      const session = await api('/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          projectId: qs('session-project').value,
          topic: qs('session-topic').value,
          maxRounds: Number(qs('session-rounds').value),
          consensusThreshold: Number(qs('session-threshold').value),
          roundMode
        })
      });
      state.selectedSessionId = session.id;
      state.selectedProjectId = session.projectId;
      await refreshState();
    });
  } catch (_) {}
});

qs('intervention-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.selectedSessionId) return;
  const button = event.submitter || qs('intervention-form').querySelector('button[type="submit"]');
  try {
    await runUiAction(button, '正在插话...', '人工介入已送到下一轮。', async () => {
      await api(`/api/sessions/${state.selectedSessionId}/interventions`, {
        method: 'POST',
        body: JSON.stringify({
          targetAgent: qs('target-agent').value,
          content: qs('intervention-content').value
        })
      });
      qs('intervention-content').value = '';
      await refreshState();
    });
  } catch (_) {}
});

qs('continue-session').addEventListener('click', async () => {
  if (!state.selectedSessionId) return;
  try {
    await runUiAction(qs('continue-session'), '正在提交自动讨论...', '已开始自动讨论，纪要流会实时更新。', async () => {
      await api(`/api/sessions/${state.selectedSessionId}/continue`, { method: 'POST' });
      await refreshState();
    });
  } catch (_) {}
});

qs('retry-session').addEventListener('click', async () => {
  if (!state.selectedSessionId) return;
  try {
    await runUiAction(qs('retry-session'), '正在重试当前轮...', '已重新触发当前轮。', async () => {
      await api(`/api/sessions/${state.selectedSessionId}/actions`, {
        method: 'POST',
        body: JSON.stringify({ action: 'retry-current' })
      });
      await refreshState();
    });
  } catch (_) {}
});

qs('run-to-end').addEventListener('click', async () => {
  if (!state.selectedSessionId) return;
  try {
    await runUiAction(qs('run-to-end'), '正在恢复自动讨论...', '已恢复自动讨论，纪要流会实时更新。', async () => {
      await api(`/api/sessions/${state.selectedSessionId}/actions`, {
        method: 'POST',
        body: JSON.stringify({ action: 'run-to-end' })
      });
      await refreshState();
    });
  } catch (_) {}
});

qs('close-session').addEventListener('click', async () => {
  if (!state.selectedSessionId) return;
  try {
    await runUiAction(qs('close-session'), '正在手动收口...', '会话已手动收口。', async () => {
      await api(`/api/sessions/${state.selectedSessionId}/actions`, {
        method: 'POST',
        body: JSON.stringify({ action: 'close' })
      });
      await refreshState();
    });
  } catch (_) {}
});

qs('force-stop-session').addEventListener('click', async () => {
  if (!state.selectedSessionId) return;
  try {
    await runUiAction(qs('force-stop-session'), '正在强行停止...', '已发送强行停止，后续 agent 不会继续启动。', async () => {
      await api(`/api/sessions/${state.selectedSessionId}/actions`, {
        method: 'POST',
        body: JSON.stringify({ action: 'force-stop' })
      });
      await refreshState();
    });
  } catch (_) {}
});

qs('generate-scaffolds').addEventListener('click', async () => {
  if (!state.selectedProjectId) return;
  try {
    await runUiAction(qs('generate-scaffolds'), '正在生成脚手架...', '脚手架已生成。', async () => {
      await api(`/api/projects/${state.selectedProjectId}/scaffolds`, {
        method: 'POST',
        body: JSON.stringify({
          sessionId: state.selectedSessionId,
          kinds: ['word-pack', 'ppt-pack', 'dag-pack', 'aionui-modkit', 'genericagent-skill', 'claude-mem-bridge']
        })
      });
      await refreshState();
    });
  } catch (_) {}
});

qs('generate-bridge-pack').addEventListener('click', async () => {
  if (!state.selectedSessionId) return;
  try {
    await runUiAction(qs('generate-bridge-pack'), '正在导出桥接包...', '桥接包已导出。', async () => {
      await api(`/api/sessions/${state.selectedSessionId}/bridge-pack`, { method: 'POST' });
      await refreshState();
    });
  } catch (_) {}
});

qs('download-session-export').addEventListener('click', () => {
  if (!state.selectedSessionId) return;
  window.location.href = `/api/sessions/${encodeURIComponent(state.selectedSessionId)}/export.zip`;
});

qs('save-agent-config').addEventListener('click', async () => {
  try {
    await runUiAction(qs('save-agent-config'), '正在保存配置...', 'Agent 配置已保存。', async () => {
      await api('/api/config', {
        method: 'POST',
        body: JSON.stringify(collectAgentConfig())
      });
      await refreshState();
    });
  } catch (_) {}
});

qs('agent-editor').addEventListener('change', (event) => {
  if (event.target.matches('[data-field="enabled"]')) {
    syncAgentCardStates();
  }
});

qs('agent-editor').addEventListener('click', (event) => {
  const copyButton = event.target.closest('[data-action="copy-provider"]');
  if (!copyButton) return;
  copyProviderSettingsFromCard(copyButton.closest('[data-agent-id]'));
});

qs('session-list').addEventListener('click', async (event) => {
  const deleteButton = event.target.closest('[data-action="delete-session"]');
  if (!deleteButton) return;
  event.stopPropagation();
  const sessionId = deleteButton.getAttribute('data-session-id');
  if (!sessionId) return;
  try {
    await runUiAction(deleteButton, '删除中...', '会话已删除。', async () => {
      await api(`/api/sessions/${sessionId}`, { method: 'DELETE' });
      if (state.selectedSessionId === sessionId) {
        state.selectedSessionId = null;
        state.currentSession = null;
      }
      await refreshState();
    });
  } catch (_) {}
});

qs('integration-list').addEventListener('click', (event) => {
  const presetButton = event.target.closest('[data-action="apply-interval-preset"]');
  if (!presetButton) return;
  const seconds = Number(presetButton.getAttribute('data-seconds') || 0);
  const line = presetButton.closest('[data-endpoint-key]');
  const input = line?.querySelector('[data-field="sharedMinIntervalSeconds"]');
  if (!input || !Number.isFinite(seconds) || seconds <= 0) return;
  input.value = String(seconds);
  showToast(`已把共享 URL 间隔改成 ${seconds}s，记得点“保存 Agent 配置”。`, 'success');
});

document.body.addEventListener('click', async (event) => {
  const closeButton = event.target.closest('[data-action="close-agent-log"]');
  if (closeButton) {
    closeButton.closest('.agent-log-overlay')?.remove();
    return;
  }
  const logButton = event.target.closest('[data-action="show-agent-log"]');
  if (!logButton) return;
  event.stopPropagation();
  try {
    await showAgentLog(logButton.getAttribute('data-role-id'), logButton.getAttribute('data-round-no'));
  } catch (error) {
    showToast(error.message || String(error), 'error');
  }
});

qs('refresh-state').addEventListener('click', async () => {
  try {
    await runUiAction(qs('refresh-state'), '正在刷新状态...', '界面状态已刷新。', refreshState);
  } catch (_) {}
});

qs('refresh-diagnosis').addEventListener('click', async () => {
  if (!state.selectedSessionId) return;
  try {
    await runUiAction(qs('refresh-diagnosis'), '正在诊断...', '诊断已刷新。', async () => {
      state.diagnosis = await api(`/api/sessions/${state.selectedSessionId}/diagnosis`);
      renderDiagnosis();
    });
  } catch (_) {}
});

qs('session-mode').addEventListener('change', syncSessionModeUi);
qs('open-setup').addEventListener('click', () => {
  qs('session-topic').focus();
});

connectSocket();
syncSessionModeUi();
refreshState().catch((error) => {
  qs('event-log').innerHTML = `<div class="event-item">${error.message || String(error)}</div>`;
});
