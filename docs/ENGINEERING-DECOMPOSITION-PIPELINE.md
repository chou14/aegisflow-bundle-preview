# 工程拆解流水线（Engineering Decomposition Pipeline）

## 概述

`engineering-decomposition` pipeline 对 GitHub 仓库进行工程拆解，识别项目解决的真实工程问题、使用的工程组件、架构思想和可迁移的设计模式。

输入一个 GitHub URL，输出结构化的 Markdown 知识卡片，包含 Mermaid DAG、组件分析、Personal OS 映射和 Codex 深读问题。

## 与旧版 ingest 的区别

| 维度 | 旧版 run-ingest.js | 新版 engineering-decomposition |
|---|---|---|
| 分析方式 | GitHub API + README 截断 + 硬编码 Mermaid | 证据采集 + LLM 工程审查 |
| 输出内容 | 模板化摘要 | 结构化拆解：问题、约束、组件、思想、Mermaid |
| 模型配置 | 无 | 复用 providers.local.json |
| 分析质量 | 低（纯模板） | normal（LLM）/ low（fallback） |
| 不确定点 | 不标注 | 明确列出 |
| Personal OS 映射 | 无 | 明确标注可迁移/不适合迁移 |
| Codex 深读 | 不生成 | 生成 questions-for-codex |

## 架构

```mermaid
flowchart TD
  URL[GitHub URL] --> Parse[parseRepoUrl]
  Parse --> Evidence[fetchRepoEvidence]
  Evidence --> Route{Model Config?}
  Route -->|API key 可用| LLM[callLLMDecomposition]
  Route -->|无 API key| Fallback[buildFallbackDecomposition]
  Route -->|dry-run| DryRun[跳过]
  LLM --> Build[buildRepoMap]
  Fallback --> Build
  Build --> Render[renderEngineeringDecompositionCard]
  Render --> Write[写入 Markdown]
  Write --> Card[knowledge/daily-reading/repo-cards/YYYY-MM-DD-owner-repo.md]
```

## 三种运行模式

### 1. LLM 模式（analysis_mode: llm, quality: normal）

```bash
# 需要 config/providers.local.json 中有 API key
node scripts/ingest/run-ingest.js \
  --url https://github.com/volcengine/OpenViking \
  --mode engineering-decomposition \
  --profile repo-analyzer
```

- 调用 `config/providers.local.json` 中对应的 agent profile
- 输出包含 LLM 生成的工程分析结果
- `analysis_quality: normal`

### 2. Fallback 模式（analysis_mode: fallback_template, quality: low）

```bash
# 无 API key 时自动进入
node scripts/ingest/run-ingest.js \
  --url https://github.com/volcengine/OpenViking \
  --mode engineering-decomposition
```

- 基于采集到的 evidence（目录结构、包清单等）动态生成模板
- 所有未分析字段标注「（需要 LLM 分析）」
- `uncertainty` 中说明原因

### 3. Dry-run 模式（analysis_mode: dry_run）

```bash
node scripts/ingest/run-ingest.js \
  --url https://github.com/volcengine/OpenViking \
  --mode engineering-decomposition \
  --dry-run
```

- 不调用任何外部 API
- 仅验证参数和代码逻辑

## 输出结构

```text
knowledge/daily-reading/repo-cards/
  YYYY-MM-DD-owner-repo.md     # 完整工程拆解卡片（JSON frontmatter + Markdown）
knowledge/daily-reading/ingested/
  YYYY-MM-DD-owner-repo.md     # 索引文件（指向 repo-cards 中的完整卡片）
```

### Markdown 卡片包含的章节

1. 一句话判断
2. 解决的问题（表面问题 + 真实工程问题）
3. 工程约束（运行时、部署、延迟、可靠性、成本、隐私、扩展性、开发体验、许可证）
4. 使用的工程组件表格（名称、类别、解决的问题、证据、可迁移性）
5. 架构流程（输入、核心模块、状态管理、存储方案、失败模式）
6. 核心执行链路
   - 组件 DAG（Mermaid flowchart TD）
   - 运行时序列（Mermaid sequenceDiagram）
   - 数据流（Mermaid flowchart LR）
