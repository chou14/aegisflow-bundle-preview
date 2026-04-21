# AionUi Integration in Forge Bundle

## 当前定位

Forge 里的 AionUi 不是简单“旁路说明”，而是明确的工作台壳层参考与桥接目标。

当前状态分两层：
- `vendor/aionui-source`：上游 source tree
- `vendor/aionui-modkit`：本仓桥接与改造脚手架

## 当前策略

- 保持独立目录
- 保持独立许可证
- 保持独立运行边界
- Forge 只负责工作台编排、状态面板和 bridge pack

## 当前已接能力

- Forge Debate Room 页面入口
- vendor / sidecar 状态展示
- bridge pack 输出给 AionUi / claude-mem
- Hermes ACP 能力位检测

## 仍未完成的点

- 不是所有 AionUi 深层能力都已经实际打通
- 当前仍不应把 AionUi 描述成 Forge 的统一主进程
- 继续修改前请先备份代码，方便恢复

## 许可证与公开上传提醒

本地副本显示 `vendor/aionui-source` 为 `Apache-2.0`。

如果 Forge 公开上传：
- 要保留上游 LICENSE
- 要保留来源说明
- 对改过的目录加修改说明
