/* AegisFlow - Theme Manager */
(function () {
  'use strict';

  const STORAGE_KEY = 'aegisflow-theme';
  const DARK = 'dark';
  const LIGHT = 'light';

  function getSystemPreference() {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? DARK : LIGHT;
  }

  function getStoredTheme() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch (_) {
      return null;
    }
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
  }

  function persistTheme(theme) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch (_) {
      // ignore
    }
  }

  function initTheme() {
    const stored = getStoredTheme();
    const theme = stored || getSystemPreference();
    applyTheme(theme);
  }

  function toggleTheme() {
    const current = document.documentElement.dataset.theme || LIGHT;
    const next = current === DARK ? LIGHT : DARK;
    applyTheme(next);
    persistTheme(next);
    return next;
  }

  // 初始化
  initTheme();

  // 监听系统主题变更
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function (e) {
    const stored = getStoredTheme();
    if (!stored) {
      applyTheme(e.matches ? DARK : LIGHT);
    }
  });

  window.AegisFlowTheme = {
    init: initTheme,
    toggle: toggleTheme,
    get current() {
      return document.documentElement.dataset.theme || LIGHT;
    }
  };

  // 创建全局主题切换按钮
  function createThemeToggle() {
    const btn = document.createElement('button');
    btn.id = 'theme-toggle-btn';
    btn.className = 'ghost-btn compact-btn';
    btn.type = 'button';
    btn.title = '切换深色/浅色主题';
    btn.textContent = '🌙';
    btn.addEventListener('click', function () {
      const next = window.AegisFlowTheme.toggle();
      btn.textContent = next === DARK ? '☀️' : '🌙';

      // 重新渲染 Mermaid
      if (window.AegisFlowMermaid && typeof window.AegisFlowMermaid.rerender === 'function') {
        window.AegisFlowMermaid.rerender();
      }
    });

    const headerActions = document.querySelector('.pos-actions');
    if (headerActions) {
      headerActions.prepend(btn);
    }

    // 初始图标
    const current = window.AegisFlowTheme.current;
    btn.textContent = current === DARK ? '☀️' : '🌙';
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', createThemeToggle);
  } else {
    createThemeToggle();
  }
})();
