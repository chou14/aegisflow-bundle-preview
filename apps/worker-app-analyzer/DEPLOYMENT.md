# 应用安装包分析器部署指南

## 系统要求
- Node.js 16+
- Python 3.8+ (用于 DMG 分析)
- macOS 或 Linux (Windows 支持有限)

## 安装步骤

### 1. 安装 Node.js 依赖
```bash
cd /Users/easonchan/Desktop/aegisflow-personal-os-engineering
npm install
```

### 2. 安装 Python 依赖 (DMG 分析器)
```bash
cd /Users/easonchan/Desktop/refuse-ctf--continue
pip install -r requirements.txt
```

### 3. 启动服务器
```bash
cd /Users/easonchan/Desktop/aegisflow-personal-os-engineering
node server.js
```

服务器将在 http://localhost:4338 启动

## 访问应用分析器

1. **主入口**: http://localhost:4338/analyzer
2. **分析界面**: http://localhost:4338/app-analyzer
3. **API 文档**: http://localhost:4338/api/analyzer/health

## API 端点

- `POST /api/analyzer/upload` - 上传并分析文件
- `POST /api/analyzer/upload-batch` - 批量上传分析
- `POST /api/analyzer/analyze` - 直接分析 (文件路径/URL/base64)
- `GET /api/analyzer/health` - 健康检查
- `GET /api/analyzer/history` - 分析历史

## 支持的文件格式

- **macOS**: .dmg, .pkg, .mpkg, .app
- **Windows**: .msi, .exe, .msix, .appx
- **压缩包**: .zip, .tar, .gz, .tgz, .rar, .7z
- **Linux**: .deb, .rpm

## 配置选项

### 环境变量
```bash
export PORT=4338
export PYTHON_PATH=python3
export LLM_ENABLED=true
export LLM_API_KEY=your_api_key_here
```

### 分析器配置
在 `server.js` 中修改:
```javascript
analyzerService.init(app, {
  prefix: '/api/analyzer',
  autoCleanup: true,
  maxFileSize: '500MB'
});
```

## 故障排除

### DMG 分析器不可用
```bash
# 检查 dmg_analyzer 路径
ls -la ../refuse-ctf--continue/dmg_analyzer/

# 设置 Python 路径
export PYTHONPATH=/Users/easonchan/Desktop/refuse-ctf--continue:$PYTHONPATH
```

### 文件上传失败
- 检查文件大小限制 (默认 500MB)
- 验证文件类型是否支持
- 检查磁盘空间

### API 无法访问
```bash
# 检查服务器是否运行
curl http://localhost:4338/api/analyzer/health

# 检查端口是否被占用
lsof -i :4338
```

## 性能优化建议

1. **启用缓存**: 对重复文件分析结果进行缓存
2. **调整文件大小限制**: 根据服务器资源调整
3. **使用 CDN**: 对于生产环境，使用 CDN 提供前端文件
4. **数据库集成**: 添加分析结果存储和查询功能

## 安全注意事项

1. **文件类型验证**: 严格验证上传文件类型
2. **大小限制**: 防止大文件 DoS 攻击
3. **沙箱执行**: Python 分析器在受限环境中运行
4. **自动清理**: 临时文件自动删除

## 扩展开发

### 添加新的分析器
1. 在 `services/` 目录创建新模块
2. 实现标准分析接口
3. 在 `index.js` 中集成
4. 添加测试用例

### 集成 LLM 提供商
1. 在 `business-analyzer.js` 中添加新的 LLM 提供商
2. 配置环境变量
3. 更新业务分析逻辑
