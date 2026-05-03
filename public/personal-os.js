/* ---- Personal OS JS: Phase 1 完整看板 ---- */

const posQs = (id) => document.getElementById(id);

function posEscape(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function yesNo(value) {
  return value ? 'yes' : 'no';
}

function routeName() {
  const route = window.location.pathname;
  if (route.endsWith('/daily-reading')) return 'daily-reading';
  if (route.endsWith('/knowledge')) return 'knowledge';
  if (route.endsWith('/learning')) return 'learning';
  if (route.includes('/product-loop')) return 'product-loop';
  if (route.includes('/feynman')) return 'feynman';
  if (route.includes('/publishing')) return 'publishing';
  if (route.includes('/learning-roadmap')) return 'learning-roadmap';
  if (route.includes('/team')) return 'teamops';
  if (route.endsWith('/components')) return 'components';
  if (route.endsWith('/feishu')) return 'feishu';
  if (route.includes('/visualization')) return 'visualization';
  return 'overview';
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text.slice(0, 300));
  }
  return response.json();
}

/* ---- 概览卡片 ---- */

function renderOverview(data) {
  const cards = [
    { label: 'Daily Cards', value: data.counts?.cards ?? 0, accent: 'default' },
    { label: 'Repo Cards', value: data.counts?.repoCards ?? 0, accent: 'default' },
    { label: 'Feynman', value: data.feynman?.counts?.drafts ?? data.counts?.feynman ?? 0, accent: 'cyan', subtext: `公开 ${data.feynman?.counts?.publicPosts || 0} · 债务 ${data.feynman?.counts?.candidates || 0}` },
    { label: '工程组件', value: (data.engineeringComponents?.components || []).length, accent: 'cyan', subtext: `${data.engineeringComponents?.withMermaid || 0} 含 Mermaid DAG` },
    { label: '学习目标', value: data.learning?.totalTargets ?? 0, accent: 'amber', subtext: `平均掌握度 ${Math.round((data.learning?.avgMastery || 0) * 100)}%` },
    { label: '知识库', value: `${(data.knowledgeBase?.drafts || 0) + (data.knowledgeBase?.lessons || 0) + (data.knowledgeBase?.reports || 0)}`, accent: 'violet', subtext: `Draft ${data.knowledgeBase?.drafts || 0} · Lesson ${data.knowledgeBase?.lessons || 0} · Report ${data.knowledgeBase?.reports || 0}` }
  ];
  posQs('pos-cards').innerHTML = cards.map((card) => `
    <div class="overview-card ${card.accent && card.accent !== 'default' ? 'accent-' + card.accent : ''}">
      <div class="overview-card-label">${posEscape(card.label)}</div>
      <div class="overview-card-value">${posEscape(card.value)}</div>
      ${card.subtext ? `<div class="field-hint" style="margin-top:4px;">${posEscape(card.subtext)}</div>` : ''}
    </div>
  `).join('');
}

/* ---- 每日阅读卡片 ---- */

function renderCards(cards) {
  const route = routeName();
  let filtered = cards;
  if (route === 'daily-reading') {
    filtered = cards;
  } else if (route === 'knowledge') {
    filtered = cards.filter((card) => card.pageType !== 'daily_reading_summary');
  } else {
    filtered = cards.slice(0, 6);
  }
  const container = posQs('daily-card-list');
  if (!container) return;
  container.innerHTML = filtered.length
    ? filtered.map((card) => `
      <article class="pos-reading-card">
        <div class="minor-title">${posEscape(card.date || card.sourceType || 'daily-reading')}</div>
        <h2>${posEscape(card.title)}</h2>
        <p>${posEscape(card.excerpt || '暂无摘要')}</p>
        ${card.mermaid ? `<pre class="pos-mermaid">${posEscape(card.mermaid)}</pre>` : ''}
        <div class="field-hint">${posEscape(card.path)}</div>
      </article>
    `).join('')
    : '<div class="field-hint">还没有 Daily Reading 卡片。点击“运行每日阅读”生成第一批。</div>';
}

/* ---- 飞书状态 ---- */

function renderFeishu(feishu) {
  posQs('feishu-status').innerHTML = [
    ['出站启用', yesNo(feishu.outboundEnabled)],
    ['Webhook', yesNo(feishu.outboundWebhookConfigured)],
    ['入站启用', yesNo(feishu.inboundEnabled)],
    ['Token', yesNo(feishu.verificationTokenConfigured)],
    ['自动运行', yesNo(feishu.autoRun)],
    ['入站路径', feishu.inboundPath]
  ].map(([label, value]) => `<div class="mini-row"><span>${posEscape(label)}</span><strong>${posEscape(value)}</strong></div>`).join('');
}

