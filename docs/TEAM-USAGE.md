# Forge Team Usage

## 使用前提醒

当前版本仍未经过充分生产验证。
导入项目前，建议先保留一份：
- 原项目备份
- Forge 当前仓备份
- 可回滚 worktree 或压缩包

## 基本使用顺序

1. 执行 `scripts/vendor-intake.sh` 拉取或放置 vendor 源码
2. 执行 `scripts/dev-stack-up.sh` 或手动启动主应用
3. 导入目标项目
4. 配置每个 agent 自己的 prompt、`Base URL`、`model`、`API key`
5. 选择会话模式：
   - 固定轮次：最多跑到你填写的总轮数，提前形成足够共识也可结束
   - 哨兵模式：不看固定轮数，直到 80% 非 lead agent 同意且 lead 也同意才结束
6. 点“新建并自动讨论”，系统会后台自动讨论到收口，会议室纪要流会实时出现 agent 发言
7. 如果中途想补充要求，通过右侧面板“给下一轮加要求”
8. 按需要生成 scaffolds 或 bridge pack

## 当前团队协作顺序

Forge 里的默认主顺序不是随机角色轮询，而是：

`scopeBreaker -> timeAuditor -> riskExposerPlus -> implementer/reviewer -> 其他启用角色 -> lead`

## 页面术语速查

- `新建并自动讨论`：创建会话后自动跑到收口，不需要逐轮手点
- `自动讨论到收口`：从当前会话继续自动推进
- `恢复自动讨论`：服务重启、页面刷新或会话暂停后继续推进
- `收口`：结束当前会话，不再等待更多 agent 发言
- `强行停止`：把当前会话立即标记为 closed，并阻止后续 agent 继续启动；已发出的单个 provider 请求返回后才会完全释放 runner
- `开场`：第一轮
- `第 N 轮`：当前讨论轮次
- `给下一轮加要求`：不是打断当前轮，而是把额外要求排队到下一轮
- `实时事件日志`：展示 `round.started`、`agent.thinking`、`turn.completed`、`provider.error` 等即时事件

## Agent 讨论前会读什么

当前 Forge agent 每次发言前不是直接拥有 Codex 那种完整工作区上下文，而是由服务端把必要信息拼进 prompt：
- 导入项目文件树
- 关键文件片段
- 历史发言
- 人工介入
- knowledge roots 状态
- runtime-triage 的日志证据

因此大项目里会存在上下文压缩和片段截断。使用时应让 `scope-breaker` 第一轮先提出“必须读取哪些文件 / 缺哪些前提”，再让后续 agent 基于结构化摘要继续讨论。

## Agent 输出格式

会议室纪要流支持 Markdown 正文：
- 结论、风险和任务拆分用标题、列表、引用块
- 命令、配置、代码和日志片段用 fenced code block
- DAG、思维链路图和时序图优先用 Mermaid fenced block
- 不要求每条发言都画图，但面向用户解释现状、卡点、流程时应默认补图

## 卡住时先看什么

- Personal OS 页面卡住时，先打开 `/personal-os/support-agent`，点“刷新诊断”或“排查拆解”。客服 Agent 会汇总 docs、项目文件索引、验收报告和 `runtime/logs/personal-os/*.jsonl`。
- URL 拆解失败时，页面会返回 `diagnosticId`。用它去最新诊断日志里查 url/mode/profile/timeout、子进程退出码、stdout/stderr 摘要。
- 如果页面停在 `timeAuditor 思考中...` 很久，优先查看实时事件日志是否出现 `provider.error`
- 现在服务端会对单次 provider 请求设置超时，超时后会显性抛错，而不是无限等待
- 同一 `Base URL` 下挂多个不同模型时，建议直接在页面上按秒填写共享间隔，不要只靠默认值

## 可选的额外角色建议

如果导入项目真的需要“运行项目并吃运行错误，再给其他 agent 压缩上下文”，建议增加一个可选的 `runtime-triage` agent，但不要默认塞进所有任务主链路。

它更适合在以下场景启用：
- 项目必须真实运行才能定位问题
- 报错日志很长
- 多个 agent 不适合都直接读原始日志

## 协作反馈原则

lead / reviewer 对执行层 agent 的反馈尽量：
- 先确认有效进展
- 再指出阻塞项
- 再给下一步
