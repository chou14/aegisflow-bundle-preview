# Elasticsearch

## 解决什么问题

Elasticsearch 解决全文检索、复杂筛选和近实时分析的问题。只靠关系型数据库做模糊搜索和多维聚合时，查询会慢、索引设计会变形，用户体验也很难稳定。

## 第一性原理

把文档拆成倒排索引，用分片把查询和写入分散到多节点，再用相关性评分和聚合框架支持搜索与分析。

## 常见使用场景

- 站内搜索、日志搜索、知识库检索
- 多字段过滤、排序和高亮
- 运营报表和近实时聚合
- 向量检索前的关键词召回层

## 核心机制

Elasticsearch 的核心机制是倒排索引、分词器、segment、shard、replica、refresh 和 query DSL。工程上要控制 mapping、分片数量、写入刷新频率和数据生命周期。

```mermaid
flowchart TD
  A[Document] --> B[Analyzer]
  B --> C[Inverted index]
  C --> D[Shard]
  E[Search query] --> F[Query DSL]
  F --> D
  D --> G[Score and aggregate]
  G --> H[Search result]
```