/* ---- 学习进度 ---- */

function renderLearning(learning) {
  const targets = learning?.targets || [];
  if (!targets.length) {
    posQs('learning-status').innerHTML = '<div class="field-hint">暂无学习目标。通过 <code>POST /api/personal-os/learning/targets</code> 创建。</div>';
    return;
  }
  posQs('learning-status').innerHTML = targets.map((t) => `
    <div class="pos-reading-card" style="margin-bottom:8px;">
      <div class="dock-title-row">
        <strong>${posEscape(t.name)}</strong>
        <span class="status-chip ${t.mastery >= 0.8 ? 'consensus' : t.mastery >= 0.5 ? 'running' : 'awaiting-human'}">${Math.round(t.mastery * 100)}%</span>
      </div>
      <div style="margin:6px 0;height:4px;border-radius:2px;background:rgba(33,51,56,0.08);">
        <div style="height:100%;width:${Math.round(t.mastery * 100)}%;border-radius:2px;background:var(--green);transition:width 300ms ease;"></div>
      </div>
      <div class="field-hint">${posEscape(t.type)} · ${t.lessonCount} 课程${t.curriculumDag ? ' · 含 DAG' : ''}</div>
    </div>
  `).join('');
}

function renderProductLoop(productLoop) {
  const container = posQs('product-loop-status');
  if (!container) return;
  const state = productLoop?.state || {};
  const metrics = state.metrics || {};
  const recs = productLoop?.recommendations || [];
  container.innerHTML = [
    `<div class="mini-row"><span>日期</span><strong>${posEscape(productLoop?.date || 'n/a')}</strong></div>`,
    `<div class="mini-row"><span>完成率</span><strong>${Math.round((metrics.completionRate || 0) * 100)}%</strong></div>`,
    `<div class="mini-row"><span>阻塞</span><strong>${metrics.blockerCount || 0}</strong></div>`,
    `<div class="mini-row"><span>建议</span><strong>${recs.length}</strong></div>`,
    ...recs.slice(0, 3).map((rec) => `<div class="mini-item"><strong>${posEscape(rec.title)}</strong><div class="field-hint">${posEscape(rec.action)}</div></div>`)
  ].join('');
}

function renderLearningRoadmap(roadmap) {
  const container = posQs('learning-roadmap-status');
  if (!container) return;
  container.innerHTML = [
    `<div class="mini-row"><span>个人主题</span><strong>${roadmap?.personalTopics || 0}</strong></div>`,
    `<div class="mini-row"><span>团队主题</span><strong>${roadmap?.teamTopics || 0}</strong></div>`,
    `<div class="mini-row"><span>Skills</span><strong>${(roadmap?.skills || []).length}</strong></div>`,
    `<div class="mini-row"><span>Tutor Agents</span><strong>${(roadmap?.agents || []).length}</strong></div>`
  ].join('');
}

function renderTeamOps(teamOps) {
  const container = posQs('teamops-status');
  if (!container) return;
  const counts = teamOps?.counts || {};
  const tasks = teamOps?.tasks || [];
  const risks = teamOps?.risks || [];
  container.innerHTML = [
    `<div class="mini-row"><span>活跃任务</span><strong>${counts.activeTasks || 0}</strong></div>`,
    `<div class="mini-row"><span>阻塞任务</span><strong>${counts.blockedTasks || 0}</strong></div>`,
    `<div class="mini-row"><span>站会</span><strong>${counts.standups || 0}</strong></div>`,
    `<div class="mini-row"><span>风险信号</span><strong>${counts.risks || 0}</strong></div>`,
    ...tasks.slice(0, 4).map((task) => `<div class="mini-item"><strong>${posEscape(task.title)}</strong><div class="field-hint">${posEscape(task.owner)} · ${posEscape(task.priority)} · ${posEscape(task.status)}</div></div>`),
    ...risks.slice(0, 2).map((risk) => `<div class="mini-item"><strong>${posEscape(risk.signal)}</strong><div class="field-hint">${posEscape(risk.recommendation)}</div></div>`)
  ].join('');
}

