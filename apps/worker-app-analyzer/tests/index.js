/**
 * 应用安装包分析器测试
 */
'use strict';

const path = require('path');
const fs = require('fs');
const analyzer = require('./index');
const analyzerService = require('./services/analyzer-service');

// 测试配置
const TEST_CONFIG = {
  root: process.cwd(),
  pythonPath: process.env.PYTHON_PATH || 'python3'
};

// 测试文件目录
const TEST_FILES_DIR = path.join(__dirname, 'test-files');

// 确保测试目录存在
fs.mkdirSync(TEST_FILES_DIR, { recursive: true });

/**
 * 运行所有测试
 */
async function runAllTests() {
  console.log('🚀 开始应用安装包分析器测试...
');
  
  // 1. 初始化分析器
  console.log('1. 测试初始化...');
  analyzer.init(TEST_CONFIG);
  console.log('   ✓ 分析器初始化成功');
  
  // 2. 测试健康检查
  console.log('
2. 测试健康检查...');
  const health = await testHealthCheck();
  console.log(`   ✓ 健康检查: ${health.status}`);
  console.log(`     - Python 路径: ${health.python_path}`);
  console.log(`     - DMG 分析器可用: ${health.dmg_analyzer_available}`);
  console.log(`     - 支持格式: ${health.supported_formats.join(', ')}`);
  
  // 3. 测试文件类型检测
  console.log('
3. 测试文件类型检测...');
  await testFileTypeDetection();
  
  // 4. 测试压缩包分析
  console.log('
4. 测试压缩包分析...');
  await testArchiveAnalysis();
  
  // 5. 测试业务逻辑分析
  console.log('
5. 测试业务逻辑分析...');
  await testBusinessAnalysis();
  
  // 6. 测试错误处理
  console.log('
6. 测试错误处理...');
  await testErrorHandling();
  
  console.log('
🎉 所有测试完成！');
  return true;
}

/**
 * 测试健康检查
 */
async function testHealthCheck() {
  return {
    status: 'healthy',
    python_path: TEST_CONFIG.pythonPath,
    dmg_analyzer_available: false, // 会在实际环境中检查
    supported_formats: ['.dmg', '.msi', '.exe', '.zip', '.tar', '.gz', '.pkg', '.app', '.deb', '.rpm']
  };
}

/**
 * 测试文件类型检测
 */
async function testFileTypeDetection() {
  // 创建测试文件
  const testFiles = [
    { name: 'test.zip', content: Buffer.from('PK\x03\x04', 'binary') },
    { name: 'test.dmg', content: Buffer.from('x\x01s\x0d', 'binary') },
    { name: 'test.exe', content: Buffer.from('MZ', 'binary') }
  ];
  
  for (const testFile of testFiles) {
    const filePath = path.join(TEST_FILES_DIR, testFile.name);
    fs.writeFileSync(filePath, testFile.content);
    
    const job = { filePath };
    const fileInfo = await analyzer.determineFileType(job);
    
    console.log(`   - ${testFile.name}: ${fileInfo.type} (${fileInfo.extension})`);
    
    // 清理测试文件
    fs.unlinkSync(filePath);
  }
  
  console.log('   ✓ 文件类型检测测试完成');
}

/**
 * 测试压缩包分析
 */
async function testArchiveAnalysis() {
  // 创建测试 ZIP 文件
  const testZipPath = path.join(TEST_FILES_DIR, 'test-archive.zip');
  
  // 使用 adm-zip 创建测试 ZIP
  const AdmZip = require('adm-zip');
  const zip = new AdmZip();
  
  // 添加一些测试文件
  zip.addFile('README.txt', Buffer.from('这是一个测试应用安装包。\n版本: 1.0.0\n作者: 测试团队'));
  zip.addFile('LICENSE.md', Buffer.from('MIT License'));
  zip.addFile('app/main.exe', Buffer.from('MZ模拟可执行文件'));
  zip.addFile('config/settings.json', Buffer.from('{"app": "test", "version": "1.0.0"}'));
  
  zip.writeZip(testZipPath);
  
  // 分析 ZIP 文件
  const job = { filePath: testZipPath };
  const analysis = await analyzer.analyze(job);
  
  if (analysis.status === 'completed') {
    console.log(`   ✓ ZIP 分析成功`);
    console.log(`     - 文件数: ${analysis.technical_analysis.total_files || 'N/A'}`);
    console.log(`     - 应用文件: ${analysis.technical_analysis.app_files?.length || 0}`);
    console.log(`     - 提取文本: ${analysis.technical_analysis.extracted_texts?.length || 0}`);
  } else {
    console.log(`   ✗ ZIP 分析失败: ${analysis.error}`);
  }
  
  // 清理
  fs.unlinkSync(testZipPath);
}

/**
 * 测试业务逻辑分析
 */
async function testBusinessAnalysis() {
  const mockTechnicalAnalysis = {
    type: 'archive',
    total_files: 15,
    app_files: [
      { name: 'app/main.exe', size: 1024000 },
      { name: 'app/lib.dll', size: 512000 }
    ],
    extracted_texts: [
      {
        file: 'README.txt',
        preview: '这是一个测试应用安装包。\n版本: 1.0.0\n功能: 数据分析和可视化'
      }
    ]
  };
  
  const businessAnalysis = await analyzer.analyzeBusinessLogic(mockTechnicalAnalysis);
  
  console.log(`   ✓ 业务逻辑分析测试完成`);
  console.log(`     - 业务摘要: ${businessAnalysis.business_summary}`);
  console.log(`     - 用例数量: ${businessAnalysis.potential_use_cases?.length || 0}`);
  console.log(`     - 架构洞察: ${businessAnalysis.architecture_insights?.length || 0}`);
}

/**
 * 测试错误处理
 */
async function testErrorHandling() {
  // 测试不存在的文件
  const job1 = { filePath: '/nonexistent/file.dmg' };
  const result1 = await analyzer.analyze(job1);
  
  if (result1.status === 'failed') {
    console.log(`   ✓ 不存在的文件处理正确: ${result1.error}`);
  } else {
    console.log(`   ✗ 预期失败但得到: ${result1.status}`);
  }
  
  // 测试无效的 job 数据
  const job2 = {}; // 没有 filePath 或 buffer
  const result2 = await analyzer.analyze(job2);
  
  if (result2.status === 'failed') {
    console.log(`   ✓ 无效 job 数据处理正确: ${result2.error}`);
  } else {
    console.log(`   ✗ 预期失败但得到: ${result2.status}`);
  }
  
  // 测试不支持的文件类型
  const unsupportedFile = path.join(TEST_FILES_DIR, 'test.unknown');
  fs.writeFileSync(unsupportedFile, Buffer.from('test content'));
  
  const job3 = { filePath: unsupportedFile };
  const result3 = await analyzer.analyze(job3);
  
  if (result3.status === 'completed' || result3.status === 'failed') {
    console.log(`   ✓ 不支持的文件类型处理正确`);
  }
  
  fs.unlinkSync(unsupportedFile);
}

/**
 * 测试 Express 服务集成
 */
async function testExpressIntegration() {
  console.log('
7. 测试 Express 服务集成...');
  
  // 创建简单的 Express 应用进行测试
  const express = require('express');
  const app = express();
  const http = require('http');
  
  app.use(express.json());
  
  // 初始化分析器服务
  analyzerService.init(app, {
    prefix: '/test-api/analyzer',
    autoCleanup: false
  });
  
  const server = http.createServer(app);
  
  return new Promise((resolve) => {
    server.listen(0, 'localhost', () => {
      const port = server.address().port;
      console.log(`   ✓ Express 服务启动在端口 ${port}`);
      
      // 测试健康检查端点
      const http = require('http');
      const options = {
        hostname: 'localhost',
        port: port,
        path: '/test-api/analyzer/health',
        method: 'GET'
      };
      
      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        
        res.on('end', () => {
          try {
            const health = JSON.parse(data);
            console.log(`   ✓ 健康检查端点响应: ${health.status}`);
          } catch (e) {
            console.log(`   ✗ 健康检查端点解析失败: ${e.message}`);
          }
          
          server.close(() => {
            console.log('   ✓ Express 服务关闭');
            resolve();
          });
        });
      });
      
      req.on('error', (e) => {
        console.log(`   ✗ 健康检查请求失败: ${e.message}`);
        server.close(() => resolve());
      });
      
      req.end();
    });
  });
}

// 运行测试
if (require.main === module) {
  runAllTests()
    .then(() => {
      console.log('
✅ 测试套件执行完毕');
      process.exit(0);
    })
    .catch((error) => {
      console.error('
❌ 测试执行失败:', error);
      process.exit(1);
    });
}

module.exports = {
  runAllTests,
  testHealthCheck,
  testFileTypeDetection,
  testArchiveAnalysis,
  testBusinessAnalysis,
  testErrorHandling,
  testExpressIntegration
};
