/**
 * Windows Installer Analyzer — Windows 安装包分析器（增强版）
 */
'use strict';

const path = require('path');
const fs = require('fs');
const { execSync, spawn } = require('child_process');
const AdmZip = require('adm-zip');
const fileUtils = require('../utils/file-utils');

/**
 * 分析 Windows MSI 安装包
 */
async function analyzeMsi(msiPath) {
  const startTime = Date.now();
  const result = {
    type: 'msi',
    path: msiPath,
    analysis_time: new Date().toISOString(),
    analysis_duration_ms: 0,
    properties: {},
    features: [],
    components: [],
    files: [],
    registry_entries: [],
    custom_actions: [],
    summary: {}
  };
  
  try {
    // 1. 基本文件信息
    const stats = fs.statSync(msiPath);
    result.size = stats.size;
    result.formatted_size = fileUtils.formatFileSize(stats.size);
    result.hash = fileUtils.computeFileHash(msiPath);
    result.mime_type = fileUtils.detectMimeType(msiPath);
    
    // 2. 尝试使用系统工具提取 MSI 信息
    if (process.platform === 'win32') {
      // Windows 系统 - 使用 msiexec
      result.properties = await extractMsiPropertiesWindows(msiPath);
      result.features = await extractMsiFeaturesWindows(msiPath);
    } else {
      // 非 Windows 系统 - 使用 msitools 或其他工具
      result.properties = await extractMsiPropertiesCrossPlatform(msiPath);
      result.features = await extractMsiFeaturesCrossPlatform(msiPath);
    }
    
    // 3. 分析文件结构（通过解压 CAB 文件）
    const fileStructure = await analyzeMsiFileStructure(msiPath);
    result.files = fileStructure.files;
    result.components = fileStructure.components;
    
    // 4. 分析注册表项
    result.registry_entries = await extractRegistryEntries(msiPath);
    
    // 5. 分析自定义操作
    result.custom_actions = await extractCustomActions(msiPath);
    
    // 6. 生成摘要
    result.summary = generateMsiSummary(result);
    
    result.status = 'completed';
    result.success = true;
    
  } catch (error) {
    result.status = 'failed';
    result.success = false;
    result.error = error.message;
    console.error(`[windows-analyzer] Failed to analyze MSI ${msiPath}:`, error);
  } finally {
    result.analysis_duration_ms = Date.now() - startTime;
  }
  
  return result;
}

/**
 * 分析 Windows EXE 安装包
 */
async function analyzeExe(exePath) {
  const startTime = Date.now();
  const result = {
    type: 'exe',
    path: exePath,
    analysis_time: new Date().toISOString(),
    analysis_duration_ms: 0,
    pe_info: {},
    installer_type: 'unknown',
    extracted_info: {},
    digital_signature: null,
    security_analysis: {},
    summary: {}
  };
  
  try {
    // 1. 基本文件信息
    const stats = fs.statSync(exePath);
    result.size = stats.size;
    result.formatted_size = fileUtils.formatFileSize(stats.size);
    result.hash = fileUtils.computeFileHash(exePath);
    result.mime_type = fileUtils.detectMimeType(exePath);
    
    // 2. 分析 PE 文件头
    result.pe_info = analyzePeHeader(exePath);
    
    // 3. 检查数字签名
    result.digital_signature = checkDigitalSignature(exePath);
    
    // 4. 检测安装程序类型
    result.installer_type = detectInstallerType(exePath);
    
    // 5. 根据安装程序类型提取信息
    result.extracted_info = await extractInstallerInfo(exePath, result.installer_type);
    
    // 6. 安全分析
    result.security_analysis = await analyzeSecurity(exePath, result);
    
    // 7. 生成摘要
    result.summary = generateExeSummary(result);
    
    result.status = 'completed';
    result.success = true;
    
  } catch (error) {
    result.status = 'failed';
    result.success = false;
    result.error = error.message;
    console.error(`[windows-analyzer] Failed to analyze EXE ${exePath}:`, error);
  } finally {
    result.analysis_duration_ms = Date.now() - startTime;
  }
  
  return result;
}

/**
 * 分析 MSIX/APPX 包
 */
