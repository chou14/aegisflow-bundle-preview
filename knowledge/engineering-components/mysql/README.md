# MySQL

## 解决什么问题

MySQL 解决结构化业务数据的可靠存储、一致查询和事务更新问题。没有数据库事务，订单、账户、库存等核心状态会难以保证原子性和可追溯性。

## 第一性原理

用表结构约束业务事实，用 B+Tree 索引降低查询成本，用事务日志和 MVCC 在并发读写下平衡一致性、隔离性与吞吐。

## 常见使用场景

- 用户、订单、支付、库存等核心业务表
- 需要事务边界的状态流转
- 管理后台查询与报表聚合
- 审计字段和可恢复数据链路

## 核心机制

MySQL 的核心机制包括 SQL 优化器、B+Tree 索引、InnoDB buffer pool、redo/undo log、binlog、MVCC 和锁。工程上要关注慢查询、索引失效、事务过大和主从延迟。

```mermaid
flowchart TD
  A[Business command] --> B[SQL parser and optimizer]
  B --> C[Index lookup]
  C --> D[InnoDB buffer pool]
  D --> E[Undo and redo log]
  E --> F[Commit transaction]
  F --> G[Binlog replication]
```
