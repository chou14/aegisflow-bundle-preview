# Lazy Loading

## 解决什么问题

Lazy Loading 解决一次性加载过多资源导致首屏慢、内存高和带宽浪费的问题。它把非关键资源推迟到用户需要时再加载。

## 第一性原理

把系统启动路径拆成关键路径和非关键路径，优先交付可交互最小集合，再用视口、路由或事件触发后续资源加载。

## 常见使用场景

- 图片、视频和长列表按需加载
- 路由级代码分包
- 大组件、图表、编辑器延迟初始化
- 数据分页和无限滚动

## 核心机制

核心机制包括 IntersectionObserver、dynamic import、chunk splitting、占位骨架、缓存和预取。工程上要避免布局抖动、重复请求和延迟加载导致的交互空洞。

```mermaid
flowchart TD
  A[Initial route] --> B[Load critical shell]
  B --> C[Render above the fold]
  C --> D{Need deferred asset?}
  D -- viewport/event --> E[Load chunk or media]
  E --> F[Hydrate component]
  D -- no --> G[Keep resource deferred]
```
