# AGENTS.md

## 工作原则

- 先确认目标、约束、验收标准，再改代码。
- 优先最小可行改动，不做无关重构。
- 每个 changed line 必须能追溯到当前任务。
- 不删除、不格式化、不重写无关代码。
- 任何功能完成都必须能通过脚本验证。
- 不允许用“看起来正常”作为验收结论。

## 必跑命令

- `npm run validate:personal-os`
- `npm run personal-os:smoke`
- `bash scripts/verify_all.sh`

## 完成定义

一次任务只有满足以下条件才算完成：

1. 单元、契约、策略、烟测或对应验收脚本已运行。
2. `artifacts/acceptance` 下有可追溯报告。
3. 没有绕过 sandbox、权限、publish、main branch 保护。
4. `docs/acceptance/ACCEPTANCE_MATRIX.md` 对应项已更新。



<claude-mem-context>
# Memory Context

# [aegisflow-personal-os-engineering] recent context, 2026-05-04 11:38pm GMT+8

No previous sessions found.
</claude-mem-context>