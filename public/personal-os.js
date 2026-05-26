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
  if (route.includes('/personal-os/card')) return 'daily-card';
  if (route.includes('/personal-os/books')) return 'books';
  if (route.includes('/personal-os/sources')) return 'sources';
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
  if (route.includes('/botops/inbox')) return 'botops-inbox';
  if (route.includes('/botops/commands')) return 'botops-commands';
  if (route.includes('/botops/consensus')) return 'botops-consensus';
  if (route.includes('/botops/trends')) return 'botops-trends';
  if (route.includes('/botops/errors')) return 'botops-errors';
  if (route.includes('/botops/channels')) return 'botops-channels';
  if (route.includes('/botops')) return 'botops';
  if (route.includes('/multica')) return 'multica';
  if (route.includes('/support-agent')) return 'support-agent';
  if (route.includes('/visualization')) return 'visualization';
  return 'overview';
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const text = await response.text();
    let message = text;
    try {
      const parsed = JSON.parse(text);
      message = [parsed.code, parsed.error || parsed.message || text].filter(Boolean).join('：');
    } catch (_) {
      message = text;
    }
    throw new Error(String(message).slice(0, 800));
  }
  return response.json();
}

const supportAgentState = {
  diagnostics: null,
  messages: [],
  drawerOpen: false
};

const ingestTraceState = {
  traceId: '',
  pollTimer: null,
  lastData: null
};

const cardRouteState = {
  openedPath: ''
};

const BOOK_CHUNK_SIZE = 2 * 1024 * 1024;
const BOOK_PIPELINE_MODE_KEY = 'aegisflow_book_pipeline_mode';
const DEFAULT_BOOK_PIPELINE_MODE = 'spine';

function createIngestTraceId() {
  const random = window.crypto?.randomUUID
    ? window.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `ingest-${random}`;
}

