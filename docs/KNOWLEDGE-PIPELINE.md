# Forge Knowledge Pipeline

## 目标

把“已经验证有效的会话经验”沉淀成：
- 可读的 best practices
- 可继续注入的 corpus
- 后续可接 `claude-mem` / Hermes 的结构化材料

## 当前最小闭环

```bash
cd /Users/easonchan/Desktop/harness文件/20260419/20260419-Forge-Bundle
node scripts/build-knowledge-corpus.js
```

## 当前输出

- `knowledge/best-practices/*.md`
- `knowledge/index.json`
- `knowledge/corpus/forge-practice-corpus.md`

## 当前提取策略

- 从 `data/store.json` 读取已有会话
- 只处理已经有轮次内容的会话
- 优先抽取 implementer / reviewer / riskExposerPlus 的有效信息
- 把结果压成：
  - `Key Takeaway`
  - `Best Practice`
  - `Risk Guardrail`
  - `Evidence Digest`

## 下一步可继续演化

1. 给 practice 增加标签：
   `问题类型 / 仓库 / 风险模式 / 修复模式 / 验证方式`
2. 把 `knowledge/index.json` 继续喂给 `claude-mem corpus`
3. 等 Hermes 本体本地可运行后，把这些结构化材料接入 Hermes 作为首选知识宿主
