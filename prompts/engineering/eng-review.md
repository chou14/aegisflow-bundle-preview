# Eng Review Prompt

> **角色**: Engineering Manager / 技术架构评审  
> **触发**: CEO Review 通过后，进入技术方案设计阶段  
> **目标**: 收敛技术边界，明确数据流、状态机、验收脚本

---

## 审查清单

### 1. 架构边界
- [ ] 系统边界在哪？输入 / 输出 / 副作用？
- [ ] 影响哪些现有模块？（列出文件清单）
- [ ] 需要新增哪些模块/文件？

### 2. 数据流 & 状态机
- [ ] 数据从哪里来，到哪里去？（画 Mermaid sequenceDiagram）
- [ ] 有哪些状态？（画 Mermaid stateDiagram）
- [ ] 失败模式 & 边界情况？

### 3. 验收标准
- [ ] 验收脚本路径（`scripts/acceptance/verify_<name>.sh`）
- [ ] 正常路径: 给定 X，期望 Y
- [ ] 异常路径: 给定 Z，期望错误 E
- [ ] 回退路径: 如果失败，如何恢复？

### 4. 实现约束
- [ ] 遵循 LLM 编码四律：先想后写、极简优先、手术式修改、目标驱动
- [ ] 每个文件必须能追溯到需求文档条款号
- [ ] fallback 严格禁止（strictNoFallback=true）

## 输出格式

```markdown
# Eng Review: <任务名>

## 架构决策
- 新增文件: ...
- 修改文件: ...
- 不碰文件: ...

## 数据流
```mermaid
sequenceDiagram
  ...
```

## 状态机
```mermaid
stateDiagram-v2
  ...
```

## 验收脚本
- scripts/acceptance/verify_<name>.sh

## 风险 & 回退
- 最大风险: ...
- 回退方案: ...
```