function ingestTraceButtonHtml(traceId) {
  return `<button class="ghost-btn compact-btn" type="button" data-action="view-ingest-trace" data-trace-id="${posEscape(traceId)}">拆解过程</button>`;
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
        <div class="dock-title-row">
          <div class="minor-title">${posEscape(card.date || card.sourceType || 'daily-reading')}</div>
          <div class="pos-card-actions">
            <button class="ghost-btn compact-btn" type="button" data-action="view-daily-card" data-card-path="${posEscape(card.path)}">查看</button>
            ${card.permissions?.canDelete !== false ? `<button class="danger-btn compact-btn" type="button" data-action="delete-daily-card" data-card-path="${posEscape(card.path)}" data-card-title="${posEscape(card.title)}">删除</button>` : ''}
          </div>
        </div>
        <h2>${posEscape(card.title)}</h2>
        <p>${posEscape(card.excerpt || '暂无摘要')}</p>
        ${card.mermaid ? `<pre class="pos-mermaid">${posEscape(card.mermaid)}</pre>` : ''}
        <div class="field-hint">${posEscape(card.path)}</div>
      </article>
    `).join('')
    : '<div class="field-hint">还没有 Daily Reading 卡片。点击“运行每日阅读”生成第一批。</div>';
}

async function renderSourceWatch() {
  const list = posQs('source-watch-list');
  if (!list) return;
  try {
    const data = await fetchJson('/api/personal-os/sources');
    const sources = data.sources || [];
    list.innerHTML = sources.length
      ? sources.slice(0, 30).map((source) => `
        <article class="pos-reading-card">
          <div class="dock-title-row">
            <strong>${posEscape(source.value)}</strong>
            <span class="field-hint">${posEscape(source.type)} · ${posEscape(source.collector || 'manual')}</span>
          </div>
          <p>${posEscape(source.notes || '等待手动采集器或后续 official API adapter。')}</p>
          <div class="field-hint">${posEscape(source.adapter || '')} · ${posEscape(source.createdAt || '')}</div>
        </article>
      `).join('')
      : '<div class="field-hint">还没有信息源。先添加 X 账号、X 链接、公众号或 GitHub 项目。</div>';
  } catch (error) {
    list.innerHTML = `<div class="field-hint">信息源加载失败：${posEscape(String(error.message || error).slice(0, 180))}</div>`;
  }
}

async function addSourceWatch() {
  const valueInput = posQs('source-value-input');
  const status = posQs('source-watch-status');
  const value = String(valueInput?.value || '').trim();
  if (!value) {
    if (status) status.textContent = '请输入账号或链接';
    return;
  }
  try {
    const result = await fetchJson('/api/personal-os/sources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: posQs('source-type-select')?.value || 'x_account',
        value,
        collector: posQs('source-collector-input')?.value || 'manual',
        notes: posQs('source-notes-input')?.value || '',
        adapter: 'manual_now_official_api_ready'
      })
    });
    if (status) status.textContent = `已添加：${result.source?.type || ''}`;
    if (valueInput) valueInput.value = '';
    const notes = posQs('source-notes-input');
    if (notes) notes.value = '';
    await renderSourceWatch();
  } catch (error) {
    if (status) status.textContent = `添加失败：${String(error.message || error).slice(0, 220)}`;
  }
}

async function runSourceWatchOnce() {
  const status = posQs('source-watch-status');
  if (status) status.textContent = '正在运行保守采集器…';
  try {
    const result = await fetchJson('/api/personal-os/sources/run-once', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ traceId: createIngestTraceId() })
    });
    if (status) status.textContent = `采集完成：检查 ${result.checked} 个源，候选 ${result.candidates}，GitHub 入队 ${result.queuedGithub}`;
  } catch (error) {
    if (status) status.textContent = `采集失败：${String(error.message || error).slice(0, 220)}`;
  }
}

/**
 * 轮询 SpineDigest 拆解进度，完成后获取结果。
 * @param {string} bookId
 * @param {HTMLElement} statusEl - 状态展示元素
 * @returns {Promise<object>} 拆解结果
 */
async function pollSpineDigestProgress(bookId, statusEl) {
  const POLL_INTERVAL = 3000;
  const MAX_POLL_TIME = 600000; // 10 分钟超时
  const start = Date.now();

  while (Date.now() - start < MAX_POLL_TIME) {
    try {
      const progress = await fetchJson(`/api/book-digest/progress/${encodeURIComponent(bookId)}`);
      if (progress.status === 'completed') {
        if (statusEl) statusEl.textContent = '拆解完成，正在获取结果…';
        const result = await fetchJson(`/api/book-digest/result/${encodeURIComponent(bookId)}`);
        return { completed: true, result };
      }
      if (progress.status === 'failed') {
        throw new Error(progress.error || '拆解失败');
      }
      // 展示进度
      const phaseLabel = progress.phase === 'spine_digest' ? 'LLM 深度拆解'
        : progress.phase === 'sdpub_parse' ? '解析产物'
        : progress.phase === 'mermaid' ? '生成知识图谱'
        : progress.phase === 'curriculum_dag' ? '构建课程 DAG'
        : progress.phase === 'feynman' ? '生成费曼卡片'
        : progress.phase === 'initializing' ? '初始化'
        : '处理中';
      if (statusEl) statusEl.textContent = `${phaseLabel} ${progress.progress || ''}（已用时 ${progress.elapsedSec || 0}s）`;
    } catch (e) {
      if (e.message && e.message.includes('拆解失败')) throw e;
      // 网络瞬断，继续轮询
    }
    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL));
  }
  throw new Error('拆解超时（10 分钟），请检查日志');
}

async function uploadBookPdf() {
  const fileInput = posQs('book-pdf-input');
  const titleInput = posQs('book-title-input');
  const status = posQs('book-upload-status');
  const file = fileInput?.files?.[0];
  if (!file) {
    if (status) status.textContent = '请选择 PDF / EPUB / TXT 文件';
    return;
  }
  const pipelineMode = localStorage.getItem(BOOK_PIPELINE_MODE_KEY) || DEFAULT_BOOK_PIPELINE_MODE;
  const uploadId = `pdf-${file.name}-${file.size}-${file.lastModified}`.replace(/[^A-Za-z0-9_.-]/g, '-').slice(0, 120);
  const totalChunks = Math.max(1, Math.ceil(file.size / BOOK_CHUNK_SIZE));
  const traceId = createIngestTraceId();
  const button = posQs('book-upload-btn');
  if (button) button.disabled = true;
  try {
    const uploaded = await fetchJson(`/api/personal-os/books/upload/status?uploadId=${encodeURIComponent(uploadId)}&totalChunks=${totalChunks}`);
    const received = new Set(uploaded.received || []);
    for (let index = 0; index < totalChunks; index += 1) {
      if (received.has(index)) continue;
      const form = new FormData();
      form.append('uploadId', uploadId);
      form.append('fileName', file.name);
      form.append('clientTraceId', traceId);
      form.append('index', String(index));
      form.append('totalChunks', String(totalChunks));
      form.append('chunk', file.slice(index * BOOK_CHUNK_SIZE, Math.min(file.size, (index + 1) * BOOK_CHUNK_SIZE)), file.name);
      if (status) status.textContent = `上传中 ${index + 1}/${totalChunks}`;
      await fetchJson('/api/personal-os/books/upload/chunk', { method: 'POST', body: form });
    }

    if (pipelineMode === 'spine') {
      // SpineDigest 管道：先完成上传，再触发 SpineDigest，然后轮询进度
      if (status) status.textContent = '上传完成，正在触发 SpineDigest 管道…';
      await fetchJson('/api/book-digest/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uploadId,
          fileName: file.name,
          clientTraceId: traceId,
          title: titleInput?.value || file.name,
          promptOverride: posQs('book-prompt-override-input')?.value || null,
          learningGoal: posQs('book-learning-goal-input')?.value || ''
        })
      });
      // 后端返回 { status: 'processing' }，进入轮询
      const { result } = await pollSpineDigestProgress(uploadId, status);
      if (status) status.innerHTML = `SpineDigest 拆解完成 → <button class="ghost-btn compact-btn" type="button" data-action="view-book-detail" data-book-id="${posEscape(uploadId)}">查看详情</button>${ingestTraceButtonHtml(traceId)}${bookArtifactSummaryHtml(result?.artifacts)}`;
    } else {
      // 简单文本提取管道
      if (status) status.textContent = '上传完成，正在拆解…';
      const result = await fetchJson('/api/personal-os/books/upload/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uploadId, fileName: file.name, totalChunks, title: titleInput?.value || file.name, clientTraceId: traceId })
      });
      if (status) status.innerHTML = `拆解完成 → ${posEscape(result.cardPath || '')} <button class="ghost-btn compact-btn" type="button" data-action="view-ingest-result" data-card-path="${posEscape(result.cardPath || '')}">查看</button>${ingestTraceButtonHtml(traceId)}`;
      if (result.cardPath) await showDailyCard(result.cardPath);
    }
    await renderBookList();
    await refreshDashboard();
  } catch (error) {
    if (status) status.innerHTML = `PDF 拆解失败：${posEscape(String(error.message || error).slice(0, 500))} ${ingestTraceButtonHtml(traceId)}`;
  } finally {
    if (button) button.disabled = false;
  }
}

async function renderMermaidBlocks(blocks, prefix) {
  if (!Array.isArray(blocks)) return;
  for (let index = 0; index < blocks.length; index += 1) {
    const source = blocks[index];
    const target = posQs(`${prefix}-${index}`);
    if (!target || !source) continue;
    if (!window.mermaid) {
      target.innerHTML = `<pre class="pos-mermaid">${posEscape(source)}</pre>`;
      continue;
    }
    try {
      const { svg } = await mermaid.render(`${prefix}-svg-${Date.now()}-${index}`, source);
      target.innerHTML = svg;
    } catch (_) {
      target.innerHTML = `<pre class="pos-mermaid">${posEscape(source)}</pre>`;
    }
  }
}

/* ---- 书籍列表 & 详情 ---- */

function bookStatusChip(status) {
  const map = {
    not_found: 'closed',
    uploaded_empty: 'awaiting-human',
    uploaded: 'awaiting-human',
    ready: 'awaiting-human',
    preprocessed: 'running',
    processing: 'running',
    failed: 'closed',
    completed: 'consensus',
    digested: 'consensus'
  };
  const labels = {
    not_found: '未找到',
    uploaded_empty: '空文件',
    uploaded: '已上传',
    ready: '文本就绪',
    preprocessed: '预处理完成',
    processing: '拆解中',
    failed: '失败',
    completed: '已拆解',
    digested: '已拆解'
  };
  return `<span class="status-chip ${map[status] || 'running'}">${posEscape(labels[status] || status)}</span>`;
}

function bookArtifactSummaryHtml(artifacts) {
  if (!artifacts) return '';
  const paths = [
    artifacts.text,
    artifacts.sdpub,
    artifacts.mermaid,
    artifacts.curriculumDag,
    ...(artifacts.feynmanCards || []).slice(0, 2)
  ].filter(Boolean);
  if (!paths.length) return '';
  return `<div class="field-hint" style="margin-top:4px;">产物：${paths.map((item) => posEscape(item)).join(' · ')}</div>`;
}

function bookArtifactButton(pathValue, label = '查看') {
  const clean = String(pathValue || '').trim();
  if (!clean) return '';
  return `<button class="ghost-btn compact-btn" type="button" data-action="view-book-artifact" data-card-path="${posEscape(clean)}">${posEscape(label)}</button>`;
}

function bookArtifactRowsHtml(artifacts = {}) {
  const rows = [
    ['上传目录', artifacts.upload, '定位'],
    ['提取文本', artifacts.text, '查看'],
    ['sdpub 文件', artifacts.sdpub, '元数据'],
    ['Mermaid 知识图谱', artifacts.mermaid, '查看'],
    ['Curriculum DAG', artifacts.curriculumDag, '查看']
  ];
  const feynmanCards = artifacts.feynmanCards || [];
  return [
    ...rows.map(([label, pathValue, actionLabel]) => `
      <div class="mini-row">
        <span>${posEscape(label)}</span>
        <strong>${pathValue ? posEscape(pathValue) : '—'}</strong>
        ${pathValue ? bookArtifactButton(pathValue, actionLabel) : ''}
      </div>
    `),
    `<div class="mini-row"><span>费曼知识卡片</span><strong>${feynmanCards.length} 张</strong></div>`
  ].join('');
}

async function renderBookList() {
  const container = posQs('book-list');
  if (!container) return;
  try {
    const data = await fetchJson('/api/book-digest/list');
    const books = data.books || [];
    container.innerHTML = books.length
      ? books.map((book) => `
        <article class="pos-reading-card">
          <div class="dock-title-row">
            <strong>${posEscape(book.bookId)}</strong>
            ${bookStatusChip(book.status)}
          </div>
          <div class="field-hint">${book.sdpubPath ? `sdpub: ${posEscape(book.sdpubPath)}` : posEscape(book.status)}</div>
          <div class="pos-card-actions" style="margin-top:6px;">
            <button class="ghost-btn compact-btn" type="button" data-action="view-book-detail" data-book-id="${posEscape(book.bookId)}">查看详情</button>
            ${book.status === 'uploaded' || book.status === 'preprocessed' || book.status === 'ready' ? `<button class="teal-btn compact-btn" type="button" data-action="start-spine-digest" data-book-id="${posEscape(book.bookId)}">SpineDigest 拆解</button>` : ''}
            ${book.status === 'digested' ? `<button class="ghost-btn compact-btn" type="button" data-action="re-digest-book" data-book-id="${posEscape(book.bookId)}">重新拆解</button>` : ''}
            <button class="ghost-btn compact-btn" style="color:#e74c3c;" type="button" data-action="delete-book" data-book-id="${posEscape(book.bookId)}">删除</button>
          </div>
        </article>
      `).join('')
      : '<div class="field-hint">还没有上传过书籍。上传 PDF 后会自动出现在这里。</div>';
  } catch (error) {
    container.innerHTML = `<div class="field-hint">书籍列表加载失败：${posEscape(String(error.message || error).slice(0, 240))}</div>`;
  }
}

async function showBookDetail(bookId) {
  const container = posQs('book-detail');
  if (!container) return;
  container.style.display = 'block';
  container.innerHTML = '<div class="field-hint">正在加载书籍详情…</div>';
  try {
    const [statusData, resultData] = await Promise.all([
      fetchJson(`/api/book-digest/status/${encodeURIComponent(bookId)}`),
      fetchJson(`/api/book-digest/result/${encodeURIComponent(bookId)}`).catch(() => null)
    ]);

    const isDigested = statusData.status === 'digested' || statusData.status === 'completed' || resultData?.status === 'digested';
    const artifacts = resultData?.artifacts || statusData.artifacts || {};
    let html = `
      <div class="pos-reading-card">
        <div class="dock-title-row">
          <div class="dock-title">书籍详情：${posEscape(bookId)}</div>
          ${bookStatusChip(statusData.status)}
        </div>
        <div class="field-hint">状态: ${posEscape(statusData.status)}${statusData.sdpubPath ? ` · sdpub: ${posEscape(statusData.sdpubPath)}` : ''}${statusData.traceId ? ` · traceId: ${posEscape(statusData.traceId)}` : ''}</div>
    `;

    if (isDigested && resultData) {
      html += `
        <div style="margin-top:12px;">
          <div class="dock-title">拆解产物</div>
          <div class="mini-stack">
            ${bookArtifactRowsHtml(artifacts)}
          </div>
        </div>
      `;

      // Mermaid 图谱
      if (artifacts.mermaid) {
        html += `
          <div style="margin-top:12px;">
            <div class="dock-title">知识图谱</div>
            <button class="ghost-btn compact-btn" type="button" data-action="view-mermaid-bundle" data-card-path="${posEscape(artifacts.mermaid)}" style="margin-top:4px;">查看 Mermaid 图谱</button>
          </div>
        `;
      }

      // 费曼卡片列表
      const feynmanCards = artifacts.feynmanCards || resultData.feynman_cards || [];
      if (feynmanCards.length) {
        html += `
          <div style="margin-top:12px;">
            <div class="dock-title">费曼知识卡片</div>
            <div class="pos-card-list">
              ${feynmanCards.map((card, index) => `
                <div class="mini-item">
                  <strong>卡片 ${index + 1}</strong>
                  <div class="field-hint">${posEscape(card)}</div>
                  <button class="ghost-btn compact-btn" type="button" data-action="view-feynman-card" data-card-path="${posEscape(card)}" style="margin-top:2px;">查看</button>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }

      // Curriculum DAG
      if (artifacts.curriculumDag) {
        html += `
          <div style="margin-top:12px;">
            <div class="dock-title">Curriculum DAG</div>
            <button class="ghost-btn compact-btn" type="button" data-action="view-book-artifact" data-card-path="${posEscape(artifacts.curriculumDag)}" style="margin-top:4px;">查看 DAG</button>
          </div>
        `;
      }

      // 重新拆解按钮
      html += `
        <div style="margin-top:12px;">
          <button class="teal-btn compact-btn" type="button" data-action="re-digest-book" data-book-id="${posEscape(bookId)}">重新拆解</button>
        </div>
      `;
    } else if (statusData.status === 'uploaded' || statusData.status === 'preprocessed' || statusData.status === 'ready') {
      html += `
        <div style="margin-top:12px;">
          <div class="field-hint">书籍已上传但尚未完成 SpineDigest 拆解。</div>
          <button class="teal-btn compact-btn" type="button" data-action="start-spine-digest" data-book-id="${posEscape(bookId)}" style="margin-top:6px;">启动 SpineDigest 拆解</button>
        </div>
      `;
    }

    // 所有书籍都可删除
    html += `
      <div style="margin-top:8px;">
        <button class="ghost-btn compact-btn" style="color:#e74c3c;" type="button" data-action="delete-book" data-book-id="${posEscape(bookId)}">删除此书籍及所有产物</button>
      </div>
    `;

    html += '</div>';
    container.innerHTML = html;
  } catch (error) {
    container.innerHTML = `<div class="field-hint">详情加载失败：${posEscape(String(error.message || error).slice(0, 240))}</div>`;
  }
}

async function startSpineDigest(bookId) {
  const status = posQs('book-upload-status');
  const traceId = createIngestTraceId();
  if (status) status.textContent = `正在启动 SpineDigest 拆解：${bookId}…`;
  try {
    await fetchJson('/api/book-digest/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uploadId: bookId,
        clientTraceId: traceId,
        title: bookId,
        promptOverride: posQs('book-prompt-override-input')?.value || null,
        learningGoal: posQs('book-learning-goal-input')?.value || ''
      })
    });
    // 后端返回 { status: 'processing' }，进入轮询
    const { result } = await pollSpineDigestProgress(bookId, status);
    if (status) status.innerHTML = `SpineDigest 完成 <button class="ghost-btn compact-btn" type="button" data-action="view-book-detail" data-book-id="${posEscape(bookId)}">查看详情</button>${ingestTraceButtonHtml(traceId)}${bookArtifactSummaryHtml(result?.artifacts)}`;
    await renderBookList();
    await showBookDetail(bookId);
  } catch (error) {
    if (status) status.innerHTML = `SpineDigest 失败：${posEscape(String(error.message || error).slice(0, 500))} ${ingestTraceButtonHtml(traceId)}`;
  }
}

async function reDigestBook(bookId) {
  if (!window.confirm(`确认重新拆解书籍 ${bookId}？旧产物将被清除。`)) return;
  const status = posQs('book-upload-status');
  const traceId = createIngestTraceId();
  if (status) status.textContent = `正在重新拆解：${bookId}…`;
  try {
    await fetchJson(`/api/book-digest/re-digest/${encodeURIComponent(bookId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientTraceId: traceId,
        title: bookId,
        promptOverride: posQs('book-prompt-override-input')?.value || null,
        learningGoal: posQs('book-learning-goal-input')?.value || ''
      })
    });
    // 后端返回 { status: 'processing' }，进入轮询
    const { result } = await pollSpineDigestProgress(bookId, status);
    if (status) status.innerHTML = `重新拆解完成 <button class="ghost-btn compact-btn" type="button" data-action="view-book-detail" data-book-id="${posEscape(bookId)}">查看详情</button>${ingestTraceButtonHtml(traceId)}${bookArtifactSummaryHtml(result?.artifacts)}`;
    await renderBookList();
    await showBookDetail(bookId);
  } catch (error) {
    if (status) status.innerHTML = `重新拆解失败：${posEscape(String(error.message || error).slice(0, 500))} ${ingestTraceButtonHtml(traceId)}`;
  }
}

