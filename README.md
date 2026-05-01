# 20260419 Forge Bundle

## Personal OS Engineering Branch

This branch is now the implementation branch for **AegisFlow Personal OS**.
It keeps the Forge Bundle workbench intact while adding the first engineering
package for the Personal OS line:

- `docs/personal-os/`: PRD, architecture, ADRs, implementation roadmap, and acceptance tasks.
- `contracts/schemas/`: JSON Schemas for shared contracts such as `TaskSpec` and `SearchRequest`.
- `policies/`: collection, memory, retrieval, sandbox, and personal automation policies.
- `infra/docker/docker-compose.personal-os.yml`: first-pass local service stack.
- `apps/`, `packages/`, `services/`, `knowledge-base/`, `sandboxes/`: Phase 0 monorepo skeleton.

Validation:

```bash
npm run validate:personal-os
npm run personal-os:smoke
```

The full-stage MVP runtime is exposed under `/api/personal-os/*`; see
`docs/personal-os/15-全阶段MVP实施说明.md` for endpoints and acceptance flow.

## Public Preview Notice

This repository is a public preview of AegisFlow Forge Bundle.
It is source-available, not open source.

You may inspect, run, modify, and use it for internal evaluation, internal
development, internal testing, internal deployment, and closed-source internal
business use under `AegisFlow Internal Use License v1.1`.

You may not redistribute, resell, publish modified copies, provide it as SaaS /
hosted / managed / white-label service, or use its core workflow shape as a
commercial selling point without separate written permission.

Third-party projects referenced under `vendor/` keep their own licenses.
See `LICENSE`, `COMMERCIAL.md`, `PATENTS.md`, and `RELATED_WORK.md`.

## 中文简介

这条线是 AegisFlow 的内部工作台路线。
它的目标不是继续做“静态页面 + 一点点 WebSocket”的 demo，而是把导入项目、多轮协作、人工介入、知识路由、sidecar 状态和桥接输出都放进一个真实可推进的工作台里。

当前版本仍未经过充分生产验证。
使用前请先做好代码备份，优先在独立分支、worktree 或临时副本中试运行。

## English Summary

This branch is the internal workbench line of AegisFlow.
It is no longer a lightweight demo. The current goal is a real multi-round collaboration workbench with project intake, human intervention, knowledge routing, sidecar status, and bridge-pack output in one place.

The current version is still not production-proven.
Back up the codebase before use, and test in an isolated branch, worktree, or disposable copy first.

## 这次重点补了什么

- 真正的多轮工作台：会话室、轮次轨道、时间线、人工介入、角色面板、Provider 面板在同一个壳里
- 429 兜底改成配置层：按 endpoint 共享桶、按 model 覆盖、指数退避、熔断、冷却、fallback 链
- 角色 / 任务 / API key 可在页面里直接编辑保存
- agent 发言支持 Markdown、代码块、Mermaid DAG / 思维链路图 / 时序图
- Forge 补了 sidecar 状态视图、knowledge 路由状态和 vendor 入口
- 生成给 AionUi / claude-mem / bridge 使用的脚手架和桥接包
- 固定 agent 编排：
  `scopeBreaker -> timeAuditor -> riskExposerPlus -> implementer/reviewer -> 其他启用角色 -> lead`

## 导入项目修改原则

当系统讨论“导入进来的项目该怎么改”时，只要方案仍然有效，就默认优先：
- 最小改动
- 最低复杂度
- 最少依赖
- 最少回归面

测试方案也要比较时间成本，不默认追求更重覆盖。

## 启动

```bash
cd /Users/easonchan/Desktop/harness文件/20260419/20260419-Forge-Bundle
npm install
AEGISFLOW_BUNDLE_MODE=1 npm start
```

打开：

```bash
open http://127.0.0.1:4338
```

## 发布与上传建议

### GitHub 可见性

按照当前策略，这条线可以作为 source-available 仓库上传到 GitHub，但它不是 OSI 开源项目。
公开可见只代表别人可以看到代码；实际使用、复制、修改、部署、再分发和商业化边界以根目录 `LICENSE` 为准。

### 根仓许可策略

- 根仓当前使用 `AegisFlow Internal Use License v1.1`
- 允许公司 / 团队在闭源环境中做内部评估、内部开发、内部测试、内部部署和内部业务使用
- 未经书面许可，不允许转卖、再分发、公开发布、SaaS、托管服务、白标服务，或把这套系统本身 / 核心形态作为商业卖点
- 根仓不授予明示或默示专利许可；违约和专利反制触发授权终止
- `vendor/` 下第三方项目继续保留它们自己的许可证
- 这不是“全仓单一开源许可证”模式，而是“根仓原创内容 + vendor 独立许可证目录”的混合模式
- 详情见：
  - `LICENSE`
  - `COMMERCIAL.md`
  - `PATENTS.md`
  - `RELATED_WORK.md`
  - `docs/VENDOR-LICENSE-BOUNDARIES.md`

### 当前已知相关项目

- `vendor/aionui-source`：AionUi 本体源码，本地副本 `package.json` 显示 `Apache-2.0`
- `vendor/claude-mem-source`：claude-mem 本体源码，本地副本 `package.json` 显示 `AGPL-3.0`
- `vendor/generic-agent-source`：GenericAgent 本体源码，本地副本显示 `MIT`
- `vendor/hermes-source`：Hermes Agent 本体源码，本地副本 `package.json` / `pyproject.toml` 显示 `MIT`
- `vendor/cherry-studio`：当前只是预留 README，不是 Cherry Studio 本体源码