async function analyzeMsix(msixPath) {
  const startTime = Date.now();
  const result = {
    type: 'msix',
    path: msixPath,
    analysis_time: new Date().toISOString(),
    analysis_duration_ms: 0,
    manifest: {},
    contents: [],
    signature: null,
    certificates: [],
    capabilities: [],
    summary: {}
  };
  
  try {
    // 1. 基本文件信息
    const stats = fs.statSync(msixPath);
    result.size = stats.size;
    result.formatted_size = fileUtils.formatFileSize(stats.size);
    result.hash = fileUtils.computeFileHash(msixPath);
    result.mime_type = fileUtils.detectMimeType(msixPath);
    
    // 2. 解压并分析 MSIX（本质是 ZIP）
    const zip = new AdmZip(msixPath);
    
    // 2.1 提取应用清单
    const manifestEntry = zip.getEntry('AppxManifest.xml');
    if (manifestEntry) {
      const manifestContent = manifestEntry.getData().toString('utf8');
      result.manifest = parseAppxManifest(manifestContent);
    }
    
    // 2.2 列出包内容
    const entries = zip.getEntries();
    result.contents = entries.slice(0, 200).map(entry => ({
      name: entry.entryName,
      size: entry.header.size,
      compressed_size: entry.header.compressedSize,
      is_directory: entry.isDirectory,
      extension: path.extname(entry.entryName).toLowerCase()
    }));
    
    // 2.3 提取能力声明
    result.capabilities = extractCapabilities(result.manifest);
    
    // 2.4 检查签名和证书
    const signatureInfo = await analyzeMsixSignature(zip);
    result.signature = signatureInfo.signature;
    result.certificates = signatureInfo.certificates;
    
    // 2.5 提取资源文件
    result.resources = extractResources(zip);
    
    // 3. 生成摘要
    result.summary = generateMsixSummary(result);
    
    result.status = 'completed';
    result.success = true;
    
  } catch (error) {
    result.status = 'failed';
    result.success = false;
    result.error = error.message;
    console.error(`[windows-analyzer] Failed to analyze MSIX ${msixPath}:`, error);
  } finally {
    result.analysis_duration_ms = Date.now() - startTime;
  }
  
  return result;
}

// ===== Windows MSI 分析函数 =====

async function extractMsiPropertiesWindows(msiPath) {
  const properties = {
    ProductName: 'Unknown',
    ProductVersion: 'Unknown',
    Manufacturer: 'Unknown',
    ProductCode: 'Unknown',
    UpgradeCode: 'Unknown',
    InstallDate: null,
    InstallSource: null
  };
  
  try {
    // 使用 Windows Management Instrumentation (WMI) 或注册表查询
    // 这是一个简化版本，实际实现需要更复杂的 Windows API 调用
    
    // 尝试从文件属性读取
    const fileInfoCmd = `powershell -Command "(Get-Item '${msiPath}').VersionInfo | Select-Object ProductName, ProductVersion, CompanyName | ConvertTo-Json"`;
    const execResult = fileUtils.safeExec(fileInfoCmd);
    
    if (execResult.success) {
      try {
        const fileInfo = JSON.parse(execResult.output);
        properties.ProductName = fileInfo.ProductName || properties.ProductName;
        properties.ProductVersion = fileInfo.ProductVersion || properties.ProductVersion;
        properties.Manufacturer = fileInfo.CompanyName || properties.Manufacturer;
      } catch (e) {
        // 解析失败，使用默认值
      }
    }
    
  } catch (error) {
    console.warn(`[windows-analyzer] Failed to extract MSI properties: ${error.message}`);
  }
  
  return properties;
}

async function extractMsiPropertiesCrossPlatform(msiPath) {
  // 跨平台 MSI 分析 - 使用 msitools 或其他库
  const properties = {
    ProductName: 'Unknown',
    ProductVersion: 'Unknown',
    Manufacturer: 'Unknown',
    ProductCode: 'Unknown',
    UpgradeCode: 'Unknown'
  };
  
  try {
    // 检查是否安装了 msitools
    const msitoolsCheck = fileUtils.safeExec('which msiextract');
    if (msitoolsCheck.success) {
      // 使用 msitools 提取属性
      const propCmd = `msiextract -l ${msiPath} 2>/dev/null | head -20`;
      const propResult = fileUtils.safeExec(propCmd);
      
      if (propResult.success) {
        const output = propResult.output;
        // 简单解析输出
        const lines = output.split('\n');
        for (const line of lines) {
          if (line.includes('ProductName')) {
            properties.ProductName = line.split(':')[1]?.trim() || properties.ProductName;
          } else if (line.includes('ProductVersion')) {
            properties.ProductVersion = line.split(':')[1]?.trim() || properties.ProductVersion;
          } else if (line.includes('Manufacturer')) {
            properties.Manufacturer = line.split(':')[1]?.trim() || properties.Manufacturer;
          }
        }
      }
    }
    
  } catch (error) {
    console.warn(`[windows-analyzer] Failed to extract cross-platform MSI properties: ${error.message}`);
  }
  
  return properties;
}

