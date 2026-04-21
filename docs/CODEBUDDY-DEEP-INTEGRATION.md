# CodeBuddy 深度集成指令

## 终端命令
```bash
cd ~/work
unzip -o ~/Downloads/aegisflow-forge-bundle-2026-04-19.zip
cd aegisflow-forge-bundle
git init
git checkout -b studio-internal-bundle
npm install
AEGISFLOW_BUNDLE_MODE=1 npm start
```

## 发给 CodeBuddy 的完整提示词

```text
你现在在分支 studio-internal-bundle 上工作。

目标：把当前 AegisFlow Forge Bundle 升级为团队内部的多轮可视化辩论工作台，支持：
1. 多轮讨论，不是一轮串行结束。
2. 429 兜底配置层：endpoint 共享桶、model override、Retry-After、指数退避、熔断、跨 URL fallback。
3. 会话室式 UI：左侧房间，顶部轮次条，中间多 agent 时间线，右侧人工介入。
4. AionUi / Cherry Studio / claude-mem 作为独立 sidecar；不得揉进主进程。
5. 飞书 webhook：session.created、round.closed、session.closed、provider.circuit.open。
6. 允许未来通过 vendor/ 目录一键拉起整个内部工具栈。

必须做的事：
- 保留当前主应用可运行。
- 在不删除 mock 模式的前提下增强 provider router。
- 新增对 vendor 状态的 UI 面板。
- 补最小补丁写回接口，占位即可，不要伪造已安全写回。
- 只在新增文件和边界清晰的改动上工作。

禁止：
- 不要把第三方源码改写进主应用。
- 不要把 demo 描述成公网 SaaS 成品。
- 不要引入 LangGraph。

输出：
- 新增文件清单
- 启动命令
- 占位功能清单
```
