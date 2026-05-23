# AegisFlow 公开知识博客操作指南

> 目标：从个人知识库到公开博客的完整发布链路，含 publish gate、Quartz 构建、敏感扫描、Caddy 静态托管。  
> 依赖：任务书 §10-§11，`packages/publish-gate/`，FeynmanPublishingEngine。

## 发布链路全景

```
knowledge/*.md               # 个人知识库
    │
    ▼
publish gate 检查            # 5 条硬约束
  ├─ publish:false → 不发布
  ├─ reviewed:true → 已审阅
  ├─ source_refs → 有引用来源
  ├─ 敏感扫描 → 拒绝敏感内容
  └─ report.md → 写入 runtime/publish/
    │
    ▼（publish:true 且全部通过）
collect public notes          # 收集公开笔记
    │
    ▼
validate frontmatter          # 验证 frontmatter 元数据
    │
    ▼
Quartz 构建                   # 生成静态站点
    │
    ▼
public-site/dist/             # 静态输出
    │
    ▼
Caddy 托管                    # https://${BLOG_DOMAIN}
```

## Publish Gate 5 条硬约束

| # | 约束 | 说明 |
|---|------|------|
| 1 | `publish:false` 默认 | 所有内容默认不发布，需显式 `publish:true` |
| 2 | `reviewed:true` 必需 | 必须经过人工审阅标记 |
| 3 | `source_refs` 必需 | 必须有信息来源引用 |
| 4 | 敏感扫描拒绝 | 包含敏感关键词的内容拒绝发布 |
| 5 | 写 `report.md` | 每次发布审核写入审核报告 |

## API 端点

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/publish/scan` | POST | 敏感内容扫描 |
| `/api/publish/build` | POST | 触发 Quartz 构建 |
| `/api/publish/promote` | POST | 提升 publish:false → reviewed → publish:true |
| `/api/publish/status` | GET | 发布状态查询 |
| `/api/publish/list` | GET | 发布列表 |

## 内容编写规范

### Frontmatter 格式

```markdown
---
title: "文章标题"
date: 2026-05-10
tags: [技术, 知识管理]
publish: false       # 默认 false，审阅后改 true
reviewed: false      # 默认 false，审阅后改 true
source_refs:
  - https://example.com/source1
  - "书籍：《xxx》第3章"
summary: "文章摘要"
---

文章正文...
```

### 从草稿到发布

```bash
# 1. 创作内容
nano knowledge/my-article.md

# 2. 扫描敏感内容
curl -X POST ${APP_DOMAIN}/api/publish/scan \
  -H 'Content-Type: application/json' \
  -d '{"path": "knowledge/my-article.md"}'

# 3. 审阅并更新 frontmatter
#   publish: true
#   reviewed: true

# 4. 构建公开站点
curl -X POST ${APP_DOMAIN}/api/publish/build

# 5. 验证
curl ${APP_DOMAIN}/api/publish/status
```

## 敏感扫描规则

敏感内容扫描器检查：
- 个人身份信息（PII）
- API 密钥/密码泄露
- 敏感财务数据
- 内部 IP/域名
- 未脱敏的用户数据

拒绝发布后，`report.md` 写入 `runtime/publish/` 并指明具体违规项。

## Quartz 构建

### 构建流程

1. 收集 `publish:true` 的笔记 → `public-site/content/`
2. 运行 Quartz 构建命令
3. 输出静态文件 → `public-site/dist/`
4. Caddy 自动托管 → `https://${BLOG_DOMAIN}`

### 手动构建

```bash
# 通过 API
curl -X POST ${APP_DOMAIN}/api/publish/build

# 或查看构建状态
curl ${APP_DOMAIN}/api/publish/status
```

## 知识库查询

| 端点 | 说明 |
|------|------|
| `/api/kb/today` | 今日知识卡片 |
| `/api/kb/latest` | 最新公开笔记 |
| `/api/kb/card/:id` | 单篇笔记详情 |
| `/api/kb/failed` | 发布失败的笔记 |
| `/api/kb/query?q=xxx` | 搜索知识库 |
| `/api/kb/ask?q=xxx` | AI 问答（无证据不编造） |

## Markdown 预览

内置 Markdown 预览支持：
- GitHub Flavored Markdown
- Mermaid 图表渲染（Kroki 后端）
- 代码语法高亮
- 深色/浅色模式切换
- 数学公式（KaTeX）

预览地址：`https://${APP_DOMAIN}/preview`

## 目录结构

```
project/
├── knowledge/                  # 知识库（所有笔记）
│   ├── index/                  # 索引
│   └── engineering-components/ # 工程组件
├── public-site/
│   ├── content/                # publish:true 的笔记（构建输入）
│   ├── quartz/                 # Quartz 配置
│   └── dist/                   # 静态站点输出
├── packages/publish-gate/      # 发布门禁包
│   ├── scan-sensitive-content.js
│   ├── validate-frontmatter.js
│   ├── collect-public-notes.js
│   └── build-quartz-content.js
└── runtime/publish/            # 发布审核报告
    └── report-*.md
```

## 常见问题

### Q: 文章不显示在公开博客上？

检查 frontmatter：
- `publish: true`？
- `reviewed: true`？
- 有 `source_refs`？
- 敏感扫描通过？

### Q: 构建失败？

1. 检查 Quartz 是否安装：`ls public-site/quartz/`
2. 检查 content 目录是否有内容
3. 查看构建日志

### Q: 如何回滚已发布内容？

将 frontmatter 改为 `publish: false`，重新构建即可。
