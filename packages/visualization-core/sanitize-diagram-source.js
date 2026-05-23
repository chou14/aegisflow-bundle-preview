/**
 * Diagram source sanitizer — 清洗 Mermaid / PlantUML / D2 源码中可能引发渲染失败的内容。
 */
'use strict';

/**
 * 清洗 Mermaid 源码：
 * - 移除 HTML 标签
 * - 统一换行符
 * - 确保首行是引擎声明
 */
function sanitizeMermaid(source) {
  if (!source || typeof source !== 'string') return '';
  let cleaned = source
    .replace(/<[^>]*>/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  // 如果第一行不含 mermaid 关键字，不强制插入（前端 CDN 会自动处理）
  return cleaned;
}

/**
 * 清洗 PlantUML 源码：
 * - 确保 @startuml / @enduml 包裹
 */
function sanitizePlantUML(source) {
  if (!source || typeof source !== 'string') return '';
  let cleaned = source
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if (!cleaned.startsWith('@startuml')) {
    cleaned = '@startuml\n' + cleaned;
  }
  if (!cleaned.endsWith('@enduml')) {
    cleaned = cleaned + '\n@enduml';
  }
  return cleaned;
}

/**
 * 清洗 D2 源码：
 * - 移除首尾空白
 */
function sanitizeD2(source) {
  if (!source || typeof source !== 'string') return '';
  return source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
}

/**
 * 通用清洗入口。
 */
function sanitize(source, engine) {
  switch (engine) {
    case 'mermaid':
      return sanitizeMermaid(source);
    case 'plantuml':
      return sanitizePlantUML(source);
    case 'd2':
      return sanitizeD2(source);
    default:
      return String(source || '').trim();
  }
}

module.exports = { sanitize, sanitizeMermaid, sanitizePlantUML, sanitizeD2 };