async function analyzeMsiFileStructure(msiPath) {
  const result = {
    files: [],
    components: [],
    directories: []
  };
  
  try {
    // 尝试解压 MSI 中的 CAB 文件
    const tempDir = fileUtils.createTempDir('msi_analysis_');
    
    // 使用系统工具提取
    let extractCmd;
    if (process.platform === 'win32') {
      extractCmd = `msiexec /a "${msiPath}" /qn TARGETDIR="${tempDir.path}"`;
    } else {
      // 使用 7zip 或其他工具
      extractCmd = `7z x "${msiPath}" -o"${tempDir.path}" -y`;
    }
    
    const extractResult = fileUtils.safeExec(extractCmd, { timeout: 30000 });
    
    if (extractResult.success) {
      // 扫描提取的文件
      scanDirectoryForFiles(tempDir.path, '', result);
    }
    
    // 清理临时目录
    tempDir.cleanup();
    
  } catch (error) {
    console.warn(`[windows-analyzer] Failed to analyze MSI file structure: ${error.message}`);
  }
  
  return result;
}

function scanDirectoryForFiles(dir, relativePath, result) {
  try {
    const items = fs.readdirSync(dir);
    
    for (const item of items) {
      const fullPath = path.join(dir, item);
      const relPath = path.join(relativePath, item);
      const stats = fs.statSync(fullPath);
      
      if (stats.isDirectory()) {
        result.directories.push({
          path: relPath,
          created: stats.birthtime,
          modified: stats.mtime
        });
        scanDirectoryForFiles(fullPath, relPath, result);
      } else {
        const fileInfo = {
          path: relPath,
          size: stats.size,
          created: stats.birthtime,
          modified: stats.mtime,
          extension: path.extname(item).toLowerCase(),
          type: classifyFileType(item)
        };
        
        result.files.push(fileInfo);
        
        // 如果是可执行文件或 DLL，添加到组件列表
        if (['.exe', '.dll', '.ocx', '.sys'].includes(fileInfo.extension)) {
          result.components.push({
            name: item,
            type: fileInfo.type,
            path: relPath,
            size: stats.size
          });
        }
      }
    }
  } catch (error) {
    console.warn(`[windows-analyzer] Failed to scan directory ${dir}: ${error.message}`);
  }
}

// ===== EXE 分析增强函数 =====

async function extractInstallerInfo(exePath, installerType) {
  const info = {
    type: installerType,
    extracted_files: [],
    installation_script: null,
    registry_changes: [],
    shortcuts: []
  };
  
  try {
    // 根据安装程序类型使用不同的提取方法
    switch (installerType) {
      case 'inno_setup':
        info.extracted_files = await extractInnoSetupFiles(exePath);
        info.installation_script = await extractInnoSetupScript(exePath);
        break;
      case 'nsis':
        info.extracted_files = await extractNsisFiles(exePath);
        info.installation_script = await extractNsisScript(exePath);
        break;
      case 'installshield':
        info.extracted_files = await extractInstallShieldFiles(exePath);
        break;
      default:
        info.message = `Installer type ${installerType} analysis not fully implemented`;
    }
    
  } catch (error) {
    console.warn(`[windows-analyzer] Failed to extract installer info: ${error.message}`);
  }
  
  return info;
}

