# Book Digest 改进任务验收报告

日期: 2026-05-17
分支: personal-os-engineering

## 不达标项修复

| 编号 | 问题 | 状态 | 改动文件 |
|------|------|------|----------|
| P0-1 | 前端/后端异步不匹配 | 已修复 | `public/personal-os.js` — `uploadBookPdf`、`startSpineDigest` 改用 `pollSpineDigestProgress` 轮询 |
| P0-2 | 进度回调链断裂 | 已修复 | `spine-runner.js` → `index.js` → `server.js` 全链路 `onProgress` 回调，digestJobs 包含 phase/message |
| P0-3 | PDF 提取环境缺失 | 已修复 | pdfplumber 已安装（0.11.9），验收脚本含环境检测 |
| P1-4 | 产物路径不透明 | 已修复 | `index.js` 返回值增加 `artifacts` 对象，含 6 类产物路径 |
| P1-5 | 费曼内容不匹配结构类比法 | 已修复 | `default-spine-prompt.md` 四维框架；`feynman-filler.js` 四维章节 |
| P1-6 | Curriculum DAG 仅为线性链 | 已修复 | `curriculum-builder.js` 新增 concept_dependency / prerequisite / cross_reference 边类型 |
| P2-7 | 前端日志不可见 | 已修复 | `reDigestBook` 改为异步轮询模式，与 upload/startSpine 一致 |

## 改进任务完成

| 编号 | 任务 | 状态 | 改动文件 |
|------|------|------|----------|
| T1 | PDF 提取环境安装 | 已完成 | pdfplumber 0.11.9 |
| T2 | onProgress 回调链 | 已完成 | spine-runner.js / index.js / server.js |
| T3 | 前端异步轮询 | 已完成 | public/personal-os.js — pollSpineDigestProgress |
| T4 | 产物路径透明 | 已完成 | apps/worker-book-digest/index.js — artifacts 对象 |
| T5 | 结构类比学习法 | 已完成 | prompts/book-digest/default-spine-prompt.md + feynman-filler.js |
| T6 | Curriculum DAG 语义边 | 已完成 | apps/worker-book-digest/curriculum-builder.js |
| T7 | 验收脚本增强 | 已完成 | scripts/acceptance/verify_book_digest.sh |

## 验收矩阵更新

`docs/acceptance/ACCEPTANCE_MATRIX.md` 新增 P 节（Book Digest SpineDigest Pipeline），包含 P.BD1–P.BD8 共 8 个验收项。

## 待执行验证

按 AGENTS.md 要求，需运行：
1. `npm run validate:personal-os`
2. `npm run personal-os:smoke`
3. `bash scripts/acceptance/verify_book_digest.sh`
