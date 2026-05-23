/* AegisFlow - Mermaid 渲染器 */
(function () {
  'use strict';

  let mermaidReady = false;

  function initMermaid() {
    if (typeof mermaid === 'undefined') {
      console.warn('mermaid.js 未加载');
      return;
    }

    const theme = (document.documentElement.dataset.theme === 'dark') ? 'dark' : 'default';
    mermaid.initialize({
      startOnLoad: false,
      theme: theme,
      securityLevel: 'loose',
      flowchart: {
        useMaxWidth: true,
        htmlLabels: true
      }
    });
    mermaidReady = true;
  }

  function renderBlock(container) {
    if (!mermaidReady) {
      initMermaid();
    }
    if (typeof mermaid === 'undefined') {
      container.innerHTML = '<div class="mermaid-error">mermaid.js 未加载</div>';
      return Promise.resolve();
    }

    const code = container.textContent || '';
    if (!code.trim()) {
      container.innerHTML = '<div class="mermaid-error">Mermaid 代码为空</div>';
      return Promise.resolve();
    }

    const id = 'mermaid-' + Math.random().toString(36).slice(2, 10);

    return mermaid.render(id, code).then(function (result) {
      container.innerHTML = result.svg;
    }).catch(function (err) {
      container.innerHTML = '<div class="mermaid-error">Mermaid 渲染失败: ' + (err.message || err) + '</div>';
      console.error('Mermaid render error:', err);
    });
  }

  function renderAll(parent) {
    parent = parent || document;
    const blocks = parent.querySelectorAll('.mermaid:not([data-processed])');
    const promises = [];
    blocks.forEach(function (block) {
      block.dataset.processed = 'true';
      promises.push(renderBlock(block));
    });
    return Promise.all(promises);
  }

  function rerenderAll() {
    const blocks = document.querySelectorAll('.mermaid[data-processed]');
    blocks.forEach(function (block) {
      block.dataset.processed = null;
      block.innerHTML = block.dataset.originalCode || '';
    });
    initMermaid();
    return renderAll();
  }

  initMermaid();

  window.AegisFlowMermaid = {
    renderBlock: renderBlock,
    renderAll: renderAll,
    rerender: rerenderAll
  };

  // 自动渲染页面中已有的 mermaid 块
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      renderAll();
    });
  } else {
    setTimeout(function () {
      renderAll();
    }, 100);
  }
})();