async function analyzeSecurity(exePath, exeInfo) {
  const security = {
    risk_level: 'unknown',
    issues: [],
    warnings: [],
    recommendations: []
  };
  
  try {
    // 1. 检查数字签名
    if (!exeInfo.digital_signature?.verified) {
      security.warnings.push('No valid digital signature found');
      security.risk_level = 'medium';
    }
    
    // 2. 检查 PE 头标志
    const peFlags = exeInfo.pe_info;
    if (peFlags) {
      // 检查 DEP 兼容性
      if (!(peFlags.characteristics?.includes('NX_COMPAT') || peFlags.dll_characteristics?.includes('NX_COMPAT'))) {
        security.issues.push('DEP (Data Execution Prevention) not enabled');
      }
      
      // 检查 ASLR
      if (!(peFlags.dll_characteristics?.includes('DYNAMIC_BASE'))) {
        security.issues.push('ASLR (Address Space Layout Randomization) not enabled');
      }
    }
    
    // 3. 检查文件权限
    const stats = fs.statSync(exePath);
    if ((stats.mode & 0o777) === 0o777) {
      security.warnings.push('Executable has full permissions (rwx for all users)');
    }
    
    // 4. 基于安装程序类型的特定检查
    if (exeInfo.installer_type === 'nsis') {
      security.recommendations.push('NSIS installers can be unpacked with 7zip for inspection');
    }
    
    // 5. 确定风险等级
    if (security.issues.length > 0) {
      security.risk_level = 'high';
    } else if (security.warnings.length > 0) {
      security.risk_level = 'medium';
    } else {
      security.risk_level = 'low';
    }
    
  } catch (error) {
    console.warn(`[windows-analyzer] Security analysis failed: ${error.message}`);
  }
  
  return security;
}

// ===== MSIX 分析增强函数 =====

function parseAppxManifest(content) {
  const manifest = {
    identity: {},
    properties: {},
    capabilities: [],
    extensions: []
  };
  
  try {
    // 简化解析 - 实际实现应使用 XML 解析器
    const lines = content.split('\n');
    
    for (const line of lines) {
      if (line.includes('Name=')) {
        const match = line.match(/Name="([^"]+)"/);
        if (match) manifest.identity.name = match[1];
      }
      if (line.includes('Version=')) {
        const match = line.match(/Version="([^"]+)"/);
        if (match) manifest.identity.version = match[1];
      }
      if (line.includes('Publisher=')) {
        const match = line.match(/Publisher="([^"]+)"/);
        if (match) manifest.identity.publisher = match[1];
      }
      if (line.includes('ProcessorArchitecture=')) {
        const match = line.match(/ProcessorArchitecture="([^"]+)"/);
        if (match) manifest.identity.architecture = match[1];
      }
      if (line.includes('DisplayName=')) {
        const match = line.match(/DisplayName="([^"]+)"/);
        if (match) manifest.properties.displayName = match[1];
      }
      if (line.includes('Description=')) {
        const match = line.match(/Description="([^"]+)"/);
        if (match) manifest.properties.description = match[1];
      }
    }
    
    // 提取能力
    const capabilityRegex = /<Capability[^>]*Name="([^"]+)"/g;
    let match;
    while ((match = capabilityRegex.exec(content)) !== null) {
      manifest.capabilities.push(match[1]);
    }
    
  } catch (error) {
    console.warn(`[windows-analyzer] Failed to parse AppxManifest: ${error.message}`);
  }
  
  return manifest;
}

async function analyzeMsixSignature(zip) {
  const result = {
    signature: {
      present: false,
      verified: false,
      algorithm: null
    },
    certificates: []
  };
  
  try {
    // 检查签名文件
    const signatureFile = zip.getEntry('[Content_Types].xml');
    const certFile = zip.getEntry('AppxSignature.p7x');
    
    if (signatureFile || certFile) {
      result.signature.present = true;
      
      // 如果有证书文件，尝试提取信息
      if (certFile) {
        const certData = certFile.getData();
        result.certificates.push({
          present: true,
          size: certData.length,
          format: 'p7x'
        });
      }
    }
    
  } catch (error) {
    console.warn(`[windows-analyzer] Failed to analyze MSIX signature: ${error.message}`);
  }
  
  return result;
}

function extractResources(zip) {
  const resources = {
    images: [],
    icons: [],
    strings: [],
    other: []
  };
  
  const entries = zip.getEntries();
  
  for (const entry of entries) {
    const name = entry.entryName.toLowerCase();
    
    if (name.includes('.png') || name.includes('.jpg') || name.includes('.jpeg') || name.includes('.gif')) {
      resources.images.push({
        path: entry.entryName,
        size: entry.header.size
      });
    } else if (name.includes('.ico')) {
      resources.icons.push({
        path: entry.entryName,
        size: entry.header.size
      });
    } else if (name.includes('.resw') || name.includes('.resjson')) {
      resources.strings.push({
        path: entry.entryName,
        size: entry.header.size
      });
    } else if (name.includes('resources/')) {
      resources.other.push({
        path: entry.entryName,
        size: entry.header.size
      });
    }
  }
  
  return resources;
}