async function deleteBook(bookId) {
  if (!window.confirm(`确认删除书籍 ${bookId}？\n将删除上传文件、拆解结果、费曼卡片等所有产物，此操作不可撤销。`)) return;
  const status = posQs('book-upload-status');
  try {
    const result = await fetchJson(`/api/book-digest/delete/${encodeURIComponent(bookId)}`, { method: 'POST' });
    if (status) status.innerHTML = `已删除 ${bookId}（${result.deleted?.length || 0} 项产物）`;
    const detailContainer = posQs('book-detail');
    if (detailContainer) detailContainer.style.display = 'none';
    await renderBookList();
  } catch (error) {
    if (status) status.innerHTML = `删除失败：${posEscape(String(error.message || error).slice(0, 500))}`;
  }
}

function applyBookPipelineMode(mode) {
  localStorage.setItem(BOOK_PIPELINE_MODE_KEY, mode);
  const simpleBtn = posQs('book-mode-simple');
  const spineBtn = posQs('book-mode-spine');
  const spineOptions = posQs('book-spine-options');
  if (simpleBtn) simpleBtn.classList.toggle('active', mode === 'simple');
  if (spineBtn) spineBtn.classList.toggle('active', mode === 'spine');
  if (spineOptions) spineOptions.style.display = mode === 'spine' ? 'block' : 'none';
}

