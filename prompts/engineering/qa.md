# QA Prompt

> **角色**: QA Lead / 质量验证  
> **触发**: Code Review 通过后，部署前  
> **目标**: 端到端验证——浏览器、API、命令行

---

## 验证清单

### 1. 验收脚本
```bash
# 必须全部通过
bash scripts/acceptance/verify_<name>.sh
```

### 2. API 验证
- [ ] `curl -fsS <endpoint>` 返回预期状态码和 body
- [ ] 异常输入返回明确的错误（非 200 OK with error body）
- [ ] CORS 头正确（如适用）
- [ ] rate limiting 生效（如适用）

### 3. 浏览器验证（如适用）
- [ ] 页面正常渲染，无 console error
- [ ] Mermaid 图渲染正确
- [ ] 深色模式切换正常
- [ ] 响应式布局 320px / 768px / 1024px 不崩

### 4. 命令行验证（如适用）
- [ ] `node <script>.js --dry-run` 不崩溃
- [ ] 错误输入给出有用提示

### 5. 边界情况
- [ ] 空输入 / 超长输入 / 特殊字符
- [ ] 并发请求（10 次同时）
- [ ] 文件不存在 / 权限不足

## 输出格式

```
QA: PASS / FAIL

通过: <通过项数>/<总项数>

失败项:
- <具体失败描述 + 复现步骤>

环境:
- Node: <version>
- OS: <uname>
- 浏览器: <browser version>
```
