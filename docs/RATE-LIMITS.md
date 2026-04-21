# 限流与 429 兜底

建议把同一 `baseUrl` 下的多个模型视为同一个上游限流池。

## 推荐参数
- `concurrency`: 1
- `minIntervalMs`: 3000~8000
- `maxRetries429`: 4~6
- `backoffBaseMs`: 1200
- `backoffFactor`: 2
- `jitterMs`: 300~800
- `cooldownMs`: 30000~60000
- `circuitBreakThreshold`: 3

## 推荐实践
- 优先跨 URL 降级，不要只在同一个 URL 下轮询更多模型
- 把同一 `baseUrl` 的共享间隔直接暴露给用户按秒配置
- 让 lead / reviewer 用更稳的 provider chain

## 当前工作台行为

- 当多个 agent 使用完全相同的 `baseUrl` 但模型不同，后端会把它们视为同一个上游限流池
- 页面会展示这一组 URL 的风险提示，并允许你手动填写共享间隔秒数
- 如果你没有手动填写，系统会采用更保守的默认值
- provider 单次请求现在也有超时保护，避免页面长时间停在“思考中”却没有错误反馈
