/**
 * Book Digest Worker — 主入口。
 * 书籍上传接收 → PDF 预处理 → SpineDigest 拆解 → .sdpub 解析 → 结构化输出。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const logger = require('./logger');
const pdfPreprocessor = require('./pdf-preprocessor');
const spineRunner = require('./spine-runner');
const sdpubParser = require('./sdpub-parser');
const mermaidGenerator = require('./mermaid-generator');
const curriculumBuilder = require('./curriculum-builder');
const feynmanFiller = require('./feynman-filler');

function nowIso() {
  return new Date().toISOString();
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

/**
 * 加载 SpineDigest 费曼 prompt 模板。
 */
function loadSpinePrompt(root, promptOverride) {
  if (promptOverride) return promptOverride;
  const defaultPath = path.join(root, 'prompts', 'book-digest', 'default-spine-prompt.md');
  if (fs.existsSync(defaultPath)) {
    return fs.readFileSync(defaultPath, 'utf8').trim();
  }
  return '采用费曼学习法：用最简单的话解释核心概念，像教给小学生一样；找出知识盲点、提供生活类比、练习题；提取关键知识单元，确保全面覆盖。';
}

/**
 * 加载 book-digest 配置。
 */
function loadConfig(root) {
  const configPath = path.join(root, 'config', 'book-digest', 'providers.local.json');
  if (fs.existsSync(configPath)) {
    try { return JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch (_) { /* 降级 */ }
  }
  const examplePath = path.join(root, 'config', 'book-digest', 'providers.example.json');
  if (fs.existsSync(examplePath)) {
    try { return JSON.parse(fs.readFileSync(examplePath, 'utf8')); } catch (_) { /* 降级 */ }
  }
  return {};
}

/**
 * 完整的书籍拆解管道。
 * @param {object} options
 * @param {string} options.root - 项目根目录
 * @param {string} options.filePath - 上传的文件绝对路径
 * @param {string} options.title - 书籍标题
 * @param {string} options.bookId - 唯一标识
 * @param {string} [options.promptOverride] - 自定义 prompt
 * @param {string} [options.learningGoal] - 学习目标
 * @param {string} [options.traceId] - 本次拆解链路标识
 * @returns {object} 拆解结果
 */
async function digestBook({ root, filePath, title, bookId, promptOverride, learningGoal, traceId, onProgress }) {
  const config = loadConfig(root);
  const textsDir = path.join(root, 'runtime', 'book-digest', 'texts');
  ensureDir(textsDir);

  const ext = path.extname(filePath).toLowerCase();
  let inputForSpine = filePath;
  let preprocessingDone = false;

  logger.log({
    root,
    op: 'digest.start',
    bookId,
    status: 'ok',
    traceId,
    extra: {
      title,
      learning_goal: learningGoal || '',
      input_path: path.relative(root, filePath),
      input_ext: ext || 'unknown'
    }
  });

  // 阶段 1：PDF 预处理（pdfplumber → pdftotext → literal scan）
  //   如果已存在提取好的 .txt 文件，跳过预处理
  if (ext === '.pdf') {
    const txtCandidate = path.join(textsDir, `${path.basename(filePath, '.pdf')}.txt`);
    if (fs.existsSync(txtCandidate) && fs.statSync(txtCandidate).size > 500) {
      logger.log({ root, op: 'preprocess.skip', bookId, status: 'ok', traceId, extra: { reason: 'txt_exists', path: path.relative(root, txtCandidate) } });
      inputForSpine = txtCandidate;
      preprocessingDone = true;
    } else {
      logger.log({ root, op: 'preprocess.start', bookId, status: 'ok', traceId, extra: { from: 'pdf' } });
      const result = pdfPreprocessor.preprocessPdf({
        root,
        inputPath: filePath,
        outputDir: textsDir,
        traceId,
        config: config.spinedigest || config.pdf_craft || {}
      });
      inputForSpine = result.epubPath; // 本地模式返回 .txt 路径
      preprocessingDone = true;
    }
  } else if (ext === '.txt' || ext === '.md') {
    // 非 PDF 文件直接作为 SpineDigest 输入
    inputForSpine = filePath;
  }

  // 阶段 2：SpineDigest 拆解（带 LLM 深度拆解）
  const prompt = loadSpinePrompt(root, promptOverride);
  logger.log({ root, op: 'spine.digest.start', bookId, status: 'ok', traceId });

  // 封装 onProgress 回调：同时回调调用方并记录阶段信息
  const spineProgress = onProgress
    ? (done, total) => {
        onProgress({ phase: 'spine_digest', done, total, message: `LLM 深度拆解 ${done}/${total}` });
      }
    : null;

  const spineResult = await spineRunner.runSpineDigest({
    root,
    inputPath: inputForSpine,
    outputDir: textsDir,
    prompt,
    config: config.spinedigest || {},
    onProgress: spineProgress,
    traceId
  });

  // 阶段 3：.sdpub 解析
  if (onProgress) onProgress({ phase: 'sdpub_parse', done: 0, total: 1, message: '解析拆解产物…' });
  const { chunks, snakes, summaries, meta } = sdpubParser.parseSdpub({
    root,
    sdpubPath: spineResult.sdpubPath,
    traceId
  });

  // 阶段 4：Mermaid 知识图谱生成
  if (onProgress) onProgress({ phase: 'mermaid', done: 0, total: 1, message: '生成知识图谱…' });
  const mermaidArtifacts = mermaidGenerator.generateAll({
    root,
    bookId,
    chunks,
    snakes,
    title,
    traceId
  });

  // 写入 Mermaid 源码到 knowledge 目录
  const bookDir = path.join(root, 'knowledge', 'daily-reading', 'books');
  ensureDir(bookDir);
  const date = nowIso().slice(0, 10);

  const mermaidBundlePath = path.join(bookDir, `${date}-${bookId}-mermaid.md`);
  const mermaidBundle = [
    `---`,
    `title: "${(title || bookId).replace(/"/g, '\\"')}"`,
    `page_type: "book_mermaid_graphs"`,
    `book_id: "${bookId}"`,
    `date: "${date}"`,
    `status: "draft"`,
    `publish: false`,
    `---`,
    '',
    `# ${title || bookId} — 知识图谱`,
    '',
    '## 章节拓扑',
    '',
    '```mermaid',
    mermaidArtifacts.chapterTopo,
    '```',
    '',
    '## 概念 Mindmap',
    '',
    '```mermaid',
    mermaidArtifacts.mindmap,
    '```',
    '',
    '## 知识链 Snake Flow',
    '',
    '```mermaid',
    mermaidArtifacts.snakeFlow,
    '```',
    ''
  ].join('\n');
  fs.writeFileSync(mermaidBundlePath, mermaidBundle, 'utf8');

  // 阶段 5：Curriculum DAG
  if (onProgress) onProgress({ phase: 'curriculum_dag', done: 0, total: 1, message: '构建课程 DAG…' });
  const dag = curriculumBuilder.buildCurriculumDAG({
    root, bookId, title, chunks, snakes, traceId
  });

  // 阶段 6：费曼知识卡
  if (onProgress) onProgress({ phase: 'feynman', done: 0, total: 1, message: '生成费曼知识卡…' });
  const feynmanResult = feynmanFiller.fillFeynmanCards({
    root, bookId, title, chunks, summaries, traceId
  });

  if (onProgress) onProgress({ phase: 'complete', done: 1, total: 1, message: '拆解完成' });

  logger.log({
    root,
    op: 'digest.complete',
    bookId,
    status: 'ok',
    traceId,
    extra: {
      chunks_count: chunks.length,
      snakes_count: snakes.length,
      feynman_cards_count: feynmanResult.count,
      mermaid_path: path.relative(root, mermaidBundlePath)
    }
  });

  // 产物路径汇总（T4：透明产物路径）
  const feynmanDir = path.join(root, 'knowledge', 'daily-reading', 'feynman');
  const feynmanCardPaths = feynmanResult.cards.map(c => c.path);
  const dagPath = path.join(bookDir, `${bookId}-curriculum-dag.json`);

  return {
    ok: true,
    bookId,
    traceId,
    status: 'digested',
    chunks_count: chunks.length,
    snakes_count: snakes.length,
    mermaid: {
      chapterTopo: mermaidArtifacts.chapterTopo,
      mindmap: mermaidArtifacts.mindmap,
      snakeFlow: mermaidArtifacts.snakeFlow,
      bundlePath: path.relative(root, mermaidBundlePath)
    },
    curriculum: {
      nodes_count: dag.nodes.length,
      edges_count: dag.edges.length,
      dagPath: path.relative(root, dagPath)
    },
    feynman: {
      count: feynmanResult.count,
      cards: feynmanResult.cards,
      cardPaths: feynmanCardPaths
    },
    sdpubPath: path.relative(root, spineResult.sdpubPath),
    preprocessingDone,
    artifacts: {
      upload: path.relative(root, path.join(root, 'runtime', 'book-digest', 'uploads', bookId)),
      text: path.relative(root, inputForSpine),
      sdpub: path.relative(root, spineResult.sdpubPath),
      mermaid: path.relative(root, mermaidBundlePath),
      curriculumDag: path.relative(root, dagPath),
      feynmanCards: feynmanCardPaths
    }
  };
}

/**
 * 从上传目录获取实际文件名（不带扩展名），用于匹配产物。
 */
function getBookBasename(root, bookId) {
  const uploadDir = path.join(root, 'runtime', 'book-digest', 'uploads', bookId);
  if (!fs.existsSync(uploadDir)) return null;
  const files = fs.readdirSync(uploadDir).filter((f) => !f.startsWith('.') && !f.includes('chunks'));
  const mainFile = files.find((f) => /\.(pdf|epub|txt|md)$/i.test(f));
  if (!mainFile) return null;
  return path.basename(mainFile, path.extname(mainFile));
}

function readSdpubMeta(sdpubPath) {
  try {
    const zip = new AdmZip(sdpubPath);
    const metaEntry = zip.getEntry('meta.json') || zip.getEntries().find((entry) => entry.entryName.endsWith('/meta.json'));
    return metaEntry ? JSON.parse(metaEntry.getData().toString('utf8')) : {};
  } catch (_) {
    return {};
  }
}

/**
 * 查询指定书籍的拆解状态。
 * 通过检查 runtime 目录中的文件存在性推断状态。
 */
function getStatus(root, bookId) {
  const uploadDir = path.join(root, 'runtime', 'book-digest', 'uploads', bookId);
  const textsDir = path.join(root, 'runtime', 'book-digest', 'texts');

  if (!fs.existsSync(uploadDir)) {
    return { bookId, status: 'not_found' };
  }

  // 检查是否有 PDF 文件
  const uploadFiles = fs.readdirSync(uploadDir).filter((f) => !f.includes('chunks'));
  if (uploadFiles.length === 0) {
    return { bookId, status: 'uploaded_empty' };
  }

  // 获取实际文件名用于匹配产物（sdpub 文件名基于原始 PDF 文件名，不是 uploadId）
  const basename = getBookBasename(root, bookId);
  const matchPrefix = basename || bookId;

  // 检查是否有 .sdpub（拆解完成）
  const sdpubFile = fs.existsSync(textsDir) && fs.readdirSync(textsDir).find(
    (f) => (f.startsWith(bookId) || (basename && f.startsWith(basename))) && f.endsWith('.sdpub')
  );
  if (sdpubFile) {
    const sdpubPath = path.join(textsDir, sdpubFile);
    const meta = readSdpubMeta(sdpubPath);
    return { bookId, status: 'digested', sdpubPath: path.relative(root, sdpubPath), traceId: meta.trace_id || meta.traceId || null };
  }

  // 检查文本提取已完成，等待 LLM 拆解
  if (fs.existsSync(textsDir)) {
    const txtFile = fs.readdirSync(textsDir).find(
      (f) => (f.startsWith(bookId) || (basename && f.startsWith(basename))) && /\.(txt|md)$/i.test(f)
    );
    if (txtFile) {
      const txtPath = path.join(textsDir, txtFile);
      const txtStat = fs.statSync(txtPath);
      if (txtStat.size > 500) {
        // 文本已提取但尚未拆解 → ready 状态
        return {
          bookId,
          status: 'ready',
          textPath: path.relative(root, txtPath),
          textSize: txtStat.size,
          message: '文本已提取，等待 LLM 深度拆解'
        };
      }
    }
  }

  // 检查是否有 EPUB（预处理完成）
  const epubFile = fs.existsSync(textsDir) && fs.readdirSync(textsDir).find(
    (f) => (f.startsWith(bookId) || (basename && f.startsWith(basename))) && f.endsWith('.epub')
  );
  if (epubFile) {
    return { bookId, status: 'preprocessed' };
  }

  return { bookId, status: 'uploaded' };
}

/**
 * 列出所有已上传的书籍。
 */
function listBooks(root) {
  const uploadDir = path.join(root, 'runtime', 'book-digest', 'uploads');
  if (!fs.existsSync(uploadDir)) return [];

  return fs.readdirSync(uploadDir)
    .filter((name) => {
      const stat = fs.statSync(path.join(uploadDir, name));
      return stat.isDirectory();
    })
    .map((bookId) => getStatus(root, bookId));
}

module.exports = { digestBook, getStatus, listBooks, loadConfig };