### 公开上传前必须注意

- 保留所有上游 `LICENSE` / `NOTICE` / 来源说明
- 对改过的第三方目录补修改说明
- 不要把 Hermes runbook 写成“本体已随仓可运行”
- 不要把 sidecar 边界写成统一进程边界
- 先清理密钥、私有 webhook、内部提示词残留
- GitHub 公共仓默认会被其他用户查看和 fork；如果你不能接受这一点，这条线就不该公开
- 如果对外分享给合作方、外包、朋友或早期用户，建议同时使用单独的书面确认、NDA 或商业许可确认

### 自用 SaaS 和对外服务的区别

- 你自己本地实验、内部自用：
  根仓许可允许内部闭源使用、内部开发、内部部署和内部业务使用；同时仍要保留第三方许可证和来源，并准备可恢复备份。

- 你把修改后的 reciprocal license 组件作为对外网络服务给外部用户使用：
  重点是额外审查对应许可证义务，尤其是 AGPL 风险。

- 你只公开代码仓：
  重点是仓内不同目录的许可证和来源是否写清楚；公开可见不等于允许外部商业化或再分发根仓原创内容。

## 先做哪几步

1. 运行 `bash scripts/vendor-intake.sh` 把本地 `20260419-lib` 的第三方源码复制进 `vendor/`
2. 启动主应用后导入项目 zip
3. 在右侧先填 Provider、API key、角色设定，再发起第一轮
4. 选中项目后点“生成脚手架”，会在项目目录下写 `.aegisflow/scaffolds/`
5. 如果继续往 AionUi 深挖，看 `vendor/aionui-modkit/` 和相关 bridge 文档

## 当前边界

- Forge 是内部工作台线，允许更深的 sidecar / vendor 集成
- AionUi / claude-mem / GenericAgent / Hermes 仍是独立目录、独立许可证、独立边界
- Hermes 当前是 `embedded-preferred` 策略，且本地已有 `vendor/hermes-source` 本体源码；但仍需要完成 provider、gateway、API key 等真实运行配置
- claude-mem 目前还是 Hermes 缺位时的知识回退路径

## Agent 输出格式

会议室里的 agent 正文支持 Markdown：
- 普通解释可以用标题、列表、引用块
- 命令、配置、代码、日志必须用 fenced code block
- DAG、思维链路图、时序图优先用 Mermaid fenced block

示例：

```mermaid
flowchart TD
  Scope[理解现状] --> Time[比较时间成本]
  Time --> Risk[暴露风险]
  Risk --> Impl[最小改动]
  Impl --> Review[验证收口]
```

## Hermes 本体接入

现在 Forge 已经兼容 Nous `hermes-agent` 目录作为本体源码：

```bash
cd /Users/easonchan/Desktop/harness文件/20260419/20260419-Forge-Bundle
bash scripts/setup-hermes-source.sh
bash scripts/start-hermes-gateway.sh
```

首次装好后，通常还需要先运行一次 `hermes setup`，把 provider、gateway 和 API key 配齐。

如果 `vendor/hermes-source` 缺失，这条链路仍然只算“入口和路由策略已接”，不算 Hermes 本体可运行。

## 知识沉淀流水线

现在可以直接把会话结果抽取成 best practices 和 corpus：

```bash
cd /Users/easonchan/Desktop/harness文件/20260419/20260419-Forge-Bundle
node scripts/build-knowledge-corpus.js
```

输出会落到：
- `knowledge/best-practices/`
- `knowledge/index.json`
- `knowledge/corpus/forge-practice-corpus.md`

## 每日阅读助手路线

如果要做“每日阅读安排 + Claude/OpenAI/LinuxDo/builder 群/GitHub 热榜 + GPT/Grok 解读 + DAG 知识卡 + 飞书/微信提醒 + 费曼复述沉淀”，优先放在 Forge 分支实现。

详细方案见：
- `docs/DAILY-READING-ASSISTANT-PLAN.md`

## 飞书输入驱动辩论

Forge 现在支持飞书事件回调输入：

- `POST /api/feishu/events`
- 普通飞书文本会创建 `sourceType=feishu` 项目，并以哨兵模式自动讨论到 80% agent + lead 共识
- 带 `#session:<session-id>` 的文本会作为下一轮人工介入注入已有会话
- 当前没有使用 AstrBot，也没有依赖官方飞书 CLI；实现方式是 Forge 原生 HTTP 事件入口 + 飞书机器人 webhook。
- 后续可以把官方飞书 SDK / CLI 或 AstrBot 作为外接壳，统一转发到 `/api/feishu/events`。

详细配置见：
- `docs/FEISHU-INBOUND-DEBATE.md`

## 关键目录

- `server.js`：Forge 主状态机、429 路由、会话 API
- `public/`：工作台前端
- `docs/VENDOR-LICENSE-BOUNDARIES.md`：第三方边界说明
- `RELATED_WORK.md`：上游项目、第三方源码和许可证边界摘要
- `vendor/aionui-modkit/`：AionUi 桥接与改造脚手架
- `vendor/claude-mem-bridge/`：claude-mem 接入说明
- `vendor/generic-agent-bridge/`：GenericAgent 桥接说明
- `scripts/vendor-intake.sh`：从本地 `20260419-lib` 复制第三方源码
- `scripts/dev-stack-up.sh`：主应用 + sidecar 建议启动脚本
