/**
 * Application Package Analyzer Worker — 主入口。
 * 提供 DMG、Windows Installer 等应用安装包的分析能力。
 */
'use strict';

const path = require('path');
const windowsAnalyzer = require('./services/windows-analyzer');
const businessAnalyzer = require('./services/business-analyzer');


const fs = require('fs');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const AdmZip = require('adm-zip');
const fsExtra = require('fs-extra');
const { file } = require('tmp-promise');

let ROOT = process.cwd();
let PYTHON_PATH = process.env.PYTHON_PATH || 'python3';
let DMG_ANALYZER_PATH = null;

function init(options = {}) {
  if (options.root) ROOT = options.root;
  if (options.pythonPath) PYTHON_PATH = options.pythonPath;
  
  // 尝试查找 dmg_analyzer 路径
  const possiblePaths = [
    path.join(ROOT, '..', 'refuse-ctf--continue', 'dmg_analyzer'),
    path.join(ROOT, '..', '..', 'refuse-ctf--continue', 'dmg_analyzer'),
    path.join(process.cwd(), 'refuse-ctf--continue', 'dmg_analyzer')
  ];
  
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      DMG_ANALYZER_PATH = p;
      console.log(`[app-analyzer] Found dmg_analyzer at: ${p}`);
      break;
    }
  }
  
  if (!DMG_ANALYZER_PATH) {
    console.warn('[app-analyzer] dmg_analyzer path not found, DMG analysis will be unavailable');
  }
}

function nowIso() {
  return new Date().toISOString();
}

function generateId(prefix = 'analyzer') {
  const ts = nowIso().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(4).toString('hex');
  return `${prefix}_${ts}_${rand}`;
}

/**
 * 分析应用安装包
 */
async function analyze(job) {
  const startAt = nowIso();
  const id = job.id || generateId('analyzer');
  
  try {
    // 1. 验证输入
    if (!job.filePath && !job.buffer) {
      return {
        id,
        status: 'failed',
        error: 'Missing filePath or buffer in job',
        created_at: startAt
      };
    }
    
    // 2. 确定文件类型
    const fileInfo = await determineFileType(job);
    
    // 3. 根据文件类型调用相应的分析器
    let analysisResult;
    switch (fileInfo.type) {
      case 'dmg':
        analysisResult = await analyzeDmg(fileInfo);
        break;
      case 'msi':
      case 'exe':
      case 'msix':
        analysisResult = await analyzeWindowsInstaller(fileInfo);
        break;
      case 'zip':
      case 'tar':
      case 'gz':
        analysisResult = await analyzeArchive(fileInfo);
        break;
      default:
        analysisResult = await analyzeGeneric(fileInfo);
    }
    
    // 4. 应用业务逻辑分析
    const businessAnalysis = await analyzeBusinessLogic(analysisResult);
    
    return {
      id,
      status: 'completed',
      created_at: startAt,
      completed_at: nowIso(),
      file_info: fileInfo,
      technical_analysis: analysisResult,
      business_analysis: businessAnalysis
    };
    
  } catch (error) {
    console.error(`[app-analyzer] Analysis failed for job ${id}:`, error);
    return {
      id,
      status: 'failed',
      error: error.message || String(error),
      created_at: startAt,
      completed_at: nowIso()
    };
  }
}

/**
 * 确定文件类型
 */
