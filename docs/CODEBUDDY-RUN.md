# CodeBuddy Run - Forge Bundle

## 目标

让 CodeBuddy 或 GPT 在 Forge Bundle 上工作时，沿用当前真实架构，而不是回到旧 demo 假设。

## 使用前提醒

- 先备份代码
- 先确认当前仓没有私有密钥残留
- 不要把“入口已接好”描述成“本体已落位”

## 启动

```bash
cd /Users/easonchan/Desktop/harness文件/20260419/20260419-Forge-Bundle
npm install
AEGISFLOW_BUNDLE_MODE=1 npm start
```

启动后打开：`http://127.0.0.1:4338`

## 给 CodeBuddy 的最低要求

- 先理解当前 agent 固定顺序
- 保留 imported-project low-complexity policy
- 保留 Hermes `embedded-preferred + fallback`
- 保留 claude-mem fallback
- 保留 sidecar / knowledge 状态面板
- 如果 `vendor/hermes-source` 存在，按真实 Python Hermes 目录处理，不要再写回旧的 Node `dist/cli.js` 假设
- 用户需要理解现状时，优先补 DAG / 思维链路图 / 时序图
- agent 的 `message` 正文可以输出 Markdown；命令、日志、代码必须用 fenced code block；图示优先用 Mermaid fenced block

## 不允许回退到的旧假设

- 不要把角色顺序当作随意 enabled 列表
- 不要把 Hermes 写回“纯 sidecar 占位”
- 不要把 Forge 描述成单轮演示系统
- 不要把 reciprocal license 目录边界写模糊
