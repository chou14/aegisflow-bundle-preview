# 20260419 Forge Bundle

## Public Preview 声明

这是 AegisFlow Forge Bundle 的公开预览仓库。
它是 source-available / 源码可见项目，不是 open-source / 开源项目。

你可以在 `AegisFlow Internal Use License v1.1` 下查看、运行、修改，并用于内部评估、内部开发、内部测试、内部部署和闭源内部业务使用。

未经单独书面许可，不允许再分发、转卖、发布修改版、做成 SaaS / 托管服务 / 管理服务 / 白标服务，或把它的核心工作流形态作为商业卖点。

`vendor/` 下提到的第三方项目继续保留各自许可证。
详情见 `LICENSE`、`COMMERCIAL.md`、`PATENTS.md` 和 `RELATED_WORK.md`。

## 简介

这条线是 AegisFlow 的内部工作台路线。
它的目标不是继续做“静态页面 + 一点点 WebSocket”的 demo，而是把导入项目、多轮协作、人工介入、知识路由、sidecar 状态和桥接输出都放进一个真实可推进的工作台里。

当前版本仍未经过充分生产验证。
使用前请先做好代码备份，优先在独立分支、worktree 或临时副本中试运行。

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

## 许可边界

根仓当前使用 `AegisFlow Internal Use License v1.1`。
它是 source-available 内部使用许可，不是 OSI 开源许可证。

允许的典型场景：

- 公司 / 团队内部评估
- 闭源内部开发
- 内部测试
- 内部部署
- 组织内部业务使用
- 员工或代表组织工作的承包商在内部边界内使用

未经书面许可禁止的典型场景：

- 转卖、再分发、公开发布或再授权
- 做成 SaaS、托管服务、管理服务、白标服务或 service bureau
- 包装成产品、框架、starter kit、模板、托管工作流或商业交付物
- 把本仓核心结构、工作流设计、编排模式、角色布局、prompt 架构、状态机设计或相似形态功能组合作为主要商业卖点
- 删除或修改版权、许可证、署名或 notice 文件

根仓不授予明示或默示专利许可。
违反许可或触发专利反制条款时，授权会自动终止。

详情见：

- `LICENSE`
- `COMMERCIAL.md`
- `PATENTS.md`
- `RELATED_WORK.md`
- `docs/VENDOR-LICENSE-BOUNDARIES.md`

## 第三方边界

`vendor/` 下第三方项目继续保留它们自己的许可证。
根仓许可只覆盖本仓原创内容，不覆盖第三方软件、库、模型、工具或服务。

当前相关项目包括：

- `vendor/aionui-source`：本地副本 `package.json` 显示 `Apache-2.0`
- `vendor/claude-mem-source`：本地副本 `package.json` 显示 `AGPL-3.0`
- `vendor/generic-agent-source`：本地副本显示 `MIT`
- `vendor/hermes-source`：本地副本 `package.json` / `pyproject.toml` 显示 `MIT`
- `vendor/cherry-studio`：当前只是预留 README，不是 Cherry Studio 本体源码

公开或对外分享前，必须保留所有上游 `LICENSE` / `NOTICE` / 来源说明，并审查 reciprocal license 组件的额外义务，尤其是 AGPL 风险。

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

## 公开上传前必须注意

- 先清理密钥、私有 webhook、内部提示词残留
- 保留所有上游 `LICENSE` / `NOTICE` / 来源说明
- 不要把 sidecar 边界写成统一进程边界
- 不要把 Hermes runbook 写成“本体已随仓可运行”
- 如果对外分享给合作方、外包、朋友或早期用户，建议同时使用单独的书面确认、NDA 或商业许可确认

```mermaid
flowchart TD
  Private[private / controlled access] --> License[LICENSE defines allowed use]
  License --> Internal[allowed: internal closed-source use]
  License --> Blocked[blocked without written permission]
  Blocked --> Redistribute[redistribution / resale]
  Blocked --> SaaS[SaaS / hosted / white-label service]
  Blocked --> Productize[commercial productization of core form]
  License --> Patent[no patent grant + patent retaliation]
```
