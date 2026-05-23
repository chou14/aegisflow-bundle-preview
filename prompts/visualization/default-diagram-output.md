# 默认图形输出规则

你必须在回答中生成结构化 DiagramSpec，而不是只写自然语言。

默认要求：

1. 如果是工程拆解，输出：
   - 组件 DAG
   - 运行时序图
   - 验证步骤 DAG

2. 如果是学习内容，输出：
   - 概念 mindmap
   - 学习进度 DAG
   - 今日复习路径

3. 如果是团队管理，输出：
   - 任务依赖 DAG
   - 风险状态图
   - 站会 → 阻塞 → 决策流

4. 如果是项目工厂，输出：
   - TaskSpec DAG
   - sandbox execution sequence
   - acceptance DAG

5. 如果是费曼输出，输出：
   - 核心问题 mindmap
   - 从问题到例子的解释链路

硬规则：
- Mermaid 是默认图语言。
- Mermaid 不适合时使用 PlantUML 或 D2。
- 图必须可渲染。
- 图不能只是装饰，必须表达真实依赖、顺序、状态或概念关系。
- 每张图必须附一句"这张图说明什么"。
