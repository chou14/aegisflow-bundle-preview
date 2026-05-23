/* AegisFlow - Markdown 预览模块 */
(function () {
  'use strict';

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sanitizeHtml(html) {
    // 移除 script 标签
    html = html.replace(/<script[\s\S]*?<\/script>/gi, '');
    // 移除 on* 事件处理器
    html = html.replace(/\son\w+\s*=\s*"[^"]*"/gi, '');
    html = html.replace(/\son\w+\s*=\s*'[^']*'/gi, '');
    // 移除 javascript: URL
    html = html.replace(/href\s*=\s*"javascript:[^"]*"/gi, 'href="#"');
    return html;
  }

  function parseMarkdownBlocks(md) {
    // 简易地识别 mermaid 代码块，保留 `<code>` 包裹的原始内容
    const mermaidBlocks = [];
    let index = 0;

    const processed = md.replace(/```mermaid\n([\s\S]*?)```/g, function (match, code) {
      const id = 'mmd-' + (index++);
      mermaidBlocks.push({ id: id, code: code.trim() });
      return '<div class="mermaid" id="' + id + '">' + escapeHtml(code.trim()) + '</div>';
    });

    return { html: processed, mermaidBlocks: mermaidBlocks };
  }

  // 简易 Markdown → HTML（用于前端快速预览，不做完整解析）
  function simpleMarkdownToHtml(md) {
    if (!md) return '';

    let html = md;

    // Frontmatter
    html = html.replace(/^---\n([\s\S]*?)\n---/, function (match, fm) {
      let fmHtml = '<details class="frontmatter-details"><summary class="frontmatter-toggle">📋 Frontmatter</summary>';
      fmHtml += '<div class="frontmatter-content"><pre>' + escapeHtml(fm) + '</pre></div></details>';
      return fmHtml;
    });

    // Mermaid 代码块（先处理，避免被其他规则影响）
    let mermaidIndex = 0;
    html = html.replace(/```mermaid\n([\s\S]*?)```/g, function (match, code) {
      const id = 'mmd-' + (mermaidIndex++);
      return '<div class="mermaid-block"><div class="mermaid" id="' + id + '">' + escapeHtml(code.trim()) + '</div></div>';
    });

    // 其他代码块
    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, function (match, lang, code) {
      return '<pre><code class="language-' + (lang || '') + '">' + escapeHtml(code) + '</code></pre>';
    });

    // 行内代码
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

    // 标题
    html = html.replace(/^#### (.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');

    // 粗体和斜体
    html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

    // 链接
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

    // 图片
    html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" />');

    // 引用块
    html = html.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>');
    html = html.replace(/^> (.+)$/gm, '<blockquote>$1</blockquote>');
    // 合并相邻 blockquote
    html = html.replace(/<\/blockquote>\n<blockquote>/g, '\n');

    // 水平线
    html = html.replace(/^---$/gm, '<hr />');

    // 无序列表
    html = html.replace(/^[\-\*] (.+)$/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*<\/li>)\n(?!<li>)/g, '$1</ul>\n');
    html = html.replace(/(?<!<\/ul>\n)(<li>.*<\/li>)/, '<ul>\n$1');

    // 有序列表
    html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');

    // 段落：非标签开头的连续行
    html = html.replace(/^(?!<[a-zA-Z/!])(.+)$/gm, '<p>$1</p>');
    // 清理段落内嵌标签被拆开的情况
    html = html.replace(/<p><(h[1-6]|ul|ol|li|blockquote|pre|hr|table)/g, '<$1');
    html = html.replace(/<\/(h[1-6]|ul|ol|blockquote|table)><\/p>/g, '</$1>');

    // 清理空段落
    html = html.replace(/<p>\s*<\/p>/g, '');

    // 表格（简易支持）
    html = html.replace(/^\|(.+)\|\n\|[-| :]+\|\n((?:\|.+\|\n?)+)/gm, function (match, header, rows) {
      var headers = header.split('|').filter(Boolean).map(function (h) { return '<th>' + h.trim() + '</th>'; }).join('');
      var bodyRows = rows.trim().split('\n').map(function (row) {
        var cells = row.split('|').filter(Boolean).map(function (c) { return '<td>' + c.trim() + '</td>'; }).join('');
        return '<tr>' + cells + '</tr>';
      }).join('\n');
      return '<table><thead><tr>' + headers + '</tr></thead><tbody>' + bodyRows + '</tbody></table>';
    });

    return sanitizeHtml(html);
  }

  function renderMarkdown(container, markdown) {
    var html = simpleMarkdownToHtml(markdown);
    container.innerHTML = html;

    // 渲染 Mermaid
    if (window.AegisFlowMermaid && typeof window.AegisFlowMermaid.renderAll === 'function') {
      window.AegisFlowMermaid.renderAll(container);
    }
  }

  window.AegisFlowMarkdown = {
    render: renderMarkdown,
    sanitize: sanitizeHtml
  };
})();
