# Vendor 许可证边界

## 使用前提醒

Forge Bundle 当前仍未经过充分验证。
在继续接第三方源码、上传公开仓或交给其他 agent 自动修改前，建议先做好完整代码备份，方便恢复。

## 当前相关开源项目

| 目录 / 项目 | 作用 | 当前策略 | 许可备注 |
|---|---|---|---|
| `vendor/aionui-source` | 工作台壳层、页面入口、Web UI / Electron 参考 | 深度集成源代码目录，仍保持独立 source tree | 本地副本 `package.json` 显示 `Apache-2.0` |
| `vendor/claude-mem-source` | 记忆压缩、corpus、knowledge-agent fallback、memory packet ingest | 深度集成源代码目录，作为独立 sidecar / worker 路线使用 | 本地副本 `package.json` 显示 `AGPL-3.0` |
| `vendor/generic-agent-source` | 自进化代理、scheduler cron、微信 / 飞书等前端能力参考 | 深度集成源代码目录，作为独立 source / bridge 参考 | 本地副本显示 `MIT` |
| `vendor/hermes-source` | Hermes 本体源码、gateway、skills、knowledge / consult 宿主 | 深度集成源代码目录，当前按 embedded-preferred + sidecar gateway 使用 | 本地副本 `package.json` / `pyproject.toml` 显示 `MIT` |
| `vendor/cherry-studio` | Cherry Studio 预留接入位 | 当前仅是占位 README，不是源码落位 | 未接入本体前不能宣称已集成 |
| `vendor/hermes-runbook` | Hermes 启动说明与 overlay runbook | Hermes 源码已在 `vendor/hermes-source`，runbook 只做说明层 | 不代表单独第三方源码 |
| `vendor/aionui-modkit` | 对 AionUi 的桥接与改造脚手架 | 属于本仓自有桥接层 | 应与上游源代码目录分开说明 |
| `vendor/claude-mem-bridge` | claude-mem 约定与桥接说明 | 属于本仓自有桥接层 | 不能拿桥接层掩盖上游 AGPL 边界 |
| `vendor/generic-agent-bridge` | GenericAgent 桥接说明 | 属于本仓自有桥接层 | 保留来源与边界 |

## 当前深度集成判断

可以说已经深度集成源码目录的开源项目：
- AionUi：`vendor/aionui-source`
- claude-mem：`vendor/claude-mem-source`
- GenericAgent：`vendor/generic-agent-source`
- Hermes Agent：`vendor/hermes-source`

只能说预留或桥接的项目：
- Cherry Studio：当前只有 `vendor/cherry-studio/README.md`
- `aionui-modkit` / `claude-mem-bridge` / `generic-agent-bridge`：属于本仓桥接层，不是上游本体

## 边界原则

- 第三方源码保持独立目录
- 第三方源码保持独立许可证
- 第三方源码保持独立进程或独立 sidecar 定位
- 主应用不要把这些源码假装成统一单许可证的一部分

## 公开上传 Forge Bundle 时要注意什么

如果 Forge Bundle 准备上传到 GitHub 公开库，建议：

1. 保留所有上游 `LICENSE` / `NOTICE` / 来源文件
2. 对改过的第三方目录加修改说明
3. 在 README 中明确：
   - 哪些是主应用原创内容
   - 哪些是 vendor 第三方项目
   - 哪些仍未充分验证
4. 不要把“独立 sidecar”描述成“已经统一内核化”

## 自用 SaaS 和对外开源 / 对外服务的不同

- 自用 / 内部试验：
  重点是保留许可证、来源和可恢复路径。

- 公开代码仓：
  重点是每个第三方目录的许可证和来源是否清楚。

- 对外托管网络服务：
  重点是 reciprocal license 组件的额外义务是否会被触发。

## 结论

Forge Bundle 可以继续走公开示范仓路线，但前提是：
- 许可证边界写清楚
- sidecar 边界写清楚
- 未完善状态写清楚
- 备份恢复路径先准备好
