# Redis

## 解决什么问题

Redis 解决高频读写、短生命周期状态和跨进程共享缓存的问题。没有它时，所有请求会直接打到数据库或应用内存，读放大、锁竞争和实例重启丢状态都会变成系统瓶颈。

## 第一性原理

把最热、最短路径的数据放在内存结构里，用单线程事件循环减少锁开销，再用过期策略、持久化和主从复制控制成本与可靠性边界。

## 常见使用场景

- 热点缓存与缓存预热
- 分布式锁和幂等 token
- 限流计数器、排行榜、会话状态
- 轻量消息队列或延迟队列

## 核心机制

Redis 的核心机制是内存数据结构、事件循环、过期淘汰、RDB/AOF 持久化、复制与哨兵/集群高可用。工程上要重点治理缓存穿透、击穿、雪崩和大 key。

```mermaid
flowchart TD
  A[Request] --> B{Cache hit?}
  B -- yes --> C[Return Redis value]
  B -- no --> D[Read database]
  D --> E[Write Redis with TTL]
  E --> C
  C --> F[Observe latency and hit rate]
```