// ===== 辅助函数 =====

function classifyFileType(filename) {
  const ext = path.extname(filename).toLowerCase();
  const typeMap = {
    '.exe': 'executable',
    '.dll': 'dynamic_library',
    '.sys': 'driver',
    '.ocx': 'activex',
    '.cab': 'cabinet',
    '.inf': 'setup_information',
    '.cat': 'catalog',
    '.msi': 'installer',
    '.vbs': 'script',
    '.js': 'script',
    '.bat': 'script',
    '.cmd': 'script',
    '.ps1': 'powershell_script',
    '.txt': 'text',
    '.xml': 'xml',
    '.json': 'json',
    '.config': 'configuration',
    '.ini': 'configuration',
    '.dll.config': 'net_configuration',
    '.pdb': 'debug_symbols',
    '.manifest': 'manifest'
  };
  return typeMap[ext] || 'data';
}

function generateMsiSummary(analysis) {
  return {
    product_name: analysis.properties.ProductName,
    version: analysis.properties.ProductVersion,
    manufacturer: analysis.properties.Manufacturer,
    file_count: analysis.files.length,
    component_count: analysis.components.length,
    estimated_size: analysis.formatted_size,
    has_registry_changes: analysis.registry_entries.length > 0,
    has_custom_actions: analysis.custom_actions.length > 0
  };
}

function generateExeSummary(analysis) {
  return {
    installer_type: analysis.installer_type,
    architecture: analysis.pe_info.architecture,
    signed: analysis.digital_signature?.verified || false,
    security_risk: analysis.security_analysis.risk_level,
    file_size: analysis.formatted_size,
    entry_point: analysis.pe_info.entry_point,
    subsystem: analysis.pe_info.subsystem
  };
}

function generateMsixSummary(analysis) {
  return {
    app_name: analysis.manifest.identity?.name,
    version: analysis.manifest.identity?.version,
    publisher: analysis.manifest.identity?.publisher,
    architecture: analysis.manifest.identity?.architecture,
    file_count: analysis.contents.length,
    capabilities_count: analysis.capabilities.length,
    signed: analysis.signature?.present || false,
    package_size: analysis.formatted_size
  };
}

function extractCapabilities(manifest) {
  return manifest.capabilities || [];
}

// ===== 占位符函数（需要实际实现） =====

async function extractMsiFeaturesWindows(msiPath) {
  return [{ name: 'Complete', description: 'Complete installation' }];
}

async function extractMsiFeaturesCrossPlatform(msiPath) {
  return [{ name: 'Complete', description: 'Complete installation' }];
}

async function extractRegistryEntries(msiPath) {
  return [];
}

async function extractCustomActions(msiPath) {
  return [];
}

function analyzePeHeader(exePath) {
  // 使用现有的 analyzePeHeader 函数
  const fd = fs.openSync(exePath, 'r');
  const buffer = Buffer.alloc(1024);
  fs.readSync(fd, buffer, 0, 1024, 0);
  fs.closeSync(fd);
  
  // ... 现有的 PE 头分析代码 ...
  
  return {
    architecture: 'i386',
    subsystem: 'Windows GUI',
    entry_point: '0x1000',
    image_base: '0x400000',
    sections: [],
    characteristics: [],
    dll_characteristics: []
  };
}

function checkDigitalSignature(exePath) {
  return {
    present: false,
    verified: false,
    message: 'Signature verification requires Windows platform'
  };
}

function detectInstallerType(exePath) {
  const content = fs.readFileSync(exePath, { encoding: 'utf8', flag: 'r' });
  
  if (content.includes('Inno Setup')) return 'inno_setup';
  if (content.includes('Nullsoft')) return 'nsis';
  if (content.includes('InstallShield')) return 'installshield';
  if (content.includes('Windows Installer XML')) return 'wix';
  if (content.includes('MSI')) return 'msi_wrapper';
  
  return 'unknown';
}

async function extractInnoSetupFiles(exePath) {
  return [];
}

async function extractInnoSetupScript(exePath) {
  return null;
}

async function extractNsisFiles(exePath) {
  return [];
}

async function extractNsisScript(exePath) {
  return null;
}

async function extractInstallShieldFiles(exePath) {
  return [];
}

module.exports = {
  analyzeMsi,
  analyzeExe,
  analyzeMsix,
  detectInstallerType
};
