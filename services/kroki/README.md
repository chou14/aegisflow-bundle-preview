# Kroki — 本地自托管统一图表渲染服务

Kroki 将 Mermaid、PlantUML、D2、Graphviz 等图引擎统一为 HTTP API。

## 启动

```bash
docker compose -f services/kroki/docker-compose.kroki.yml up -d
```

或使用脚本：

```bash
bash scripts/visualization/start-kroki.sh
```

## 健康检查

```bash
curl http://127.0.0.1:8000/
bash scripts/visualization/check-kroki.sh
```

## 支持的引擎

| 引擎 | API 路径 |
|------|---------|
| Mermaid | POST /mermaid/svg |
| PlantUML | POST /plantuml/svg |
| D2 | POST /d2/svg |
| Graphviz | POST /graphviz/svg |

## 约束

- 只绑定 `127.0.0.1`，不暴露到外部网络。
- 不使用 `kroki.io` 公共服务。
- 所有渲染请求产生日志记录。
