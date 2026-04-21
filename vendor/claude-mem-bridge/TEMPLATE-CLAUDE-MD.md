# Forge Bundle Context Stub

把下面内容注入到项目级 `CLAUDE.md` 或其他 markdown 工作记忆文件中：

<claude-mem-context>
Use the latest files under `.aegisflow/bridge/claude-mem/` as fresh memory packets.

Priority:
1. latest `*.memory.md`
2. latest `*.memory.json`
3. `.aegisflow/scaffolds/claude-mem/bridge.md`

When continuing the same project, preserve:
- round summary
- interventions
- provider failures
- concrete write-back actions
</claude-mem-context>
