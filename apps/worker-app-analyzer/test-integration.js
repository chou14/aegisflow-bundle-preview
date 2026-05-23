#!/usr/bin/env node
/**
 * 应用安装包分析器集成测试
 */

const path = require('path');
const fs = require('fs');
const analyzer = require('./index');
const analyzerService = require('./services/analyzer-service');

console.log('🔧 开始应用安装包分析器集成测试...\n');

// 测试配置
const TEST_CONFIG = {
  root: __dirname,
  pythonPath: process.env.PYTHON_PATH || 'python3'
};

// 1. 初始化测试
console.log('1. 测试初始化...');
analyzer.init(TEST_CONFIG);
console.log('   ✓ 分析器初始化成功');

// 2. 测试工具函数
console.log('\n2. 测试工具函数...');
console.log(`   - 当前时间: ${analyzer.nowIso()}`);
console.log(`   - 生成ID: ${analyzer.generateId('test')}`);

// 3. 测试文件类型检测
console.log('\n3. 测试文件类型检测...');

// 创建测试文件
const testDir = path.join(__dirname, 'test-runtime');
fs.mkdirSync(testDir, { recursive: true });

// 创建测试 ZIP 文件
const testZipPath = path.join(testDir, 'test-app.zip');
const AdmZip = require('adm-zip');
const zip = new AdmZip();
zip.addFile('app.exe', Buffer.from('MZ模拟可执行文件'));
zip.addFile('README.txt', Buffer.from('测试应用 v1.0.0'));
zip.writeZip(testZipPath);

const testJob = { filePath: testZipPath };
const fileInfo = analyzer.determineFileType(testJob);
console.log(`   - 文件: ${path.basename(testZipPath)}`);
console.log(`   - 类型: ${fileInfo.type}`);
console.log(`   - 大小: ${fileInfo.size} bytes`);

// 4. 测试压缩包分析
console.log('\n4. 测试压缩包分析...');
const analysisResult = await analyzer.analyze(testJob);

if (analysisResult.status === 'completed') {
  console.log(`   ✓ 分析成功 (ID: ${analysisResult.id})`);
  console.log(`   - 技术分析类型: ${analysisResult.technical_analysis.type}`);
  console.log(`   - 业务分析摘要: ${analysisResult.business_analysis.business_summary}`);
} else {
  console.log(`   ✗ 分析失败: ${analysisResult.error}`);
}

// 5. 测试错误处理
console.log('\n5. 测试错误处理...');
const invalidJob = { filePath: '/nonexistent/file.dmg' };
const errorResult = await analyzer.analyze(invalidJob);
if (errorResult.status === 'failed') {
  console.log(`   ✓ 错误处理正常: ${errorResult.error.substring(0, 100)}...`);
}

// 6. 测试服务集成
console.log('\n6. 测试服务集成...');
const express = require('express');
const app = express();
app.use(express.json());

const service = analyzerService.init(app, {
  prefix: '/test-api/analyzer',
  autoCleanup: false
});

console.log(`   ✓ 服务初始化成功 (前缀: ${service.routerPrefix})`);

// 7. 清理
console.log('\n7. 清理测试文件...');
try {
  fs.unlinkSync(testZipPath);
  fs.rmdirSync(testDir);
  console.log('   ✓ 测试文件清理完成');
} catch (e) {
  console.log(`   ⚠ 清理警告: ${e.message}`);
}

console.log('\n🎉 集成测试完成！');
console.log('\n📋 下一步:');
console.log('   1. 启动主服务器: node server.js');
console.log('   2. 访问 API: http://localhost:4338/api/analyzer/health');
console.log('   3. 上传文件测试: http://localhost:4338/api/analyzer/upload');
console.log('   4. 运行完整测试: npm test (在 worker-app-analyzer 目录)');
