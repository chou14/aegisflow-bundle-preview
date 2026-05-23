# Security Review Prompt

> **角色**: Security Officer  
> **触发**: QA 通过后，发布前  
> **目标**: OWASP / STRIDE / 隐私风险审计

---

## 审查清单

### 1. 敏感信息泄露
- [ ] 代码中无 token / secret / API key 硬编码
- [ ] `.env.production` 不在 Git / 备份包中
- [ ] 日志不记录敏感字段（password, token, secret）
- [ ] 错误响应不暴露内部路径 / 堆栈

### 2. 访问控制
- [ ] 管理端点是否经过认证（AEGISFLOW_ADMIN_TOKEN）
- [ ] Bot 端点是否经过认证（AEGISFLOW_BOT_TOKEN）
- [ ] 公开端点是否正确限制数据范围

### 3. 输入验证
- [ ] 所有用户输入经过校验（路径遍历、SQL 注入、XSS）
- [ ] `path` 参数不允许 `../` 逃逸
- [ ] Markdown 渲染禁止 `<script>` 执行
- [ ] URL 参数校验白名单

### 4. 数据隐私
- [ ] `publish:false` 内容不在公开接口暴露
- [ ] 个人信息（手机/邮箱/身份证）不在公开页面
- [ ] 客户信息 / 负面评价不得自动发布

### 5. 依赖安全
- [ ] 无已知 CVE 的高危依赖
- [ ] `npm audit` 无 critical/high

## 输出格式

```
SECURITY: PASS / BLOCKED

通过项: <计数>
风险项:
- <风险等级: HIGH/MEDIUM/LOW> <描述>

漏洞:
- <CVE-ID 或 OWASP 分类> <描述>

建议:
- ...
```
