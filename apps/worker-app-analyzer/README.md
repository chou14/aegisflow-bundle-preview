# Application Package Analyzer Worker

应用安装包分析器 Worker，为 AegisFlow Personal OS 提供 DMG、Windows Installer 等应用安装包的分析能力。

## 功能特性

- **多格式支持**: DMG、MSI、EXE、MSIX、ZIP、TAR、PKG、APP、DEB、RPM 等
- **深度分析**: 文件结构、元数据、依赖关系、安全特征
- **业务洞察**: 应用功能分析、架构评估、集成点识别
- **可扩展架构**: 模块化设计，易于添加新的分析器
- **安全处理**: 沙箱环境执行，自动清理临时文件
- **REST API**: 完整的 HTTP API 接口

## 快速开始

### 安装依赖

```bash
cd apps/worker-app-analyzer
npm install
```

### 集成到主应用

在 `server.js` 中添加:

```javascript
const appAnalyzer = require('./apps/worker-app-analyzer');
const analyzerService = require('./apps/worker-app-analyzer/services/analyzer-service');

// 初始化分析器
appAnalyzer.init({ root: __dirname });

// 集成 API 路由
analyzerService.init(app, {
  prefix: '/api/analyzer',
  autoCleanup: true
});
```

### 运行测试

```bash
cd apps/worker-app-analyzer
npm test
```

## API 接口

### 上传并分析文件

```http
POST /api/analyzer/upload
Content-Type: multipart/form-data

file: <安装包文件>
```

**响应示例**:
```json
{
  "status": "success",
  "job_id": "analyzer_20240517_abc123",
  "analysis": {
    "status": "completed",
    "file_info": {
      "name": "app.dmg",
      "size": 104857600,
      "type": "dmg"
    },
    "technical_analysis": {
      "type": "dmg",
      "mount_point": "/Volumes/App Installer",
      "files": [...],
      "permissions": [...]
    },
    "business_analysis": {
      "business_summary": "数据分析工具",
      "potential_use_cases": ["数据可视化", "报表生成"],
      "security_considerations": ["需要文件系统访问权限"]
    }
  }
}
```

### 批量上传

```http
POST /api/analyzer/upload-batch
Content-Type: multipart/form-data

files: [<文件1>, <文件2>, ...]
```

### 直接分析

```http
POST /api/analyzer/analyze
Content-Type: application/json

{
  "filePath": "/path/to/installer.msi",
  "url": "https://example.com/app.zip",
  "base64Data": "UEsDBBQAAAAIA..."
}
```

### 健康检查

```http
GET /api/analyzer/health
```

## 分析器类型

### DMG 分析器
- 依赖: `refuse-ctf--continue/dmg_analyzer` Python 模块
- 功能: 挂载 DMG、扫描文件系统、提取元数据
- 输出: 完整的文件列表、权限信息、签名状态

### Windows 安装包分析器
- **MSI**: 提取属性、功能、组件、文件、注册表项
- **EXE**: PE 文件分析、安装程序类型识别、数字签名验证
- **MSIX/APPX**: 清单解析、包内容检查、签名验证

### 压缩包分析器
- **ZIP/TAR/GZ**: 内容列表、文本提取、压缩率计算
- **RAR/7Z**: 基础信息提取（需要系统工具支持）

### 通用分析器
- 文件头分析、魔数识别、基本元数据提取

## 业务逻辑分析

通过 LLM 集成提供智能分析:

1. **功能识别**: 自动识别应用的主要功能
2. **架构评估**: 分析应用的技术架构和依赖
3. **安全评估**: 识别潜在的安全风险和权限需求
4. **集成建议**: 提供与其他系统的集成方案
5. **部署指南**: 生成部署和配置建议

## 配置选项

### 环境变量
```bash
export PYTHON_PATH=python3
export MAX_FILE_SIZE=500MB
export AUTO_CLEANUP=true
```

### 初始化参数
```javascript
appAnalyzer.init({
  root: __dirname,           // 项目根目录
  pythonPath: 'python3',     // Python 解释器路径
  dmgAnalyzerPath: '/custom/path'  // 自定义 DMG 分析器路径
});

analyzerService.init(app, {
  prefix: '/api/analyzer',   // API 前缀
  autoCleanup: true,         // 自动清理上传文件
  maxFileSize: '500MB',      // 最大文件大小
  allowedTypes: ['.dmg', '.msi', '.exe']  // 允许的文件类型
});
```

## 开发指南

### 添加新的分析器

1. 在 `services/` 目录创建新的分析器模块
2. 实现标准分析接口
3. 在主 `index.js` 中集成
4. 添加测试用例

**示例分析器结构**:
```javascript
module.exports = {
  analyze: async function(fileInfo) {
    // 分析逻辑
    return {
      type: 'custom_format',
      // ... 分析结果
    };
  }
};
```

### 扩展业务分析

修改 `analyzeBusinessLogic` 函数以集成更强大的 LLM 能力:

```javascript
async function analyzeBusinessLogic(technicalAnalysis) {
  // 调用 LLM API 进行深度分析
  const llmAnalysis = await callLlmApi({
    technical_data: technicalAnalysis,
    analysis_type: 'business_insights'
  });
  
  return {
    business_summary: llmAnalysis.summary,
    potential_use_cases: llmAnalysis.use_cases,
    // ... 其他字段
  };
}
```

## 安全考虑

1. **文件大小限制**: 默认 500MB，防止 DoS 攻击
2. **文件类型验证**: 白名单验证，防止恶意文件上传
3. **沙箱执行**: 分析器在隔离环境中运行
4. **自动清理**: 临时文件自动删除，防止存储泄露
5. **输入验证**: 所有 API 输入都经过严格验证
6. **错误处理**: 安全的错误信息，不泄露系统细节

## 故障排除

### DMG 分析器不可用
```bash
# 检查 dmg_analyzer 路径
ls -la ../refuse-ctf--continue/dmg_analyzer/

# 设置自定义路径
appAnalyzer.init({
  dmgAnalyzerPath: '/absolute/path/to/dmg_analyzer'
});
```

### Python 依赖问题
```bash
# 检查 Python 版本
python3 --version

# 安装 dmg_analyzer 依赖
cd ../refuse-ctf--continue/dmg_analyzer
pip install -r requirements.txt
```

### 文件上传失败
- 检查文件大小限制
- 验证文件类型是否在允许列表中
- 检查磁盘空间
- 查看服务器日志获取详细错误

## 性能优化

1. **缓存分析结果**: 对相同文件哈希的结果进行缓存
2. **并行处理**: 支持批量文件的并行分析
3. **增量分析**: 对已分析文件只进行增量更新
4. **资源限制**: 控制并发分析任务数量
5. **结果压缩**: 对大型分析结果进行压缩存储

## 路线图

- [ ] LLM 深度集成
- [ ] Android APK 分析器
- [ ] Linux 包分析器 (deb, rpm)
- [ ] Docker 镜像分析器
- [ ] 实时分析仪表板
- [ ] 分析结果数据库
- [ ] 自动化安全扫描
- [ ] 合规性检查

## 许可证

MIT License
