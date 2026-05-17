/**
 * File Utilities — 文件处理工具函数
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync, spawn } = require('child_process');

/**
 * 安全地读取文件，如果文件不存在返回 null
 */
function safeReadFile(filePath, encoding = 'utf8') {
  try {
    return fs.readFileSync(filePath, encoding);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

/**
 * 安全地写入文件，创建目录如果不存在
 */
function safeWriteFile(filePath, content, encoding = 'utf8') {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  return fs.writeFileSync(filePath, content, encoding);
}

/**
 * 计算文件的 SHA256 哈希
 */
function computeFileHash(filePath) {
  const fileBuffer = fs.readFileSync(filePath);
  const hashSum = crypto.createHash('sha256');
  hashSum.update(fileBuffer);
  return hashSum.digest('hex');
}

/**
 * 获取文件的 MIME 类型（通过文件魔数）
 */
function detectMimeType(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const buffer = Buffer.alloc(4100); // 读取足够字节识别常见格式
  const bytesRead = fs.readSync(fd, buffer, 0, 4100, 0);
  fs.closeSync(fd);
  
  const header = buffer.slice(0, bytesRead);
  
  // DMG
  if (header.slice(0, 4).toString('hex') === '7801730d') {
    return 'application/x-apple-diskimage';
  }
  
  // MSI (复合文档)
  if (header.slice(0, 8).toString('hex') === 'd0cf11e0a1b11ae1') {
    return 'application/x-msi';
  }
  
  // ZIP
  if (header.slice(0, 4).toString('hex') === '504b0304' ||
      header.slice(0, 4).toString('hex') === '504b0506' ||
      header.slice(0, 4).toString('hex') === '504b0708') {
    return 'application/zip';
  }
  
  // PE (Windows EXE)
  if (header.slice(0, 2).toString('hex') === '4d5a') {
    return 'application/x-msdownload';
  }
  
  // Mach-O (macOS 可执行文件)
  if (header.slice(0, 4).toString('hex') === 'cffaedfe' || 
      header.slice(0, 4).toString('hex') === 'feedface' ||
      header.slice(0, 4).toString('hex') === 'cefaedfe' ||
      header.slice(0, 4).toString('hex') === 'feedfacf') {
    return 'application/x-mach-binary';
  }
  
  // 通过文件扩展名回退
  const ext = path.extname(filePath).toLowerCase();
  const mimeMap = {
    '.dmg': 'application/x-apple-diskimage',
    '.pkg': 'application/x-newton-compatible-pkg',
    '.app': 'application/x-apple-bundle',
    '.msi': 'application/x-msi',
    '.exe': 'application/x-msdownload',
    '.msix': 'application/x-msix',
    '.appx': 'application/x-appx',
    '.zip': 'application/zip',
    '.tar': 'application/x-tar',
    '.gz': 'application/gzip',
    '.tgz': 'application/gzip',
    '.rar': 'application/x-rar-compressed',
    '.7z': 'application/x-7z-compressed',
    '.deb': 'application/x-debian-package',
    '.rpm': 'application/x-rpm'
  };
  
  return mimeMap[ext] || 'application/octet-stream';
}

/**
 * 提取压缩包中的文本文件内容
 */
function extractTextFromArchive(archivePath, maxFiles = 10, maxSizePerFile = 10000) {
  const results = [];
  
  try {
    // 使用系统命令提取文本
    const fileCmd = `file --mime-type "${archivePath}"`;
    const mimeOutput = execSync(fileCmd, { encoding: 'utf8' });
    
    if (mimeOutput.includes('application/zip') || 
        mimeOutput.includes('application/x-zip')) {
      // ZIP 文件
      const zipInfo = execSync(`unzip -l "${archivePath}" | head -20`, { encoding: 'utf8' });
      results.push({
        type: 'archive_info',
        content: zipInfo
      });
      
      // 尝试提取文本文件
      const textFilesCmd = `unzip -Z1 "${archivePath}" | grep -E '\.(txt|md|rtf|html|xml|json|yml|yaml|properties|ini|cfg|conf)$' | head -${maxFiles}`;
      try {
        const textFileList = execSync(textFilesCmd, { encoding: 'utf8' }).trim().split('\n');
        
        for (const textFile of textFileList.slice(0, maxFiles)) {
          if (textFile) {
            try {
              const extractCmd = `unzip -p "${archivePath}" "${textFile}" | head -c ${maxSizePerFile}`;
              const content = execSync(extractCmd, { encoding: 'utf8', maxBuffer: maxSizePerFile * 2 });
              results.push({
                file: textFile,
                content: content,
                truncated: content.length >= maxSizePerFile
              });
            } catch (e) {
              // 跳过无法提取的文件
            }
          }
        }
      } catch (e) {
        // 没有文本文件或提取失败
      }
    }
  } catch (error) {
    console.warn(`[file-utils] Failed to extract text from archive: ${error.message}`);
  }
  
  return results;
}

/**
 * 安全地执行命令，返回结果或错误
 */
function safeExec(command, options = {}) {
  try {
    const result = execSync(command, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      ...options
    });
    return {
      success: true,
      output: result,
      error: null
    };
  } catch (error) {
    return {
      success: false,
      output: error.stdout || '',
      error: error.stderr || error.message,
      code: error.status || error.code
    };
  }
}

/**
 * 异步执行长时间运行的命令
 */
function spawnAsync(command, args = [], options = {}) {
  return new Promise((resolve, reject) => {
    const process = spawn(command, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      ...options
    });
    
    let stdout = '';
    let stderr = '';
    
    process.stdout.on('data', (data) => {
      stdout += data.toString();
    });
    
    process.stderr.on('data', (data) => {
      stderr += data.toString();
    });
    
    process.on('close', (code) => {
      resolve({
        code,
        stdout,
        stderr
      });
    });
    
    process.on('error', (error) => {
      reject(error);
    });
  });
}

/**
 * 创建临时目录并返回清理函数
 */
function createTempDir(prefix = 'analyzer_') {
  const tempDir = path.join('/tmp', `${prefix}${Date.now()}_${crypto.randomBytes(4).toString('hex')}`);
  fs.mkdirSync(tempDir, { recursive: true });
  
  return {
    path: tempDir,
    cleanup: () => {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch (e) {
        console.warn(`[file-utils] Failed to cleanup temp dir ${tempDir}:`, e.message);
      }
    }
  };
}

/**
 * 格式化文件大小为人类可读格式
 */
function formatFileSize(bytes, decimals = 2) {
  if (bytes === 0) return '0 Bytes';
  
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB'];
  
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

module.exports = {
  safeReadFile,
  safeWriteFile,
  computeFileHash,
  detectMimeType,
  extractTextFromArchive,
  safeExec,
  spawnAsync,
  createTempDir,
  formatFileSize
};
