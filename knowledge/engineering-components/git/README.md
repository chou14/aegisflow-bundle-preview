# Git

## 解决什么问题

Git 解决多人协作下代码版本、变更追踪、分支隔离和回滚的问题。没有版本控制，代码修改无法审计，实验和发布会互相污染。

## 第一性原理

Git 把内容快照组织成不可变对象，用提交图记录历史，用分支引用指向提交，再通过 merge/rebase 管理不同工作线的收敛。

## 常见使用场景

- 功能分支开发和代码 review
- 版本发布、tag 和 hotfix
- 回滚、bisect 和审计
- agent 任务隔离与可追溯 diff

## 核心机制

核心机制包括 blob/tree/commit 对象、引用、索引区、工作区、分支、merge、rebase 和 remote。工程上要明确 main 保护、PR 审批、commit 粒度和冲突处理策略。

```mermaid
flowchart TD
  A[Working tree] --> B[Index]
  B --> C[Commit object]
  C --> D[Branch ref]
  D --> E[Pull request]
  E --> F[Review]
  F --> G[Protected main merge]
```
