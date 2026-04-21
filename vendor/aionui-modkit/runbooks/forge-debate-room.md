# Forge Debate Room

给 AionUi 魔改壳层的页面目标，不要做成普通聊天窗口。

## 页面结构

- 左侧：会议室列表，突出状态、轮次、日期、已收口标签。
- 顶部：轮次轨道，显示开场、R1..Rn、总结、已收口。
- 中间：纵向辩论流，保留“思考中...”占位行和颜色分明的角色卡片。
- 右侧：人工介入、Bridge Pack、Agent 角色和 Provider 配置。

## 必须支持

- 反驳轮次标签
- 共识 / 分歧 / 让步显著展示
- 直接读取 `.aegisflow/bridge/aionui/*.session.json`
- 直接读取 `.aegisflow/scaffolds/word|ppt|dag/`
- 单独窗口实时介入

## 风格要求

- 深色会议室背景
- 绿色轮次进度
- 橙 / 蓝 / 紫角色卡色带
- 不要做成普通消息气泡
