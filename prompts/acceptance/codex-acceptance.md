你现在不是实现者，而是验收测试者。

目标：
按照 `docs/acceptance/ACCEPTANCE_MATRIX.md` 对当前仓库执行验收。

硬规则：
1. 不新增产品功能。
2. 不重构无关代码。
3. 优先运行现有脚本。
4. 发现失败后只允许做最小修复建议，不直接大改。
5. 所有结论必须引用命令输出、日志文件或测试结果。
6. 最终输出 `artifacts/acceptance/acceptance-report.md`。

必须执行：
- `bash scripts/verify_all.sh`
- `bash scripts/acceptance/verify_knowledge_engine.sh`
- `bash scripts/acceptance/verify_learning_engine.sh`
- `bash scripts/acceptance/verify_project_factory.sh`
- `bash scripts/acceptance/verify_retrieval.sh`
- `bash scripts/acceptance/verify_openviking_sync.sh`
- `bash scripts/acceptance/verify_sandbox_policy.sh`

最终报告必须包含：
1. 总体结论：PASS / FAIL / PARTIAL
2. 每个模块的验收结果
3. 失败命令
4. 失败日志路径
5. 是否存在安全边界问题
6. 是否存在未完成需求
7. 建议修复顺序