function renderFeynman(feynman) {
  const container = posQs('feynman-status');
  if (!container) return;
  const counts = feynman?.counts || {};
  const debt = feynman?.debt?.summary || {};
  const drafts = feynman?.latestDrafts || [];
  container.innerHTML = [
    `<div class="mini-row"><span>待输出主题</span><strong>${counts.candidates || 0}</strong></div>`,
    `<div class="mini-row"><span>草稿</span><strong>${counts.drafts || 0}</strong></div>`,
    `<div class="mini-row"><span>已公开</span><strong>${counts.publicPosts || 0}</strong></div>`,
    `<div class="mini-row"><span>发布门禁</span><strong>publish:true + public + scan</strong></div>`,
    `<div class="mini-item"><strong>下一步</strong><div class="field-hint">${posEscape(debt.nextAction || '暂无明显输出债务')}</div></div>`,
    ...drafts.slice(0, 3).map((draft) => `<div class="mini-item"><strong>${posEscape(draft.title)}</strong><div class="field-hint">${posEscape(draft.path)} · publish:${draft.publish ? 'true' : 'false'}</div></div>`)
  ].join('');
}

/* ---- 工程组件 ---- */

function renderComponents(components) {
  const list = components?.components || components || [];
  if (!list.length) {
    posQs('components-list').innerHTML = '<div class="field-hint">暂无工程组件种子。</div>';
    return;
  }
  posQs('components-list').innerHTML = list.map((c) => `
    <div class="mini-item">
      <div class="dock-title-row">
        <strong>${posEscape(c.title || c.name)}</strong>
        ${c.mermaid ? '<span class="status-chip consensus">DAG</span>' : ''}
      </div>
      <div class="field-hint" style="margin-top:4px;">${posEscape(c.summary || '')}</div>
    </div>
  `).join('');
}

/* ---- 调度器状态 ---- */

function renderScheduler(scheduler) {
  if (!scheduler) {
    posQs('scheduler-status').innerHTML = '<div class="field-hint">调度器状态不可用。</div>';
    return;
  }
  const methods = scheduler.availableMethods || {};
  const methodLabels = [];
  if (methods.launchd) methodLabels.push('launchd (macOS)');
  if (methods.cron) methodLabels.push('cron (Linux)');
  if (methods.once) methodLabels.push('手动运行');
  posQs('scheduler-status').innerHTML = [
    `<div class="mini-row"><span>可用方式</span><strong>${posEscape(methodLabels.join(' · ') || '无')}</strong></div>`,
    `<div class="mini-row"><span>最近执行</span><strong>${scheduler.lastRun ? posEscape(new Date(scheduler.lastRun.at).toLocaleString('zh-CN')) : '从未执行'}</strong></div>`,
    `<div class="mini-row"><span>最近错误</span><strong>${scheduler.lastError ? posEscape(new Date(scheduler.lastError.at).toLocaleString('zh-CN')) : '无'}</strong></div>`
  ].join('');
}

/* ---- 知识库统计 ---- */

function renderKnowledgeStats(stats) {
  if (!stats) {
    posQs('knowledge-stats').innerHTML = '<div class="field-hint">知识库状态不可用。</div>';
    return;
  }
  posQs('knowledge-stats').innerHTML = [
    `<div class="mini-row"><span>草稿</span><strong>${stats.drafts || 0}</strong></div>`,
    `<div class="mini-row"><span>课程</span><strong>${stats.lessons || 0}</strong></div>`,
    `<div class="mini-row"><span>项目报告</span><strong>${stats.reports || 0}</strong></div>`
  ].join('');
}

/* ---- 最近知识库页面 ---- */

async function renderRecentKnowledge() {
  try {
    const data = await fetchJson('/api/personal-os/knowledge/recent?limit=8');
    const pages = data.pages || [];
    const container = posQs('recent-kb-list');
    if (!container) return;
    container.innerHTML = pages.length
      ? pages.map((p) => `
        <article class="pos-reading-card">
          <h2>${posEscape(p.title)}</h2>
          <div class="field-hint">${posEscape(p.path)} · ${posEscape(new Date(p.updatedAt).toLocaleString('zh-CN'))}</div>
          ${p.mermaid ? `<pre class="pos-mermaid">${posEscape(p.mermaid)}</pre>` : ''}
        </article>
      `).join('')
      : '<div class="field-hint">知识库暂无页面。</div>';
  } catch (_) {
    const container = posQs('recent-kb-list');
    if (container) container.innerHTML = '<div class="field-hint">知识库页面加载失败。</div>';
  }
}

/* ---- 可视化引擎 ---- */