7. 工程思想
8. 对 AegisFlow Personal OS 的可迁移价值
   - 可直接复用
   - 不适合迁移
   - 集成方式
   - 风险
9. 不确定点
10. 建议交给 Codex 深读的问题
11. 采集元信息（分析模式、质量、模型配置、证据来源）
12. 原始证据摘要（JSON）

## Frontmatter 字段

```yaml
---
title: "GitHub 工程拆解：owner/repo"
page_type: "github_engineering_decomposition"
source_type: "github"
source_url: "https://github.com/owner/repo"
date: "YYYY-MM-DD"
status: "inbox"
publish: false          # 默认不发布
analysis_mode: "llm"    # llm | fallback_template | dry_run
analysis_quality: "normal"  # normal | low
model_profile: "repo-analyzer"
created: "ISO 8601"
tags:
  - github
  - engineering-decomposition
---
```

## 模型配置

`engineering-decomposition` pipeline 复用 `config/providers.local.json` 中的 agent profile 配置：

1. 默认使用 `repo-analyzer` profile
2. 如果 `repo-analyzer` 不存在，尝试 `engineering-decomposer`
3. 如果以上都不存在，使用第一个可用的非 mock profile
4. 如果完全没有可用 profile，进入 fallback 模式

通过 `--profile` 参数可以指定使用哪个 profile：

```bash
node scripts/ingest/run-ingest.js \
  --url https://github.com/volcengine/OpenViking \
  --mode engineering-decomposition \
  --profile engineering-decomposer
```

## 证据采集

`fetch-repo-evidence.js` 调用 GitHub API 采集以下证据：

1. Repo 元数据（full_name, description, language, stars, topics, 更新时间）
2. README（完整内容）
3. 根目录文件树
4. 包清单（package.json, pyproject.toml, go.mod, Cargo.toml 等）
5. docs/ 目录摘要
6. examples/ 目录摘要
7. src/ / packages/ / apps/ / services/ 目录摘要
8. .github/workflows/ 摘要
9. LICENSE
10. Topics

注意：不 clone 全仓。先用 GitHub API 采集轻量证据；如果判断值得深读，再生成 `questions-for-codex.md`。

## 工程组件分类

LLM 输出的组件必须落到以下分类之一（`knowledge-base/engineering-components/components-taxonomy.json`）：

- memory: 记忆/上下文存储
- retrieval: 检索/搜索
- agent: Agent 核心
- workflow: 工作流/编排
- storage: 存储/持久化
- api: API/协议
- frontend: 前端/交互
- infra: 基础设施
- observability: 可观测性
- security: 安全/权限
- llm: LLM 集成
- resource: 资源管理
- skill: 技能/工具

无法归类的组件进入 `unknown_components`，并标注不确定原因。

## 验收

```bash
bash scripts/acceptance/verify_engineering_decomposition.sh
```

验收覆盖：
1. 模块存在性
2. 脚本可解析
3. Dry-run 模式
4. Fallback 模式
5. Markdown 文件生成（章节完整性）
6. Taxonomy 类别足够
7. 错误处理（无效 URL）
8. Wiki 模式兼容

## 相关文件

| 文件 | 用途 |
|---|---|
| `scripts/ingest/run-ingest.js` | 主入口 |
| `scripts/ingest/github/fetch-repo-evidence.js` | GitHub 证据采集 |
| `scripts/ingest/github/build-repo-map.js` | 结构地图构建 |
| `packages/model-router/provider-resolver.js` | 模型配置解析 |
| `prompts/ingest/github-engineering-decomposition.md` | LLM prompt |
| `knowledge-base/engineering-components/components-taxonomy.json` | 组件分类词典 |
| `scripts/acceptance/verify_engineering_decomposition.sh` | 验收脚本 |
