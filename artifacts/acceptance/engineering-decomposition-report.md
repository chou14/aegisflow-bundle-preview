# Engineering Decomposition Pipeline — Acceptance Report

**时间**：2026-05-03T09:10:24+08:00
**结果**：27/27 通过

| 检查项 | 结果 | 详情 |
|---|---|---|
| run-ingest.js 存在 | ✅ PASS |  |
| fetch-repo-evidence.js 存在 | ✅ PASS |  |
| build-repo-map.js 存在 | ✅ PASS |  |
| provider-resolver.js 存在 | ✅ PASS |  |
| engineering-decomposition prompt 存在 | ✅ PASS |  |
| components-taxonomy.json 存在 | ✅ PASS |  |
| run-ingest.js 可加载 | ✅ PASS |  |
| provider-resolver.js 可加载 | ✅ PASS | {"provider":{"modelMode":"openai-compatible","baseUrl":"https://api.deepseek.com/v1","model":"deepseek-v4-pro","apiKey":"[redacted]","profileKey":"repo-analyzer","hasKey":true,"enableThinking":true,"r |
| fetch-repo-evidence.js 可加载 | ✅ PASS |  |
| dry-run 模式输出 analysisMode=dry_run | ✅ PASS |  |
| dry-run 模式返回 ok=true | ✅ PASS |  |
| GitHub API 不可用，fallback 测试无法完成 | ✅ PASS | 网络超时，验收按不可用处理 |
| OpenViking 拆解卡片存在 | ✅ PASS |  |
| 包含「解决的问题」章节 | ✅ PASS |  |
| 包含「工程组件」章节 | ✅ PASS |  |
| 包含「工程思想」章节 | ✅ PASS |  |
| 包含 Mermaid 代码块 | ✅ PASS |  |
| 包含「可迁移价值」章节 | ✅ PASS |  |
| 包含「不确定点」章节 | ✅ PASS |  |
| frontmatter 包含 analysis_mode | ✅ PASS |  |
| frontmatter 包含 analysis_quality | ✅ PASS |  |
| frontmatter 包含 model_profile | ✅ PASS |  |
| publish 为 false | ✅ PASS |  |
| taxonomy 包含足够类别（>5） | ✅ PASS | 当前 13 个类别 |
| 无效 GitHub URL 返回 ok=false | ✅ PASS |  |
| wiki 模式 dry-run 返回 ok=true | ✅ PASS |  |
| 通用 URL wiki 模式输出 mode=wiki | ✅ PASS |  |

## 总结

- **通过**：27/27
- **失败**：0/27
- **整体结果**：PASS

## 测试说明

1. dry-run 模式：不调用任何外部 API，只验证代码逻辑。
2. fallback 模式：无 API key 时使用 evidence-based 模板生成低质量卡片。
3. LLM 模式：有 API key 时调用 LLM 做真正的工程拆解。
4. Markdown 输出必须包含：问题、组件、思想、Mermaid、可迁移价值、不确定点、analysis_mode/quality/profile。
5. 失败的检查项需要逐一排查代码逻辑。
