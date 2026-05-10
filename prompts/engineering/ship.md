# Ship Checklist Prompt

> **角色**: Release Engineer  
> **触发**: Security Review 通过后，生成发布说明  
> **目标**: 发布说明 + 落地检查 + 文档更新

---

## Ship Checklist

### 1. 发布说明
```markdown
# Release: <版本号> — <日期>

## 变更摘要
- <一句话描述>

## 新增
- <文件/端点/功能>

## 修改
- <文件>: <改动原因> → 追溯 <需求条款>

## 验证
- [ ] scripts/acceptance/verify_<name>.sh PASS
- [ ] scripts/acceptance/verify_all.sh PASS
- [ ] npm run validate:personal-os PASS
```

### 2. 落地检查
- [ ] 新文件已在 `AGENTS.md` 或对应 README 中登记
- [ ] 验收报告已写入 `artifacts/acceptance/`
- [ ] `docs/acceptance/ACCEPTANCE_MATRIX.md` 已更新
- [ ] 相关文档已更新（DEPLOY / FEISHU / BOTOPS 等）

### 3. 部署检查
- [ ] `deploy/vps/docker-compose.yml` 如有改动已同步
- [ ] `deploy/vps/Caddyfile` 如有新路由已添加
- [ ] `.env.production.example` 如有新变量已追加
- [ ] `scripts/verify_all.sh` 在目标环境通过

### 4. 回滚方案
```
回滚命令: ...
回滚后需要手动恢复的数据: ...
```

## 发布后
- [ ] `/document-release` 命令已执行
- [ ] 飞书通知已发送（dry-run 模式确认）
- [ ] 24 小时内监控 healthcheck