async function determineFileType(job) {
  let filePath = job.filePath;
  let buffer = job.buffer;
  
  // 如果提供了 buffer，先写入临时文件
  if (buffer && !filePath) {
    const tmpFile = await file({ postfix: '.tmp' });
    await fsExtra.writeFile(tmpFile.path, buffer);
    filePath = tmpFile.path;
    // 注意：临时文件需要在分析完成后清理
  }
  
  const stats = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const fileName = path.basename(filePath);
  
  // 通过文件扩展名和魔数判断类型
  const typeMap = {
    '.dmg': 'dmg',
    '.msi': 'msi',
    '.exe': 'exe',
    '.msix': 'msix',
    '.appx': 'msix',
    '.zip': 'zip',
    '.tar': 'tar',
    '.gz': 'gz',
    '.tgz': 'tar',
    '.rar': 'archive',
    '.7z': 'archive'
  };
  
  let fileType = typeMap[ext] || 'unknown';
  
  // 读取文件头进一步确认
  if (fileType === 'unknown' || fileType === 'exe') {
    const fd = fs.openSync(filePath, 'r');
    const buffer = Buffer.alloc(8);
    fs.readSync(fd, buffer, 0, 8, 0);
    fs.closeSync(fd);
    
    const header = buffer.toString('hex');
    
    // DMG 魔数
    if (header.startsWith('7801730d')) {
      fileType = 'dmg';
    }
    // MSI 魔数 (D0CF11E0A1B11AE1 - compound file)
    else if (header.startsWith('d0cf11e0a1b11ae1')) {
      fileType = 'msi';
    }
    // ZIP 魔数
    else if (header.startsWith('504b0304') || header.startsWith('504b0506') || header.startsWith('504b0708')) {
      fileType = 'zip';
    }
  }
  
  return {
    path: filePath,
    name: fileName,
    size: stats.size,
    type: fileType,
    extension: ext,
    isTemporary: !job.filePath && !!job.buffer
  };
}

/**
 * 分析 DMG 文件
 */
async function analyzeDmg(fileInfo) {
  try {
    // 使用本地 Python 包装器
    const analyzerScript = path.join(__dirname, 'analyzer.py');
    if (!fs.existsSync(analyzerScript)) {
      throw new Error(`DMG analyzer script not found: ${analyzerScript}`);
    }
    
    return new Promise((resolve, reject) => {
      const pythonProcess = spawn(PYTHON_PATH, [analyzerScript, fileInfo.path], {
        cwd: __dirname,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          ...process.env,
          PYTHONPATH: path.join(ROOT, '..', 'refuse-ctf--continue') + ':' + (process.env.PYTHONPATH || '')
        }
      });
      
      let stdout = '';
      let stderr = '';
      
      pythonProcess.stdout.on('data', (data) => {
        stdout += data.toString();
      });
      
      pythonProcess.stderr.on('data', (data) => {
        stderr += data.toString();
      });
      
      pythonProcess.on('close', (code) => {
        if (code !== 0) {
          console.error(`[app-analyzer] DMG analyzer failed with code ${code}: ${stderr}`);
          reject(new Error(`DMG analyzer failed with code ${code}: ${stderr.substring(0, 200)}`));
          return;
        }
        
        try {
          const result = JSON.parse(stdout);
          if (result.success) {
            // 转换结果为标准格式
            resolve({
              type: 'dmg',
              file_info: fileInfo,
              success: true,
              mount_point: result.mount_info?.mount_point,
              total_files: result.scan_info?.total_files || 0,
              binary_files: result.scan_info?.binary_files || 0,
              config_files: result.scan_info?.config_files || 0,
              raw_report: result.report,
              analysis_time: nowIso()
            });
          } else {
            reject(new Error(result.error || 'DMG analysis failed'));
          }
        } catch (parseError) {
          console.error('[app-analyzer] Failed to parse DMG analyzer output:', parseError.message);
          console.error('Raw output:', stdout.substring(0, 500));
          reject(new Error(`Failed to parse DMG analyzer output: ${parseError.message}`));
        }
      });
      
      pythonProcess.on('error', (error) => {
        reject(new Error(`Failed to spawn DMG analyzer: ${error.message}`));
      });
    });
  } catch (error) {
    console.error(`[app-analyzer] DMG analysis failed for ${fileInfo.path}:`, error);
    return {
      type: 'dmg',
      file_info: fileInfo,
      success: false,
      error: error.message || String(error),
      analysis_time: nowIso()
    };
  }
}

/**
 * 分析 Windows 安装包
 */
/**
 * 分析 Windows 安装包
 */
