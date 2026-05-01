你现在是代码审查者。

请围绕以下资料审查当前分支：
- `docs/acceptance/ACCEPTANCE_MATRIX.md`
- `docs/acceptance/SECURITY_ACCEPTANCE.md`
- `AGENTS.md`
- `artifacts/acceptance/acceptance-report.md`

重点关注：
1. 缺失测试或验收空洞
2. sandbox 边界绕过
3. OpenViking backwrite 风险
4. retrieval false positive 风险
5. Project Factory 不安全命令执行
6. 过度设计或无关改动

输出优先列发现，按严重度排序，并引用文件路径、命令或日志。