async function showDailyCard(cardPath) {
  const card = await fetchJson(`/api/personal-os/daily-reading/card?path=${encodeURIComponent(cardPath)}`);
  const existing = document.querySelector('.pos-modal-overlay');
  if (existing) existing.remove();

  const blocks = card.mermaidBlocks || (card.mermaid ? [card.mermaid] : []);
  const overlay = document.createElement('div');
  overlay.className = 'pos-modal-overlay';
  overlay.innerHTML = `
    <div class="pos-modal-dialog" role="dialog" aria-modal="true" aria-label="Daily Reading 卡片">
      <div class="pos-modal-head">
        <div>
          <div class="minor-title">${posEscape(card.pageType || 'daily-reading')}</div>
          <h2>${posEscape(card.title)}</h2>
          <div class="field-hint">${posEscape(card.path)} · ${posEscape(new Date(card.updatedAt).toLocaleString('zh-CN'))}</div>
        </div>
        <div class="pos-card-actions">
          ${card.permissions?.canDelete ? `<button class="danger-btn compact-btn" type="button" data-action="delete-daily-card" data-card-path="${posEscape(card.path)}" data-card-title="${posEscape(card.title)}">删除</button>` : ''}
          <button class="ghost-btn compact-btn" type="button" data-action="close-pos-modal">关闭</button>
        </div>
      </div>
      <div class="pos-modal-body">
        ${blocks.length ? `
          <div class="dock-title">可视化拆解</div>
          <div class="pos-diagram-stack">
            ${blocks.map((_, index) => `<div class="mermaid-render-container pos-diagram-box" id="pos-card-diagram-${index}">渲染中…</div>`).join('')}
          </div>
        ` : ''}
        <div class="dock-title-row">
          <div class="dock-title">正文</div>
          <div class="preview-toolbar" role="group" aria-label="Markdown 显示模式">
            <button class="ghost-btn compact-btn active" type="button" data-action="card-markdown-source">源码</button>
            <button class="ghost-btn compact-btn" type="button" data-action="card-markdown-preview">预览</button>
          </div>
        </div>
        <pre class="pos-card-markdown markdown-source" data-card-source>${posEscape(card.content || card.excerpt || '')}</pre>
        <div class="markdown-preview" data-card-preview style="display:none;"></div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  await renderMermaidBlocks(blocks, 'pos-card-diagram');
}

async function showBookArtifact(artifactPath) {
  const cleanPath = String(artifactPath || '').trim();
  if (!cleanPath) return;
  const artifact = await fetchJson(`/api/book-digest/artifact?path=${encodeURIComponent(cleanPath)}`);
  const existing = document.querySelector('.pos-modal-overlay');
  if (existing) existing.remove();
  const overlay = document.createElement('div');
  overlay.className = 'pos-modal-overlay';
  const body = artifact.content
    ? `<pre class="pos-card-markdown markdown-source">${posEscape(artifact.content)}</pre>`
    : `<div class="field-hint">该产物不可直接预览，可按路径定位。大小 ${posEscape(String(artifact.size || 0))} bytes。</div>`;
  overlay.innerHTML = `
    <div class="pos-modal-dialog" role="dialog" aria-modal="true" aria-label="Book Digest 产物">
      <div class="pos-modal-head">
        <div>
          <div class="minor-title">${posEscape(artifact.type || 'artifact')}</div>
          <h2>${posEscape(artifact.path || cleanPath)}</h2>
          <div class="field-hint">${posEscape(artifact.updatedAt ? new Date(artifact.updatedAt).toLocaleString('zh-CN') : '')}</div>
        </div>
        <div class="pos-card-actions">
          <button class="ghost-btn compact-btn" type="button" data-action="close-pos-modal">关闭</button>
        </div>
      </div>
      <div class="pos-modal-body">${body}</div>
    </div>
  `;
  document.body.appendChild(overlay);
}

function setCardMarkdownMode(overlay, mode) {
  const source = overlay.querySelector('[data-card-source]');
  const preview = overlay.querySelector('[data-card-preview]');
  if (!source || !preview) return;
  const showPreview = mode === 'preview';
  source.style.display = showPreview ? 'none' : '';
  preview.style.display = showPreview ? '' : 'none';
  overlay.querySelectorAll('[data-action="card-markdown-source"], [data-action="card-markdown-preview"]').forEach((button) => {
    const isActive = (showPreview && button.getAttribute('data-action') === 'card-markdown-preview')
      || (!showPreview && button.getAttribute('data-action') === 'card-markdown-source');
    button.classList.toggle('active', isActive);
  });
  if (showPreview && !preview.dataset.rendered) {
    if (window.AegisFlowMarkdown?.render) {
      window.AegisFlowMarkdown.render(preview, source.textContent || '');
      preview.dataset.rendered = '1';
    } else {
      preview.textContent = source.textContent || '';
    }
  }
}

async function deleteDailyCard(cardPath, title, sourceButton) {
  const label = title || cardPath;
  if (!window.confirm(`确认删除这张 Daily Reading 卡片？\n${label}`)) return;
  if (sourceButton) sourceButton.disabled = true;
  try {
    await fetchJson('/api/personal-os/daily-reading/card', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: cardPath })
    });
    const modal = document.querySelector('.pos-modal-overlay');
    if (modal) modal.remove();
    posQs('pos-run-status').textContent = `已删除：${cardPath}`;
    await refreshDashboard();
  } catch (error) {
    posQs('pos-run-status').textContent = `删除失败：${String(error.message || error).slice(0, 240)}`;
  } finally {
    if (sourceButton) sourceButton.disabled = false;
  }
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

/* ---- BotOps ---- */

function botopsCard(entry, kind = 'inbox') {
  const title = entry.command
    ? `/${entry.command} ${entry.args || ''}`.trim()
    : (entry.raw?.text || entry.text || entry.error || entry.title || entry.id || kind);
  const meta = [
    entry.platform,
    entry.status,
    entry.routing,
    entry.sourcePath,
    entry.createdAt ? new Date(entry.createdAt).toLocaleString('zh-CN') : ''
  ].filter(Boolean).join(' · ');
  return `
    <article class="pos-reading-card">
      <div class="dock-title-row">
        <strong>${posEscape(String(title).slice(0, 140))}</strong>
        <span class="status-chip ${entry.status === 'failed' ? 'closed' : entry.status === 'pending' ? 'awaiting-human' : 'consensus'}">${posEscape(entry.status || kind)}</span>
      </div>
      <div class="field-hint">${posEscape(meta)}</div>
    </article>
  `;
}

function renderBotOps(botops) {
  const status = posQs('botops-status');
  if (!status) return;
  const counts = botops?.counts || {};
  status.innerHTML = [
    `<div class="mini-row"><span>今日消息</span><strong>${counts.todayMessages || 0}</strong></div>`,
    `<div class="mini-row"><span>今日命令</span><strong>${counts.todayCommands || 0}</strong></div>`,
    `<div class="mini-row"><span>今日错误</span><strong>${counts.todayErrors || 0}</strong></div>`,
    `<div class="mini-row"><span>微信待确认</span><strong>${counts.pendingWechat || 0}</strong></div>`,
    `<div class="mini-row"><span>No Fallback</span><strong>${yesNo(botops?.policy?.noFallback)}</strong></div>`
  ].join('');
  const inbox = posQs('botops-inbox-list');
  if (inbox) {
    const latest = botops?.latestInbox || [];
    inbox.innerHTML = latest.length ? latest.map((entry) => botopsCard(entry, 'inbox')).join('') : '<div class="field-hint">暂无 Bot Inbox 消息。</div>';
  }
  const errors = posQs('botops-error-list');
  if (errors) {
    const latestErrors = botops?.latestErrors || [];
    errors.innerHTML = latestErrors.length ? latestErrors.map((entry) => botopsCard(entry, 'error')).join('') : '<div class="field-hint">暂无 BotOps 错误。</div>';
  }
  const channels = posQs('botops-channel-list');
  if (channels) {
    const list = botops?.channels || [];
    channels.innerHTML = list.length
      ? list.map((name) => `<div class="mini-row"><span>${posEscape(name)}</span><strong>active</strong></div>`).join('')
      : '<div class="field-hint">暂无活跃 channel。</div>';
  }
}

function renderMulticaBridge(multica) {
  const container = posQs('multica-status');
  if (!container) return;
  const counts = multica?.counts || {};
  const guardrails = multica?.guardrails || {};
  const latest = multica?.latestCompletions || [];
  const issue = multica?.latestIssues?.[0];
  container.innerHTML = [
    `<div class="mini-row"><span>Issue Handoffs</span><strong>${counts.issued || 0}</strong></div>`,
    `<div class="mini-row"><span>Completion Reports</span><strong>${counts.completions || 0}</strong></div>`,
    `<div class="mini-row"><span>Manual Publish Gate</span><strong>${yesNo(guardrails.publishRequiresHumanApproval)}</strong></div>`,
    issue ? `<div class="field-hint">Latest issue: ${posEscape(issue.title || issue.traceId)}</div>` : '',
    latest.length ? `<div class="field-hint">Latest writeback: ${posEscape(latest[0].issueId || latest[0].traceId)} · ${posEscape(latest[0].status || '')}</div>` : ''
  ].filter(Boolean).join('');
}

async function renderBotOpsRoute(route) {
  if (!route.startsWith('botops')) return;
  try {
    const [status, inbox, commands, errors, consensus] = await Promise.all([
      fetchJson('/api/personal-os/botops/status'),
      fetchJson('/api/personal-os/botops/inbox?limit=20'),
      fetchJson('/api/personal-os/botops/commands?limit=20'),
      fetchJson('/api/personal-os/botops/errors?limit=20'),
      fetchJson('/api/personal-os/botops/consensus?limit=20')
    ]);
    renderBotOps({
      ...status,
      latestInbox: route === 'botops-commands' ? commands.commands : inbox.inbox,
      latestErrors: errors.errors
    });
    const consensusList = posQs('botops-consensus-list');
    if (consensusList) {
      consensusList.innerHTML = (consensus.jobs || []).length
        ? (consensus.jobs || []).map((job) => botopsCard({
          id: job.id,
          raw: { text: job.question },
          status: job.status,
          routing: job.reportPath || job.code,
          createdAt: job.createdAt,
          sourcePath: job.reportPath
        }, 'consensus')).join('')
        : '<div class="field-hint">暂无共识任务。</div>';
    }
  } catch (error) {
    const errors = posQs('botops-error-list');
    if (errors) errors.innerHTML = `<div class="field-hint">BotOps 加载失败：${posEscape(String(error.message || error).slice(0, 240))}</div>`;
  }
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


async function renderSkillRegistry() {
  const container = posQs('skills-registry-status');
  if (!container) return;
  try {
    const data = await fetchJson('/api/personal-os/skills-registry');
    const approved = data.approved || [];
    const candidates = data.candidates || [];
    const rejected = data.rejected || [];
    container.innerHTML = `
      <div class="mini-row"><span>已批准</span><strong>${approved.length}</strong></div>
      <div class="mini-row"><span>候选</span><strong>${candidates.length}</strong></div>
      <div class="mini-row"><span>拒绝</span><strong>${rejected.length}</strong></div>
      <div class="field-hint">外部 skill 先登记、审查、分层；不自动下载、不自动执行。</div>
      ${approved.slice(0, 6).map((item) => `
        <div class="pos-reading-card">
          <div class="dock-title-row"><strong>${posEscape(item.name)}</strong><span class="status-chip consensus">${posEscape(item.priority || 'P?')}</span></div>
          <p>${posEscape(item.why || '')}</p>
          <div class="field-hint">${posEscape(item.integrationMode || '')}${item.sourceRow ? ` · Excel row ${posEscape(item.sourceRow)}` : ''}</div>
        </div>
      `).join('')}
    `;
  } catch (error) {
    container.innerHTML = `<div class="field-hint">Skills Registry 读取失败：${posEscape(String(error.message || error).slice(0, 240))}</div>`;
  }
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

/* ---- 客服诊断 Agent ---- */

function supportStatusClass(status) {
  if (status === 'ready') return 'consensus';
  if (status === 'needs-attention') return 'awaiting-human';
  return 'running';
}

function addSupportMessage(role, text, meta = '') {
  supportAgentState.messages.push({ role, text, meta, at: new Date().toISOString() });
  supportAgentState.messages = supportAgentState.messages.slice(-20);
  renderSupportChat();
}

function renderSupportChat() {
  const container = posQs('support-agent-chat');
  if (!container) return;
  container.innerHTML = supportAgentState.messages.length
    ? supportAgentState.messages.map((msg) => `
      <div class="support-message ${msg.role === 'user' ? 'from-user' : 'from-agent'}">
        <div>${posEscape(msg.text)}</div>
        ${msg.meta ? `<span>${posEscape(msg.meta)}</span>` : ''}
      </div>
    `).join('')
    : '<div class="field-hint">点“刷新诊断”先看系统状态。</div>';
  container.scrollTop = container.scrollHeight;
}

function localUsageGuide(data) {
  const statusText = data?.summary || '诊断数据还没有加载。';
  return [
    statusText,
    '上手路径：运行 npm start，打开 /personal-os，粘贴 GitHub URL，模型 profile 选 glm-5.1，点“拆解”，完成后点“查看拆解”。',
    '如果失败：打开这个客服页，点“排查拆解”，复制 diagnosticId 或查看 runtime/logs/personal-os 下的最新 jsonl。'
  ].join('\n\n');
}

function renderSupportDiagnostics(data) {
  const panel = posQs('support-agent-diagnostics');
  if (!panel) return;
  const logs = data?.files?.logs || [];
  const latestIngest = data?.diagnostics?.latestIngest;
  const errors = data?.diagnostics?.recentErrors || [];
  const docs = data?.files?.docs || [];
  const model = data?.models?.supportAgentProfile;
  posQs('support-agent-mood').textContent = data?.status === 'needs-attention' ? '需要处理' : '状态清醒';
  posQs('support-agent-model').textContent = model ? `${model.model} · ${model.hasKey ? 'key ready' : 'no key'}` : 'local fallback';
  panel.innerHTML = [
    `<div class="support-diagnostic-cell"><span>状态</span><strong class="status-chip ${supportStatusClass(data?.status)}">${posEscape(data?.status || 'unknown')}</strong></div>`,
    `<div class="support-diagnostic-cell"><span>Docs</span><strong>${docs.length}</strong></div>`,
    `<div class="support-diagnostic-cell"><span>日志</span><strong>${logs.length}</strong></div>`,
    `<div class="support-diagnostic-cell"><span>错误</span><strong>${errors.length}</strong></div>`,
    `<div class="support-diagnostic-cell wide"><span>最近拆解</span><strong>${posEscape(latestIngest ? `${latestIngest.event || '-'} · ${latestIngest.at || ''}` : '暂无')}</strong></div>`,
    `<div class="support-diagnostic-cell wide"><span>验收</span><strong>${posEscape(data?.acceptance?.overall || 'unknown')}</strong></div>`,
    `<div class="support-diagnostic-cell wide"><span>诊断日志</span><strong>${posEscape(data?.diagnosticsLog || '-')}</strong></div>`
  ].join('');
}

async function refreshSupportAgent({ announce = true } = {}) {
  const mascot = posQs('support-agent-mascot');
  if (mascot) mascot.classList.add('thinking');
  try {
    const data = await fetchJson('/api/personal-os/diagnostics?limit=60');
    supportAgentState.diagnostics = data;
    renderSupportDiagnostics(data);
    if (announce) addSupportMessage('agent', data.summary || '诊断已刷新。', 'local diagnostics');
  } catch (error) {
    addSupportMessage('agent', `诊断读取失败：${String(error.message || error).slice(0, 500)}`, 'error');
  } finally {
    if (mascot) mascot.classList.remove('thinking');
  }
}

async function askSupportAgent(message) {
  const clean = String(message || '').trim();
  if (!clean) return;
  addSupportMessage('user', clean);
  const mascot = posQs('support-agent-mascot');
  if (mascot) mascot.classList.add('thinking');
  try {
    const result = await fetchJson('/api/personal-os/support-agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: clean })
    });
    addSupportMessage('agent', result.reply || '没有返回内容。', `${result.model || 'local'} · ${result.mode || 'unknown'}`);
  } catch (error) {
    addSupportMessage('agent', `客服 Agent 失败：${String(error.message || error).slice(0, 600)}`, 'error');
  } finally {
    if (mascot) mascot.classList.remove('thinking');
  }
}


function setSupportDrawer(open, { announce = false } = {}) {
  supportAgentState.drawerOpen = !!open;
  const panel = posQs('support-agent-panel');
  const floatBtn = posQs('support-agent-float');
  if (panel) {
    panel.classList.toggle('is-open', supportAgentState.drawerOpen);
    panel.setAttribute('aria-hidden', supportAgentState.drawerOpen ? 'false' : 'true');
  }
  if (floatBtn) floatBtn.classList.toggle('is-open', supportAgentState.drawerOpen);
  if (supportAgentState.drawerOpen && !supportAgentState.diagnostics) {
    refreshSupportAgent({ announce }).catch(() => {});
  }
}

function toggleSupportDrawer() {
  setSupportDrawer(!supportAgentState.drawerOpen, { announce: true });
}

const ROUTE_PANEL_MAP = {
  overview: ['daily-reading-panel', 'components-panel', 'feishu-panel', 'botops-panel', 'multica-panel', 'learning-panel', 'product-loop-panel', 'learning-roadmap-panel', 'feynman-panel', 'teamops-panel', 'scheduler-panel', 'knowledge-stats-panel', 'recent-kb-panel'],
  'daily-reading': ['daily-reading-panel', 'recent-kb-panel'],
  books: ['book-digest-panel', 'daily-reading-panel'],
  sources: ['sources-panel', 'botops-panel', 'botops-inbox-panel'],
  knowledge: ['knowledge-stats-panel', 'recent-kb-panel', 'daily-reading-panel'],
  learning: ['learning-panel', 'learning-roadmap-panel', 'skills-registry-panel'],
  'product-loop': ['product-loop-panel', 'scheduler-panel'],
  feynman: ['feynman-panel', 'daily-reading-panel'],
  publishing: ['feynman-panel', 'recent-kb-panel'],
  'learning-roadmap': ['learning-roadmap-panel', 'learning-panel', 'skills-registry-panel'],
  teamops: ['teamops-panel', 'scheduler-panel'],
  components: ['components-panel', 'daily-reading-panel', 'skills-registry-panel'],
  feishu: ['feishu-panel', 'teamops-panel', 'scheduler-panel'],
  botops: ['botops-panel', 'botops-inbox-panel', 'botops-consensus-panel', 'botops-errors-panel', 'botops-channels-panel'],
  'botops-inbox': ['botops-panel', 'botops-inbox-panel', 'botops-channels-panel'],
  'botops-commands': ['botops-panel', 'botops-inbox-panel'],
  'botops-consensus': ['botops-panel', 'botops-consensus-panel'],
  'botops-trends': ['botops-panel', 'botops-inbox-panel', 'botops-channels-panel'],
  'botops-errors': ['botops-panel', 'botops-errors-panel'],
  'botops-channels': ['botops-panel', 'botops-channels-panel'],
  multica: ['multica-panel', 'botops-panel', 'teamops-panel', 'scheduler-panel'],
  'support-agent': ['daily-reading-panel', 'components-panel', 'feishu-panel', 'scheduler-panel'],
  visualization: ['visualization-panel', 'daily-reading-panel'],
  'daily-card': ['daily-reading-panel']
};

function configureVisiblePanels(route) {
  const allPanelIds = Object.values(ROUTE_PANEL_MAP).flat();
  const visible = new Set(ROUTE_PANEL_MAP[route] || ROUTE_PANEL_MAP.overview);
  for (const id of new Set(allPanelIds)) {
    const panel = posQs(id);
    if (!panel) continue;
    panel.style.display = visible.has(id) ? '' : 'none';
  }
}

function configureRoutePanels(route) {
  const grid = posQs('main-dashboard-grid');
  const ingestBand = posQs('ingest-band');
  const ingestVisibleRoutes = new Set(['overview', 'daily-reading', 'knowledge', 'components']);
  if (grid) grid.style.display = 'grid';
  if (ingestBand) ingestBand.style.display = ingestVisibleRoutes.has(route) ? 'block' : 'none';
  configureVisiblePanels(route);
  if (route === 'support-agent') setSupportDrawer(true, { announce: !supportAgentState.diagnostics });
}

/* ---- 主刷新 ---- */

async function refreshDashboard() {
  const route = routeName();
  configureRoutePanels(route);
  try {
    const data = await fetchJson('/api/personal-os/dashboard');
    renderOverview(data);
    renderCards(data.latest || []);
    renderFeishu(data.feishu || {});
    renderBotOps(data.botops || {});
    renderMulticaBridge(data.multicaBridge || {});
    renderLearning(data.learning || {});
    renderProductLoop(data.productLoop || {});
    renderFeynman(data.feynman || {});
    renderLearningRoadmap(data.learningRoadmap || {});
    renderTeamOps(data.teamOps || {});
    renderComponents(data.engineeringComponents || {});
    renderScheduler(data.scheduler || {});
    renderKnowledgeStats(data.knowledgeBase || {});
    await renderSkillRegistry();
    await renderRecentKnowledge();
    await renderSourceWatch();
    await renderBookList();

    // 可视化页面
    if (route === 'visualization') {
      await renderVisualization();
    }
    if (route.startsWith('botops')) {
      await renderBotOpsRoute(route);
    }
    if (route === 'daily-card') {
      const cardPath = new URLSearchParams(window.location.search).get('path') || '';
      if (cardPath && cardRouteState.openedPath !== cardPath) {
        cardRouteState.openedPath = cardPath;
        await showDailyCard(cardPath);
      }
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

/* ---- 拆解过程预览 ---- */

function stopIngestTracePolling() {
  if (ingestTraceState.pollTimer) {
    window.clearTimeout(ingestTraceState.pollTimer);
    ingestTraceState.pollTimer = null;
  }
}

function traceStatusClass(status) {
  if (status === 'completed') return 'consensus';
  if (status === 'failed-or-fallback') return 'awaiting-human';
  return 'running';
}

function traceEventClass(entry) {
  if (/error|fail|timeout/i.test(entry?.event || '') || entry?.error) return 'awaiting-human';
  if (/completed|response-ok|written|resolved/i.test(entry?.event || '')) return 'consensus';
  return 'running';
}

function compactTracePayload(entry) {
  const payload = {
    details: entry?.details || {},
    error: entry?.error || null,
    sourceLog: entry?.sourceLog || ''
  };
  const raw = JSON.stringify(payload, null, 2);
  return raw.length > 1800 ? `${raw.slice(0, 1800)}\n...` : raw;
}

function renderIngestTraceModal(data) {
  ingestTraceState.lastData = data;
  let overlay = document.querySelector('.ingest-trace-modal');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.className = 'pos-modal-overlay ingest-trace-modal';
    document.body.appendChild(overlay);
  }
  const entries = data?.entries || [];
  overlay.innerHTML = `
    <div class="pos-modal-dialog ingest-trace-dialog" role="dialog" aria-modal="true" aria-label="拆解过程日志">
      <div class="pos-modal-head">
        <div>
          <div class="minor-title">Ingest Trace</div>
          <h2>拆解过程</h2>
          <div class="field-hint">${posEscape(data?.clientTraceId || ingestTraceState.traceId || '-')}</div>
        </div>
        <div class="pos-card-actions">
          <span class="status-chip ${traceStatusClass(data?.status)}">${posEscape(data?.status || 'loading')}</span>
          <button class="ghost-btn compact-btn" type="button" data-action="refresh-ingest-trace" data-trace-id="${posEscape(data?.clientTraceId || ingestTraceState.traceId || '')}">刷新</button>
          <button class="ghost-btn compact-btn" type="button" data-action="close-pos-modal">关闭</button>
        </div>
      </div>
      <div class="pos-modal-body">
        <div class="ingest-trace-summary">${posEscape(data?.summary || '正在读取拆解链路日志…')}</div>
        <div class="ingest-trace-list">
          ${entries.length ? entries.map((entry, index) => `
            <article class="ingest-trace-item">
              <div class="ingest-trace-line">
                <span class="ingest-trace-index">${index + 1}</span>
                <span class="status-chip ${traceEventClass(entry)}">${posEscape(entry.event || '-')}</span>
                <strong>${posEscape(entry.scope || '-')}</strong>
                <time>${posEscape(entry.at ? new Date(entry.at).toLocaleTimeString('zh-CN', { hour12: false }) : '-')}</time>
              </div>
              <pre>${posEscape(compactTracePayload(entry))}</pre>
            </article>
          `).join('') : '<div class="field-hint">日志写入中，稍等一两秒再刷新。</div>'}
        </div>
      </div>
    </div>
  `;
}

async function loadIngestTrace(traceId, { poll = false } = {}) {
  const cleanTraceId = String(traceId || '').trim();
  if (!cleanTraceId) return null;
  ingestTraceState.traceId = cleanTraceId;
  try {
    const data = await fetchJson(`/api/personal-os/ingest-trace?clientTraceId=${encodeURIComponent(cleanTraceId)}&limit=180`);
    renderIngestTraceModal(data);
    if (poll && !data.complete) {
      stopIngestTracePolling();
      ingestTraceState.pollTimer = window.setTimeout(() => {
        loadIngestTrace(cleanTraceId, { poll: true });
      }, 1400);
    } else if (data.complete) {
      stopIngestTracePolling();
    }
    return data;
  } catch (error) {
    renderIngestTraceModal({
      ok: false,
      clientTraceId: cleanTraceId,
      status: 'failed-or-fallback',
      complete: true,
      summary: `拆解过程读取失败：${String(error.message || error).slice(0, 500)}`,
      entries: []
    });
    stopIngestTracePolling();
    return null;
  }
}

function openIngestTracePreview(traceId) {
  stopIngestTracePolling();
  ingestTraceState.traceId = String(traceId || '').trim();
  renderIngestTraceModal({
    ok: true,
    clientTraceId: ingestTraceState.traceId,
    status: 'running-or-waiting',
    complete: false,
    summary: '正在读取拆解链路日志…',
    entries: []
  });
  loadIngestTrace(ingestTraceState.traceId, { poll: true });
}

/* ---- 拆解参数配置 ---- */

const DEFAULT_INGEST_CONFIG = {
  llmTimeoutMs: 180000,
  llmMaxRetries: 1,
  defaultProfile: 'glm-5.1',
  defaultMode: 'engineering-decomposition',
  llmUnlimitedTimeout: false
};

function loadIngestConfig() {
  try {
    const raw = localStorage.getItem('aegisflow_ingest_config');
    if (!raw) return { ...DEFAULT_INGEST_CONFIG };
    const parsed = JSON.parse(raw);
    const llmUnlimitedTimeout = !!parsed.llmUnlimitedTimeout;
    return {
      llmTimeoutMs: llmUnlimitedTimeout ? 0 : Math.max(5000, Number(parsed.llmTimeoutMs) || DEFAULT_INGEST_CONFIG.llmTimeoutMs),
      llmMaxRetries: Math.max(0, Math.min(3, Number(parsed.llmMaxRetries ?? DEFAULT_INGEST_CONFIG.llmMaxRetries))),
      defaultProfile: String(parsed.defaultProfile || DEFAULT_INGEST_CONFIG.defaultProfile).trim() || DEFAULT_INGEST_CONFIG.defaultProfile,
      defaultMode: String(parsed.defaultMode || DEFAULT_INGEST_CONFIG.defaultMode).trim() || DEFAULT_INGEST_CONFIG.defaultMode,
      llmUnlimitedTimeout
    };
  } catch (_) {
    return { ...DEFAULT_INGEST_CONFIG };
  }
}

function saveIngestConfig(config) {
  try {
    localStorage.setItem('aegisflow_ingest_config', JSON.stringify(config));
  } catch (_) { /* quota exceeded, ignore */ }
}

function applyIngestConfigToUI(config) {
  const profileSelect = posQs('ingest-profile-select');
  const modeSelect = posQs('ingest-mode-select');
  if (profileSelect) {
    const exists = Array.from(profileSelect.options).some((opt) => opt.value === config.defaultProfile);
    if (exists) profileSelect.value = config.defaultProfile;
  }
  if (modeSelect) {
    const exists = Array.from(modeSelect.options).some((opt) => opt.value === config.defaultMode);
    if (exists) modeSelect.value = config.defaultMode;
  }
}

function renderConfigPanel() {
  const panel = posQs('support-agent-config');
  if (!panel) return;
  const config = loadIngestConfig();
  const profiles = supportAgentState.diagnostics?.models?.profiles || [];
  const profileOptions = profiles.length
    ? profiles.map((p) => `<option value="${posEscape(p.profile)}" ${p.profile === config.defaultProfile ? 'selected' : ''}>${posEscape(p.profile)}${p.enabled ? '' : ' (disabled)'}</option>`).join('')
    : ['glm-5.1', 'deepseek-v3.2', 'deepseek-v3.2-thinking', 'glm-4.7', 'minimax-m2.1', 'kimi-k2.5', 'glm-5', 'minimax-m2.5', 'minimax-m2.7', 'repo-analyzer', 'engineering-decomposer']
        .map((p) => `<option value="${p}" ${p === config.defaultProfile ? 'selected' : ''}>${p}</option>`).join('');

  panel.innerHTML = `
    <div class="config-title">拆解参数配置</div>
    <div class="ingest-config-grid">
      <div class="ingest-config-field">
        <label for="cfg-llm-timeout">LLM 请求超时 (ms)</label>
        <input id="cfg-llm-timeout" type="number" min="5000" step="5000" value="${config.llmUnlimitedTimeout ? '' : config.llmTimeoutMs}" ${config.llmUnlimitedTimeout ? 'disabled' : ''} />
        <label class="ingest-config-checkbox"><input id="cfg-llm-unlimited" type="checkbox" ${config.llmUnlimitedTimeout ? 'checked' : ''} /> 不限超时</label>
      </div>
      <div class="ingest-config-field">
        <label for="cfg-llm-retries">最大重试次数</label>
        <input id="cfg-llm-retries" type="number" min="0" max="3" step="1" value="${config.llmMaxRetries}" />
      </div>
      <div class="ingest-config-field">
        <label for="cfg-default-profile">默认模型 Profile</label>
        <select id="cfg-default-profile">${profileOptions}</select>
      </div>
      <div class="ingest-config-field">
        <label for="cfg-default-mode">默认拆解模式</label>
        <select id="cfg-default-mode">
          <option value="engineering-decomposition" ${config.defaultMode === 'engineering-decomposition' ? 'selected' : ''}>工程拆解</option>
          <option value="wiki" ${config.defaultMode === 'wiki' ? 'selected' : ''}>Wiki 页面</option>
        </select>
      </div>
    </div>
    <div class="ingest-config-actions">
      <button id="cfg-save-btn" class="teal-btn compact-btn" type="button">保存并应用</button>
      <button id="cfg-reset-btn" class="ghost-btn compact-btn" type="button">恢复默认</button>
      <span class="save-hint">配置保存在浏览器 localStorage 中</span>
    </div>
  `;

  // 不限超时复选框联动：勾选后禁用数字输入，取消勾选后恢复
  const unlimitedCheckbox = posQs('cfg-llm-unlimited');
  const timeoutInput = posQs('cfg-llm-timeout');
  if (unlimitedCheckbox && timeoutInput) {
    unlimitedCheckbox.addEventListener('change', () => {
      timeoutInput.disabled = unlimitedCheckbox.checked;
      if (unlimitedCheckbox.checked) {
        timeoutInput.value = '';
      } else if (!timeoutInput.value) {
        timeoutInput.value = DEFAULT_INGEST_CONFIG.llmTimeoutMs;
      }
    });
  }

  posQs('cfg-save-btn')?.addEventListener('click', () => {
    const unlimited = posQs('cfg-llm-unlimited')?.checked || false;
    const newConfig = {
      llmTimeoutMs: unlimited ? 0 : (Number(posQs('cfg-llm-timeout').value) || DEFAULT_INGEST_CONFIG.llmTimeoutMs),
      llmMaxRetries: Number(posQs('cfg-llm-retries').value) ?? DEFAULT_INGEST_CONFIG.llmMaxRetries,
      defaultProfile: posQs('cfg-default-profile').value || DEFAULT_INGEST_CONFIG.defaultProfile,
      defaultMode: posQs('cfg-default-mode').value || DEFAULT_INGEST_CONFIG.defaultMode,
      llmUnlimitedTimeout: unlimited
    };
    saveIngestConfig(newConfig);
    applyIngestConfigToUI(newConfig);
    const timeoutDisplay = newConfig.llmTimeoutMs === 0 ? '不限' : `${(newConfig.llmTimeoutMs / 1000).toFixed(0)}s`;
    addSupportMessage('agent', `配置已保存：超时 ${timeoutDisplay} · 重试 ${newConfig.llmMaxRetries} 次 · Profile ${newConfig.defaultProfile} · 模式 ${newConfig.defaultMode}`, 'config');
  });

  posQs('cfg-reset-btn')?.addEventListener('click', () => {
    saveIngestConfig(DEFAULT_INGEST_CONFIG);
    applyIngestConfigToUI(DEFAULT_INGEST_CONFIG);
    renderConfigPanel();
    addSupportMessage('agent', '配置已恢复为默认值。', 'config');
  });
}

function toggleConfigPanel() {
  const panel = posQs('support-agent-config');
  if (!panel) return;
  const isVisible = panel.style.display !== 'none';
  if (isVisible) {
    panel.style.display = 'none';
  } else {
    panel.style.display = 'block';
    renderConfigPanel();
  }
}

/* ---- URL 拆解 ---- */

async function runIngestUrl() {
  const input = posQs('ingest-url-input');
  const modeSelect = posQs('ingest-mode-select');
  const profileSelect = posQs('ingest-profile-select');
  const button = posQs('ingest-url-btn');
  const resultDiv = posQs('ingest-result');
  const url = input.value.trim();
  if (!url) {
    resultDiv.textContent = '请输入 URL';
    return;
  }
  const config = loadIngestConfig();
  const clientTraceId = createIngestTraceId();
  button.disabled = true;
  resultDiv.innerHTML = `正在拆解… ${ingestTraceButtonHtml(clientTraceId)}`;
  try {
    const result = await fetchJson('/api/personal-os/ingest-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url,
        mode: modeSelect.value,
        profile: profileSelect?.value || config.defaultProfile,
        llmTimeoutMs: config.llmTimeoutMs,
        llmMaxRetries: config.llmMaxRetries,
        clientTraceId
      })
    });
    const cardPath = result.cardPath || result.outputPath || result.ingestedPath || '';
    const traceId = result.clientTraceId || clientTraceId;
    resultDiv.innerHTML = cardPath
      ? `拆解完成 → ${posEscape(cardPath)} <button class="ghost-btn compact-btn" type="button" data-action="view-ingest-result" data-card-path="${posEscape(cardPath)}">查看拆解</button>${ingestTraceButtonHtml(traceId)}<span class="field-hint"> diagnosticId: ${posEscape(result.diagnosticId || '-')}</span>`
      : `拆解完成 ${ingestTraceButtonHtml(traceId)}`;
    input.value = '';
    const traceModalOpen = Boolean(document.querySelector('.ingest-trace-modal'));
    await refreshDashboard();
    if (cardPath && !traceModalOpen) {
      await showDailyCard(cardPath);
    }
  } catch (error) {
    resultDiv.innerHTML = `拆解失败：${posEscape(String(error.message || error).slice(0, 700))} ${ingestTraceButtonHtml(clientTraceId)} <button class="ghost-btn compact-btn" type="button" data-action="open-support-agent">打开客服 Agent</button>`;
  } finally {
    button.disabled = false;
  }
}


async function runLocalRepoIngest() {
  const input = posQs('ingest-local-path-input');
  const profileSelect = posQs('ingest-profile-select');
  const button = posQs('ingest-local-btn');
  const resultDiv = posQs('ingest-result');
  const repoPath = String(input?.value || '').trim();
  if (!repoPath) {
    resultDiv.textContent = '请输入本地仓库路径';
    return;
  }
  const config = loadIngestConfig();
  const clientTraceId = createIngestTraceId();
  if (button) button.disabled = true;
  resultDiv.innerHTML = `正在深读本地仓库… ${ingestTraceButtonHtml(clientTraceId)}`;
  try {
    const result = await fetchJson('/api/personal-os/ingest-local-repo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: repoPath,
        profile: profileSelect?.value || config.defaultProfile,
        llmTimeoutMs: config.llmTimeoutMs,
        llmMaxRetries: config.llmMaxRetries,
        clientTraceId
      })
    });
    const cardPath = result.cardPath || result.outputPath || '';
    const traceId = result.clientTraceId || clientTraceId;
    resultDiv.innerHTML = cardPath
      ? `本地仓库深读完成 → ${posEscape(cardPath)} <button class="ghost-btn compact-btn" type="button" data-action="view-ingest-result" data-card-path="${posEscape(cardPath)}">查看拆解</button>${ingestTraceButtonHtml(traceId)}<span class="field-hint"> diagnosticId: ${posEscape(result.diagnosticId || '-')}</span>`
      : `本地仓库深读完成 ${ingestTraceButtonHtml(traceId)}`;
    if (input) input.value = '';
    await refreshDashboard();
    if (cardPath) await showDailyCard(cardPath);
  } catch (error) {
    resultDiv.innerHTML = `本地仓库深读失败：${posEscape(String(error.message || error).slice(0, 700))} ${ingestTraceButtonHtml(clientTraceId)} <button class="ghost-btn compact-btn" type="button" data-action="open-support-agent">打开客服 Agent</button>`;
  } finally {
    if (button) button.disabled = false;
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

const bookUploadBtn = posQs('book-upload-btn');
if (bookUploadBtn) {
  bookUploadBtn.addEventListener('click', uploadBookPdf);
}

const bookModeSimpleBtn = posQs('book-mode-simple');
if (bookModeSimpleBtn) {
  bookModeSimpleBtn.addEventListener('click', () => applyBookPipelineMode('simple'));
}

const bookModeSpineBtn = posQs('book-mode-spine');
if (bookModeSpineBtn) {
  bookModeSpineBtn.addEventListener('click', () => applyBookPipelineMode('spine'));
}

const bookListRefreshBtn = posQs('book-list-refresh-btn');
if (bookListRefreshBtn) {
  bookListRefreshBtn.addEventListener('click', renderBookList);
}

const sourceAddBtn = posQs('source-add-btn');
if (sourceAddBtn) {
  sourceAddBtn.addEventListener('click', addSourceWatch);
}

const sourceRunBtn = posQs('source-run-btn');
if (sourceRunBtn) {
  sourceRunBtn.addEventListener('click', runSourceWatchOnce);
}

const localIngestBtn = posQs('ingest-local-btn');
if (localIngestBtn) {
  localIngestBtn.addEventListener('click', runLocalRepoIngest);
}

const localIngestInput = posQs('ingest-local-path-input');
if (localIngestInput) {
  localIngestInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runLocalRepoIngest();
  });
}

const ingestInput = posQs('ingest-url-input');
if (ingestInput) {
  ingestInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runIngestUrl();
  });
}

document.addEventListener('click', async (event) => {
  const actionNode = event.target.closest('[data-action]');
  if (!actionNode) return;
  const action = actionNode.getAttribute('data-action');
  if (action === 'close-pos-modal') {
    const modal = actionNode.closest('.pos-modal-overlay');
    if (modal?.classList.contains('ingest-trace-modal')) stopIngestTracePolling();
    modal?.remove();
    return;
  }
  if (action === 'open-support-agent') {
    setSupportDrawer(true, { announce: true });
    return;
  }
  if (action === 'view-ingest-trace') {
    const traceId = actionNode.getAttribute('data-trace-id');
    if (!traceId) return;
    openIngestTracePreview(traceId);
    return;
  }
  if (action === 'refresh-ingest-trace') {
    const traceId = actionNode.getAttribute('data-trace-id') || ingestTraceState.traceId;
    await loadIngestTrace(traceId, { poll: true });
    return;
  }
  if (action === 'view-daily-card' || action === 'view-ingest-result') {
    const cardPath = actionNode.getAttribute('data-card-path');
    if (!cardPath) return;
    actionNode.disabled = true;
    try {
      await showDailyCard(cardPath);
    } catch (error) {
      posQs('pos-run-status').textContent = `打开失败：${String(error.message || error).slice(0, 240)}`;
    } finally {
      actionNode.disabled = false;
    }
    return;
  }
  if (action === 'card-markdown-source' || action === 'card-markdown-preview') {
    const modal = actionNode.closest('.pos-modal-overlay');
    if (modal) setCardMarkdownMode(modal, action === 'card-markdown-preview' ? 'preview' : 'source');
    return;
  }
  if (action === 'delete-daily-card') {
    const cardPath = actionNode.getAttribute('data-card-path');
    if (!cardPath) return;
    await deleteDailyCard(cardPath, actionNode.getAttribute('data-card-title'), actionNode);
    return;
  }
  if (action === 'view-book-detail') {
    const bookId = actionNode.getAttribute('data-book-id');
    if (bookId) await showBookDetail(bookId);
    return;
  }
  if (action === 'start-spine-digest') {
    const bookId = actionNode.getAttribute('data-book-id');
    if (bookId) await startSpineDigest(bookId);
    return;
  }
  if (action === 're-digest-book') {
    const bookId = actionNode.getAttribute('data-book-id');
    if (bookId) await reDigestBook(bookId);
    return;
  }
  if (action === 'delete-book') {
    const bookId = actionNode.getAttribute('data-book-id');
    if (bookId) await deleteBook(bookId);
    return;
  }
  if (action === 'view-feynman-card') {
    const cardPath = actionNode.getAttribute('data-card-path');
    if (cardPath) await showBookArtifact(cardPath);
    return;
  }
  if (action === 'view-book-artifact' || action === 'view-mermaid-bundle') {
    const artifactPath = actionNode.getAttribute('data-card-path');
    if (artifactPath) await showBookArtifact(artifactPath);
    return;
  }
});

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

const supportFloatBtn = posQs('support-agent-float');
if (supportFloatBtn) {
  supportFloatBtn.addEventListener('click', toggleSupportDrawer);
}

const supportHeaderBtn = posQs('support-agent-open-header');
if (supportHeaderBtn) {
  supportHeaderBtn.addEventListener('click', () => setSupportDrawer(true, { announce: true }));
}

const supportRefreshBtn = posQs('support-refresh-btn');
if (supportRefreshBtn) {
  supportRefreshBtn.addEventListener('click', async () => {
    await refreshSupportAgent({ announce: true });
  });
}

const supportIngestBtn = posQs('support-ingest-btn');
if (supportIngestBtn) {
  supportIngestBtn.addEventListener('click', async () => {
    await refreshSupportAgent({ announce: false });
    const data = supportAgentState.diagnostics;
    const latest = data?.diagnostics?.latestIngest;
    addSupportMessage('agent', latest
      ? `最近拆解事件：${latest.event || '-'}\n日志：${data.diagnosticsLog}\n优先看 diagnosticId、profile、analysisMode、stdoutTail、stderrTail。`
      : '还没有拆解事件。先在总览页粘贴一个 GitHub URL 运行拆解，再回到这里刷新。', 'ingest check');
  });
}

const supportUsageBtn = posQs('support-usage-btn');
if (supportUsageBtn) {
  supportUsageBtn.addEventListener('click', async () => {
    if (!supportAgentState.diagnostics) await refreshSupportAgent({ announce: false });
    addSupportMessage('agent', localUsageGuide(supportAgentState.diagnostics), 'usage');
  });
}

const supportConfigBtn = posQs('support-config-btn');
if (supportConfigBtn) {
  supportConfigBtn.addEventListener('click', () => {
    if (!supportAgentState.diagnostics) {
      refreshSupportAgent({ announce: false }).then(() => toggleConfigPanel()).catch(() => toggleConfigPanel());
    } else {
      toggleConfigPanel();
    }
  });
}

const supportMascot = posQs('support-agent-mascot');
if (supportMascot) {
  supportMascot.addEventListener('click', () => {
    supportMascot.classList.toggle('excited');
    addSupportMessage('agent', supportMascot.classList.contains('excited') ? '我在，点刷新诊断就能开始排查。' : '收到，我先保持安静。', 'mascot');
  });
}

const supportSendBtn = posQs('support-agent-send');
if (supportSendBtn) {
  supportSendBtn.addEventListener('click', async () => {
    const input = posQs('support-agent-input');
    const message = input?.value || '';
    if (input) input.value = '';
    await askSupportAgent(message);
  });
}

const supportInput = posQs('support-agent-input');
if (supportInput) {
  supportInput.addEventListener('keydown', async (event) => {
    if (event.key !== 'Enter') return;
    const message = supportInput.value;
    supportInput.value = '';
    await askSupportAgent(message);
  });
}

/* ---- 初始化 ---- */

applyIngestConfigToUI(loadIngestConfig());
applyBookPipelineMode(localStorage.getItem(BOOK_PIPELINE_MODE_KEY) || DEFAULT_BOOK_PIPELINE_MODE);
refreshDashboard().catch((error) => {
  posQs('pos-run-status').textContent = `看板加载失败：${String(error.message || error).slice(0, 160)}`;
});