async function analyzeWindowsInstaller(fileInfo) {
  try {
    const ext = fileInfo.extension.toLowerCase();
    
    switch (ext) {
      case '.msi':
        return await windowsAnalyzer.analyzeMsi(fileInfo.path);
      case '.exe':
        return await windowsAnalyzer.analyzeExe(fileInfo.path);
      case '.msix':
      case '.appx':
        return await windowsAnalyzer.analyzeMsix(fileInfo.path);
      default:
        return {
          type: 'windows_installer',
          file_info: fileInfo,
          status: 'unsupported_format',
          message: \`Unsupported Windows installer format: \${ext}\`
        };
    }
  } catch (error) {
    console.error(\`[app-analyzer] Windows installer analysis failed for \${fileInfo.path}:\`, error);
    return {
      type: 'windows_installer',
      file_info: fileInfo,
      status: 'failed',
      error: error.message || String(error)
    };
  }
}

/**
 * 分析压缩包
 */
async function analyzeArchive(fileInfo) {
  try {
    const zip = new AdmZip(fileInfo.path);
    const entries = zip.getEntries();
    
    const fileList = entries.map(entry => ({
      name: entry.entryName,
      size: entry.header.size,
      compressed_size: entry.header.compressedSize,
      is_directory: entry.isDirectory,
      comment: entry.comment || ''
    }));
    
    // 尝试查找应用相关文件
    const appFiles = fileList.filter(file => {
      const name = file.name.toLowerCase();
      return name.includes('.app/') || 
             name.includes('.exe') || 
             name.includes('.dmg') ||
             name.includes('install') ||
             name.includes('setup') ||
             name.endsWith('.pkg') ||
             name.endsWith('.mpkg');
    });
    
    // 提取 README、LICENSE 等文件内容
    const textFiles = fileList.filter(file => {
      const name = file.name.toLowerCase();
      return name.includes('readme') || 
             name.includes('license') ||
             name.includes('.txt') ||
             name.includes('.md') ||
             name.includes('.rtf');
    });
    
    const extractedTexts = [];
    for (const file of textFiles.slice(0, 5)) { // 限制数量
      try {
        const entry = zip.getEntry(file.name);
        if (entry && !entry.isDirectory) {
          const content = entry.getData().toString('utf8');
          extractedTexts.push({
            file: file.name,
            preview: content.substring(0, 1000)
          });
        }
      } catch (e) {
        // 忽略无法读取的文件
      }
    }
    
    return {
      type: 'archive',
      file_info: fileInfo,
      total_files: fileList.length,
      file_list: fileList.slice(0, 50), // 限制数量
      app_files: appFiles,
      extracted_texts: extractedTexts,
      compression_ratio: fileList.length > 0 ? 
        (fileList.reduce((sum, f) => sum + f.compressed_size, 0) / 
         fileList.reduce((sum, f) => sum + f.size, 0)).toFixed(2) : 0
    };
  } catch (error) {
    return {
      type: 'archive',
      file_info: fileInfo,
      error: `Failed to analyze archive: ${error.message}`,
      status: 'failed'
    };
  }
}

/**
 * 分析通用文件
 */
async function analyzeGeneric(fileInfo) {
  // 基本文件信息分析
  const fd = fs.openSync(fileInfo.path, 'r');
  const buffer = Buffer.alloc(1024);
  fs.readSync(fd, buffer, 0, 1024, 0);
  fs.closeSync(fd);
  
  const hexDump = buffer.toString('hex', 0, 64);
  const asciiPreview = buffer.toString('ascii', 0, 64).replace(/[^ -~]/g, '.');
  
  return {
    type: 'generic',
    file_info: fileInfo,
    hex_preview: hexDump,
    ascii_preview: asciiPreview,
    analysis: 'Generic file analysis - limited information available'
  };
}

/**
 * 业务逻辑分析
 */
async function analyzeBusinessLogic(technicalAnalysis) {
  try {
    return await businessAnalyzer.analyzeBusinessLogic(technicalAnalysis);
  } catch (error) {
    console.error('[app-analyzer] Business logic analysis failed:', error);
    return {
      business_summary: 'Business analysis failed: ' + error.message,
      potential_use_cases: [],
      architecture_insights: [],
      security_considerations: [],
      integration_points: [],
      recommendations: [],
      confidence_score: 0.5,
      status: 'failed',
      error: error.message
    };
  }
}

/**
 * 批量分析
 */
async function analyzeBatch(jobs) {
  const results = [];
  for (const job of jobs) {
    const result = await analyze(job);
    results.push(result);
  }
  return results;
}

module.exports = {
  init,
  analyze,
  analyzeBatch,
  nowIso,
  generateId
};