async function renderVisualization() {
  const panel = posQs('visualization-panel');
  if (!panel) return;
  panel.style.display = 'block';

  try {
    const data = await fetchJson('/api/visualization/list');
    const artifacts = data.artifacts || [];
    const statusDiv = posQs('vis-status');
    const outputDiv = posQs('vis-output');

    statusDiv.textContent = `共 ${artifacts.length} 个渲染产物 (artifacts/diagrams/)`;

    outputDiv.innerHTML = artifacts.length
      ? artifacts.map((a) => `
        <div class="pos-reading-card">
          <div class="dock-title-row">
            <strong>${posEscape(a.id)}</strong>
          </div>
          <div class="field-hint">SVG: ${posEscape(a.svg_path)}</div>
          ${a.source_path ? `<div class="field-hint">源码: ${posEscape(a.source_path)}</div>` : ''}
          <div class="mermaid-render-container" id="mermaid-render-${posEscape(a.id)}" style="margin-top:12px;min-height:100px;padding:12px;border:1px solid rgba(33,51,56,0.1);border-radius:6px;background:#fafafa;"></div>
        </div>
      `).join('')
      : '<div class="field-hint">暂无渲染产物。点击"渲染示例"生成第一批图。</div>';

    // 尝试加载并渲染 Mermaid
    for (const a of artifacts) {
      const container = posQs(`mermaid-render-${a.id}`);
      if (!container || !a.source_path) continue;
      try {
        // 从源码路径读取内容
        const srcResp = await fetch(`/${a.source_path}`);
        if (srcResp.ok) {
          const source = await srcResp.text();
          const type = source.match(/^(flowchart|graph|sequenceDiagram|mindmap|stateDiagram)/);
          const diagramType = type ? type[1] : 'flowchart';
          const diagramId = 'mermaid-' + a.id;
          const { svg } = await mermaid.render(diagramId, source);
          container.innerHTML = svg;
        }
      } catch (_) {
        container.innerHTML = '<div class="field-hint">Mermaid 渲染失败</div>';
      }
    }
  } catch (error) {
    const statusDiv = posQs('vis-status');
    if (statusDiv) statusDiv.textContent = `加载失败：${String(error.message || error).slice(0, 200)}`;
  }
}

async function renderVisualizationSample() {
  const statusDiv = posQs('vis-status');
  const button = posQs('vis-render-sample-btn');
  button.disabled = true;
  statusDiv.textContent = '正在渲染示例图表…';

  try {
    const result = await fetchJson('/api/visualization/render-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobs: [
          { engine: 'mermaid', diagram_type: 'flowchart', source: 'flowchart TD\n  A[采集] --> B[拆解]\n  B --> C[入库]\n  C --> D[知识库]', formats: ['svg'] },
          { engine: 'mermaid', diagram_type: 'sequence', source: 'sequenceDiagram\n  participant U as User\n  participant S as Server\n  U->>S: 请求数据\n  S-->>U: 返回结果', formats: ['svg'] },
          { engine: 'mermaid', diagram_type: 'mindmap', source: 'mindmap\n  root((可视化引擎))\n    Mermaid.js\n      前端渲染\n    Kroki\n      服务端渲染', formats: ['svg'] }
        ]
      })
    });
    statusDiv.textContent = `渲染完成：${result.rendered}/${result.total} 成功`;

    // 用前端 Mermaid 直接就地渲染
    const outputDiv = posQs('vis-output');
    const samples = [
      { id: 'front-sample-1', type: 'flowchart', source: 'flowchart TD\n  A[采集] --> B[拆解]\n  B --> C[入库]\n  C --> D[知识库]' },
      { id: 'front-sample-2', type: 'sequence', source: 'sequenceDiagram\n  participant U as User\n  participant S as Server\n  U->>S: 请求数据\n  S-->>U: 返回结果' },
      { id: 'front-sample-3', type: 'mindmap', source: 'mindmap\n  root((可视化引擎))\n    Mermaid.js\n      前端渲染\n    Kroki\n      服务端渲染' }
    ];

    let html = '<div class="dock-title" style="margin-bottom:8px;">前端即时渲染 (Mermaid.js)</div>';
    for (const s of samples) {
      const { svg } = await mermaid.render(s.id, s.source);
      html += `<div class="pos-reading-card"><strong>${posEscape(s.type)}</strong><div style="margin-top:8px;padding:12px;border:1px solid rgba(33,51,56,0.1);border-radius:6px;background:#fafafa;">${svg}</div></div>`;
    }
    outputDiv.innerHTML = html;
  } catch (error) {
    statusDiv.textContent = `渲染失败：${String(error.message || error).slice(0, 200)}`;
  } finally {
    button.disabled = false;
  }
}

/* ---- 主刷新 ---- */

