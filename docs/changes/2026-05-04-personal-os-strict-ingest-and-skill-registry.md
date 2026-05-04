# 2026-05-04 Personal OS 修复说明

## 本次修改目标

- 禁止工程拆解静默 fallback 入库。
- LLM、证据采集、质量门禁失败时直接报错。
- 增加工程拆解质量门禁。
- 增加本地仓库深读入口。
- 将客服 Agent 改成全局浮动入口。
- 让 tab 页面承担不同职责，不再所有页面都显示拆解按钮。
- 建立 skills registry，对外部 skill 做白名单、候选、拒绝分层。
- 清理导出包内的本地密钥、运行日志、node_modules、.git。

## 验收命令

```bash
npm run validate:personal-os
npm run personal-os:smoke
npm run personal-os:verify-extension
node -c server.js
node -c scripts/ingest/run-ingest.js
node -c packages/ingest/quality-gate.js
node -c scripts/ingest/local/fetch-local-repo-evidence.js
```

## 行为变化

- `engineering-decomposition` 模式默认必须使用可用 LLM。
- `analysis_mode=fallback_template` 不再写入 `knowledge/daily-reading/repo-cards/`。
- 质量不足会返回 `DECOMPOSITION_QUALITY_TOO_LOW`。
- 前端失败时显示失败原因、diagnosticId、拆解过程入口。
- 客服 Agent 常驻右下角，点击展开。