async function refreshDashboard() {
  const route = routeName();
  try {
    const data = await fetchJson('/api/personal-os/dashboard');
    renderOverview(data);
    renderCards(data.latest || []);
    renderFeishu(data.feishu || {});
    renderLearning(data.learning || {});
    renderProductLoop(data.productLoop || {});
    renderFeynman(data.feynman || {});
    renderLearningRoadmap(data.learningRoadmap || {});
    renderTeamOps(data.teamOps || {});
    renderComponents(data.engineeringComponents || {});
    renderScheduler(data.scheduler || {});
    renderKnowledgeStats(data.knowledgeBase || {});
    await renderRecentKnowledge();

    // 可视化页面
    if (route === 'visualization') {
      await renderVisualization();
    } else {
      const visPanel = posQs('visualization-panel');
      if (visPanel) visPanel.style.display = 'none';
    }

    posQs('pos-run-status').textContent = `${route === 'overview' ? '总览' : route} · 最新刷新 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}`;
  } catch (error) {
    posQs('pos-run-status').textContent = `看板加载失败：${String(error.message || error).slice(0, 160)}`;
  }
  document.querySelectorAll('.pos-tabs a').forEach((link) => {
    const current = window.location.pathname;
    link.classList.toggle('active', link.dataset.route === current || (link.dataset.route !== '/personal-os' && current.startsWith(link.dataset.route)));
  });
}

/* ---- 每日阅读按钮 ---- */

async function runDailyReading() {
  const button = posQs('run-daily-reading');
  button.disabled = true;
  posQs('pos-run-status').textContent = '正在运行每日阅读…';
  try {
    const result = await fetchJson('/api/personal-os/daily-reading/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dryRunFeishu: true })
    });
    posQs('pos-run-status').textContent = `完成：生成 ${result.cards} 张卡片`;
    await refreshDashboard();
  } catch (error) {
    posQs('pos-run-status').textContent = `失败：${String(error.message || error).slice(0, 160)}`;
  } finally {
    button.disabled = false;
  }
}

/* ---- 闭环运行按钮 ---- */

async function runSchedulerOnce() {
  const button = posQs('run-scheduler-once');
  button.disabled = true;
  posQs('pos-run-status').textContent = '正在执行完整闭环…';
  try {
    await fetchJson('/api/personal-os/scheduler/run-once', { method: 'POST' });
    posQs('pos-run-status').textContent = '闭环执行完成';
    await refreshDashboard();
  } catch (error) {
    posQs('pos-run-status').textContent = `闭环失败：${String(error.message || error).slice(0, 160)}`;
  } finally {
    button.disabled = false;
  }
}

/* ---- URL 拆解 ---- */

async function runIngestUrl() {
  const input = posQs('ingest-url-input');
  const modeSelect = posQs('ingest-mode-select');
  const button = posQs('ingest-url-btn');
  const resultDiv = posQs('ingest-result');
  const url = input.value.trim();
  if (!url) {
    resultDiv.textContent = '请输入 URL';
    return;
  }
  button.disabled = true;
  resultDiv.textContent = '正在拆解…';
  try {
    const result = await fetchJson('/api/personal-os/ingest-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, mode: modeSelect.value })
    });
    resultDiv.textContent = `拆解完成 → ${result.outputPath || 'ok'}`;
    input.value = '';
    await refreshDashboard();
  } catch (error) {
    resultDiv.textContent = `拆解失败：${String(error.message || error).slice(0, 300)}`;
  } finally {
    button.disabled = false;
  }
}

/* ---- 事件绑定 ---- */

posQs('run-daily-reading').addEventListener('click', runDailyReading);

const schedulerBtn = posQs('run-scheduler-once');
if (schedulerBtn) {
  schedulerBtn.addEventListener('click', runSchedulerOnce);
}

const ingestBtn = posQs('ingest-url-btn');
if (ingestBtn) {
  ingestBtn.addEventListener('click', runIngestUrl);
}

const ingestInput = posQs('ingest-url-input');
if (ingestInput) {
  ingestInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runIngestUrl();
  });
}

/* ---- 可视化事件绑定 ---- */

const visRenderSampleBtn = posQs('vis-render-sample-btn');
if (visRenderSampleBtn) {
  visRenderSampleBtn.addEventListener('click', renderVisualizationSample);
}

const visRefreshBtn = posQs('vis-refresh-btn');
if (visRefreshBtn) {
  visRefreshBtn.addEventListener('click', async () => {
    await renderVisualization();
  });
}

/* ---- 初始化 ---- */

refreshDashboard().catch((error) => {
  posQs('pos-run-status').textContent = `看板加载失败：${String(error.message || error).slice(0, 160)}`;
});
