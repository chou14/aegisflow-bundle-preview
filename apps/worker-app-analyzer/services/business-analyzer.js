/**
 * Business Logic Analyzer — 业务逻辑分析和 LLM 增强模块
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// LLM 配置
const LLM_CONFIG = {
  enabled: process.env.LLM_ENABLED === 'true',
  provider: process.env.LLM_PROVIDER || 'openai',
  model: process.env.LLM_MODEL || 'gpt-4',
  api_key: process.env.LLM_API_KEY,
  temperature: 0.3,
  max_tokens: 2000
};

/**
 * 分析业务逻辑（集成 LLM）
 */
async function analyzeBusinessLogic(technicalAnalysis) {
  const analysisId = `business_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const startTime = Date.now();
  
  const result = {
    analysis_id: analysisId,
    analysis_time: new Date().toISOString(),
    analysis_duration_ms: 0,
    business_summary: '',
    potential_use_cases: [],
    architecture_insights: [],
    security_considerations: [],
    integration_points: [],
    recommendations: [],
    llm_used: LLM_CONFIG.enabled,
    confidence_score: 0.8
  };
  
  try {
    // 1. 提取关键信息用于分析
    const analysisContext = extractAnalysisContext(technicalAnalysis);
    
    // 2. 根据技术分析类型应用不同的分析策略
    switch (technicalAnalysis.type) {
      case 'dmg':
        result.business_summary = analyzeDmgBusinessLogic(technicalAnalysis, analysisContext);
        break;
      case 'msi':
      case 'exe':
      case 'msix':
        result.business_summary = analyzeWindowsBusinessLogic(technicalAnalysis, analysisContext);
        break;
      case 'archive':
      case 'zip':
      case 'tar':
        result.business_summary = analyzeArchiveBusinessLogic(technicalAnalysis, analysisContext);
        break;
      default:
        result.business_summary = analyzeGenericBusinessLogic(technicalAnalysis, analysisContext);
    }
    
    // 3. 如果启用 LLM，进行深度分析
    if (LLM_CONFIG.enabled && LLM_CONFIG.api_key) {
      const llmAnalysis = await callLlmForDeepAnalysis(technicalAnalysis, analysisContext);
      result.potential_use_cases = llmAnalysis.use_cases || result.potential_use_cases;
      result.architecture_insights = llmAnalysis.architecture_insights || result.architecture_insights;
      result.security_considerations = llmAnalysis.security_considerations || result.security_considerations;
      result.integration_points = llmAnalysis.integration_points || result.integration_points;
      result.recommendations = llmAnalysis.recommendations || result.recommendations;
      result.confidence_score = llmAnalysis.confidence_score || result.confidence_score;
      result.llm_model = LLM_CONFIG.model;
    } else {
      // 4. 使用规则引擎进行基础分析
      result.potential_use_cases = generateUseCases(technicalAnalysis, analysisContext);
      result.architecture_insights = generateArchitectureInsights(technicalAnalysis, analysisContext);
      result.security_considerations = generateSecurityConsiderations(technicalAnalysis, analysisContext);
      result.integration_points = generateIntegrationPoints(technicalAnalysis, analysisContext);
      result.recommendations = generateRecommendations(technicalAnalysis, analysisContext);
    }
    
    // 5. 计算置信度分数
    result.confidence_score = calculateConfidenceScore(result, technicalAnalysis);
    
    result.status = 'completed';
    result.success = true;
    
  } catch (error) {
    result.status = 'failed';
    result.success = false;
    result.error = error.message;
    result.business_summary = 'Business analysis failed: ' + error.message;
    console.error(`[business-analyzer] Business analysis failed:`, error);
  } finally {
    result.analysis_duration_ms = Date.now() - startTime;
  }
  
  return result;
}

/**
 * 提取分析上下文
 */
function extractAnalysisContext(technicalAnalysis) {
  const context = {
    file_type: technicalAnalysis.type,
    file_info: technicalAnalysis.file_info || {},
    extracted_data: {}
  };
  
  // 根据技术分析类型提取不同数据
  switch (technicalAnalysis.type) {
    case 'dmg':
      context.extracted_data = {
        mount_point: technicalAnalysis.mount_point,
        file_count: technicalAnalysis.total_files || 0,
        binary_files: technicalAnalysis.binary_files || 0,
        config_files: technicalAnalysis.config_files || 0
      };
      break;
      
    case 'msi':
    case 'exe':
    case 'msix':
      context.extracted_data = {
        properties: technicalAnalysis.properties || {},
        file_count: technicalAnalysis.files?.length || 0,
        component_count: technicalAnalysis.components?.length || 0,
        installer_type: technicalAnalysis.installer_type,
        signed: technicalAnalysis.digital_signature?.verified || false
      };
      break;
      
    case 'archive':
    case 'zip':
      context.extracted_data = {
        total_files: technicalAnalysis.total_files || 0,
        app_files: technicalAnalysis.app_files || [],
        extracted_texts: technicalAnalysis.extracted_texts || [],
        compression_ratio: technicalAnalysis.compression_ratio || 1
      };
      break;
  }
  
  // 提取文本内容用于 LLM 分析
  context.text_content = extractTextContent(technicalAnalysis);
  
  return context;
}

/**
 * 提取文本内容
 */
function extractTextContent(technicalAnalysis) {
  const texts = [];
  
  // 从技术分析中提取文本
  if (technicalAnalysis.extracted_texts) {
    technicalAnalysis.extracted_texts.forEach(text => {
      if (text.preview) {
        texts.push({
          source: text.file || 'unknown',
          content: text.preview.substring(0, 1000)
        });
      }
    });
  }
  
  // 从文件列表中提取文本文件名
  if (technicalAnalysis.files) {
    technicalAnalysis.files.forEach(file => {
      const name = file.name || file.path || '';
      if (name.match(/\.(txt|md|rtf|html|xml|json|yml|yaml|ini|cfg|conf|properties)$/i)) {
        texts.push({
          source: name,
          content: '[file detected, content not extracted]'
        });
      }
    });
  }
  
  return texts;
}

/**
 * 分析 DMG 业务逻辑
 */
function analyzeDmgBusinessLogic(technicalAnalysis, context) {
  const fileCount = context.extracted_data.file_count || 0;
  const binaryCount = context.extracted_data.binary_files || 0;
  const configCount = context.extracted_data.config_files || 0;
  
  let summary = 'macOS application package analysis. ';
  
  if (binaryCount > 0) {
    summary += `Contains ${binaryCount} executable file${binaryCount > 1 ? 's' : ''}. `;
  }
  
  if (configCount > 0) {
    summary += `Includes ${configCount} configuration file${configCount > 1 ? 's' : ''}. `;
  }
  
  if (fileCount > 100) {
    summary += 'Large application with extensive file structure. ';
  } else if (fileCount > 10) {
    summary += 'Moderate size application. ';
  } else {
    summary += 'Small application or utility. ';
  }
  
  // 检查是否可能是开发工具
  const hasDevFiles = context.text_content.some(text => 
    text.content.toLowerCase().includes('xcode') || 
    text.content.toLowerCase().includes('developer') ||
    text.content.toLowerCase().includes('sdk')
  );
  
  if (hasDevFiles) {
    summary += 'Appears to be a development tool or SDK.';
  }
  
  return summary;
}

/**
 * 分析 Windows 业务逻辑
 */
function analyzeWindowsBusinessLogic(technicalAnalysis, context) {
  const props = context.extracted_data.properties || {};
  const installerType = context.extracted_data.installer_type || 'unknown';
  const isSigned = context.extracted_data.signed || false;
  
  let summary = `${installerType} installer for Windows. `;
  
  if (props.ProductName && props.ProductName !== 'Unknown') {
    summary += `Product: ${props.ProductName}. `;
  }
  
  if (props.ProductVersion && props.ProductVersion !== 'Unknown') {
    summary += `Version: ${props.ProductVersion}. `;
  }
  
  if (props.Manufacturer && props.Manufacturer !== 'Unknown') {
    summary += `Manufacturer: ${props.Manufacturer}. `;
  }
  
  if (isSigned) {
    summary += 'Digitally signed. ';
  } else {
    summary += 'Not digitally signed. ';
  }
  
  const fileCount = context.extracted_data.file_count || 0;
  if (fileCount > 0) {
    summary += `Installs approximately ${fileCount} file${fileCount > 1 ? 's' : ''}. `;
  }
  
  // 检查是否可能是系统工具
  const hasSystemFiles = technicalAnalysis.components?.some(comp => 
    comp.type === 'driver' || comp.name?.includes('.sys')
  );
  
  if (hasSystemFiles) {
    summary += 'Contains system-level components (drivers).';
  }
  
  return summary;
}

/**
 * 分析压缩包业务逻辑
 */
function analyzeArchiveBusinessLogic(technicalAnalysis, context) {
  const totalFiles = context.extracted_data.total_files || 0;
  const appFiles = context.extracted_data.app_files || [];
  const compressionRatio = context.extracted_data.compression_ratio || 1;
  
  let summary = 'Software archive package. ';
  
  if (appFiles.length > 0) {
    summary += `Contains ${appFiles.length} application file${appFiles.length > 1 ? 's' : ''}. `;
  }
  
  if (totalFiles > 0) {
    summary += `Total of ${totalFiles} file${totalFiles > 1 ? 's' : ''}. `;
  }
  
  if (compressionRatio < 0.5) {
    summary += 'Highly compressed archive. ';
  } else if (compressionRatio < 0.8) {
    summary += 'Moderately compressed. ';
  }
  
  // 检查是否可能是源代码
  const hasSourceFiles = context.text_content.some(text => 
    text.content.toLowerCase().includes('copyright') ||
    text.content.toLowerCase().includes('license') ||
    text.content.toLowerCase().includes('source code')
  );
  
  if (hasSourceFiles) {
    summary += 'Appears to contain source code or documentation.';
  }
  
  return summary;
}

/**
 * 分析通用业务逻辑
 */
function analyzeGenericBusinessLogic(technicalAnalysis, context) {
  const fileType = context.file_type;
  const fileSize = context.file_info?.size || 0;
  
  let summary = `${fileType.toUpperCase()} file analysis. `;
  
  if (fileSize > 0) {
    const sizeMB = (fileSize / (1024 * 1024)).toFixed(1);
    summary += `Size: ${sizeMB} MB. `;
  }
  
  summary += 'Limited business analysis available for this file type.';
  
  return summary;
}

/**
 * 生成用例
 */
function generateUseCases(technicalAnalysis, context) {
  const useCases = [];
  const fileType = context.file_type;
  
  // 基于文件类型的通用用例
  switch (fileType) {
    case 'dmg':
      useCases.push('macOS software installation');
      useCases.push('Application deployment on Apple systems');
      useCases.push('Software distribution through disk images');
      break;
      
    case 'msi':
    case 'exe':
      useCases.push('Windows software installation');
      useCases.push('Enterprise software deployment');
      useCases.push('System administration tool distribution');
      break;
      
    case 'msix':
      useCases.push('Modern Windows app deployment');
      useCases.push('App Store distribution');
      useCases.push('Sandboxed application installation');
      break;
      
    case 'archive':
    case 'zip':
      useCases.push('Software distribution bundle');
      useCases.push('Portable application deployment');
      useCases.push('Multi-file software package');
      break;
  }
  
  // 基于内容的特定用例
  const textContent = context.text_content.map(t => t.content.toLowerCase()).join(' ');
  
  if (textContent.includes('database') || textContent.includes('sql')) {
    useCases.push('Database management tool');
  }
  
  if (textContent.includes('network') || textContent.includes('http') || textContent.includes('tcp')) {
    useCases.push('Network utility or server application');
  }
  
  if (textContent.includes('graphic') || textContent.includes('image') || textContent.includes('video')) {
    useCases.push('Multimedia or graphics application');
  }
  
  if (textContent.includes('development') || textContent.includes('programming') || textContent.includes('code')) {
    useCases.push('Development tool or IDE');
  }
  
  return useCases.slice(0, 5); // 限制数量
}

/**
 * 生成架构洞察
 */
function generateArchitectureInsights(technicalAnalysis, context) {
  const insights = [];
  
  // 基于文件结构
  if (context.extracted_data.file_count > 100) {
    insights.push('Complex application with many components');
  }
  
  if (context.extracted_data.binary_files > 10) {
    insights.push('Multiple executable modules suggest modular architecture');
  }
  
  if (context.extracted_data.config_files > 5) {
    insights.push('Configuration-driven design with external settings');
  }
  
  // 基于安装程序类型
  const installerType = context.extracted_data.installer_type;
  if (installerType === 'msix') {
    insights.push('Modern Windows app with containerized deployment');
    insights.push('UWP or WinUI architecture pattern');
  }
  
  if (installerType === 'msi') {
    insights.push('Traditional Windows Installer with transactional updates');
  }
  
  return insights.slice(0, 5);
}

/**
 * 生成安全考虑
 */
function generateSecurityConsiderations(technicalAnalysis, context) {
  const considerations = [];
  const isSigned = context.extracted_data.signed || false;
  
  if (!isSigned) {
    considerations.push('Application is not digitally signed - verify source authenticity');
  }
  
  // 检查是否需要管理员权限
  const textContent = context.text_content.map(t => t.content.toLowerCase()).join(' ');
  if (textContent.includes('administrator') || textContent.includes('elevated') || textContent.includes('privilege')) {
    considerations.push('May require elevated privileges to install/run');
  }
  
  // 检查网络功能
  if (textContent.includes('network') || textContent.includes('internet') || textContent.includes('http')) {
    considerations.push('Network connectivity required - review firewall rules');
  }
  
  // 检查文件系统访问
  if (context.extracted_data.file_count > 50) {
    considerations.push('Extensive file system access - review installation directory');
  }
  
  return considerations.slice(0, 5);
}

/**
 * 生成集成点
 */
function generateIntegrationPoints(technicalAnalysis, context) {
  const integrationPoints = [];
  const textContent = context.text_content.map(t => t.content.toLowerCase()).join(' ');
  
  // 检查 API 或服务集成
  if (textContent.includes('api') || textContent.includes('rest') || textContent.includes('webservice')) {
    integrationPoints.push('External API integration points');
  }
  
  if (textContent.includes('database') || textContent.includes('sql') || textContent.includes('odbc')) {
    integrationPoints.push('Database connectivity');
  }
  
  if (textContent.includes('web') || textContent.includes('browser') || textContent.includes('html')) {
    integrationPoints.push('Web interface or browser integration');
  }
  
  // 检查命令行接口
  if (textContent.includes('cli') || textContent.includes('command') || textContent.includes('terminal')) {
    integrationPoints.push('Command-line interface for automation');
  }
  
  return integrationPoints.slice(0, 5);
}

/**
 * 生成推荐
 */
function generateRecommendations(technicalAnalysis, context) {
  const recommendations = [];
  const isSigned = context.extracted_data.signed || false;
  
  if (!isSigned) {
    recommendations.push('Consider obtaining a code signing certificate for distribution');
  }
  
  // 基于文件大小
  const fileSize = context.file_info?.size || 0;
  if (fileSize > 100 * 1024 * 1024) { // > 100MB
    recommendations.push('Large installation size - consider optimizing or splitting packages');
  }
  
  // 基于复杂性
  if (context.extracted_data.file_count > 200) {
    recommendations.push('Complex installation - document deployment procedures');
  }
  
  // 通用推荐
  recommendations.push('Test installation in isolated environment before deployment');
  recommendations.push('Review and document system requirements');
  
  return recommendations.slice(0, 5);
}

/**
 * 调用 LLM 进行深度分析
 */
async function callLlmForDeepAnalysis(technicalAnalysis, context) {
  if (!LLM_CONFIG.enabled || !LLM_CONFIG.api_key) {
    return {
      use_cases: [],
      architecture_insights: [],
      security_considerations: [],
      integration_points: [],
      recommendations: [],
      confidence_score: 0.7
    };
  }
  
  try {
    // 构建 LLM 提示
    const prompt = buildLlmPrompt(technicalAnalysis, context);
    
    // 根据配置的提供商调用 LLM
    let llmResponse;
    switch (LLM_CONFIG.provider) {
      case 'openai':
        llmResponse = await callOpenAI(prompt);
        break;
      case 'anthropic':
        llmResponse = await callAnthropic(prompt);
        break;
      case 'local':
        llmResponse = await callLocalLlm(prompt);
        break;
      default:
        throw new Error(`Unsupported LLM provider: ${LLM_CONFIG.provider}`);
    }
    
    // 解析 LLM 响应
    return parseLlmResponse(llmResponse);
    
  } catch (error) {
    console.warn(`[business-analyzer] LLM analysis failed: ${error.message}`);
    // 回退到规则引擎
    return {
      use_cases: generateUseCases(technicalAnalysis, context),
      architecture_insights: generateArchitectureInsights(technicalAnalysis, context),
      security_considerations: generateSecurityConsiderations(technicalAnalysis, context),
      integration_points: generateIntegrationPoints(technicalAnalysis, context),
      recommendations: generateRecommendations(technicalAnalysis, context),
      confidence_score: 0.6
    };
  }
}

/**
 * 构建 LLM 提示
 */
function buildLlmPrompt(technicalAnalysis, context) {
  const fileType = context.file_type;
  const fileInfo = context.file_info;
  const extractedData = JSON.stringify(context.extracted_data, null, 2);
  const textSamples = context.text_content.map(t => 
    `File: ${t.source}\nContent: ${t.content.substring(0, 500)}`
  ).join('\n\n');
  
  return `分析以下软件安装包的商业和技术特征：

文件类型: ${fileType}
文件信息: ${JSON.stringify(fileInfo, null, 2)}

技术分析摘要:
${extractedData}

提取的文本内容:
${textSamples}

请从以下角度分析：
1. 潜在用例（5个以内）
2. 架构洞察（5个以内）
3. 安全考虑（5个以内）
4. 集成点（5个以内）
5. 部署建议（5个以内）

请以 JSON 格式回复：
{
  "use_cases": ["用例1", "用例2", ...],
  "architecture_insights": ["洞察1", "洞察2", ...],
  "security_considerations": ["考虑1", "考虑2", ...],
  "integration_points": ["集成点1", "集成点2", ...],
  "recommendations": ["建议1", "建议2", ...],
  "confidence_score": 0.8
}`;
}

/**
 * 调用 OpenAI API
 */
async function callOpenAI(prompt) {
  const { OpenAI } = require('openai');
  
  const openai = new OpenAI({
    apiKey: LLM_CONFIG.api_key
  });
  
  const response = await openai.chat.completions.create({
    model: LLM_CONFIG.model,
    messages: [
      {
        role: 'system',
        content: '你是一个软件架构和业务分析专家。请分析软件安装包并提供专业的商业和技术见解。'
      },
      {
        role: 'user',
        content: prompt
      }
    ],
    temperature: LLM_CONFIG.temperature,
    max_tokens: LLM_CONFIG.max_tokens,
    response_format: { type: 'json_object' }
  });
  
  return response.choices[0]?.message?.content || '{}';
}

/**
 * 调用 Anthropic API
 */
async function callAnthropic(prompt) {
  // 需要安装 @anthropic-ai/sdk
  const Anthropic = require('@anthropic-ai/sdk');
  
  const anthropic = new Anthropic({
    apiKey: LLM_CONFIG.api_key
  });
  
  const response = await anthropic.messages.create({
    model: LLM_CONFIG.model,
    max_tokens: LLM_CONFIG.max_tokens,
    temperature: LLM_CONFIG.temperature,
    messages: [
      {
        role: 'user',
        content: prompt
      }
    ]
  });
  
  return response.content[0]?.text || '{}';
}

/**
 * 调用本地 LLM
 */
async function callLocalLlm(prompt) {
  // 本地 LLM 集成 - 需要根据实际部署调整
  // 例如使用 Ollama、LM Studio 等
  
  const { exec } = require('child_process');
  const { promisify } = require('util');
  const execAsync = promisify(exec);
  
  try {
    // 示例：使用 curl 调用本地 LLM API
    const curlCmd = `curl -s -X POST http://localhost:11434/api/generate \
      -H "Content-Type: application/json" \
      -d '{
        "model": "${LLM_CONFIG.model}",
        "prompt": "${prompt.replace(/"/g, '\\"').replace(/\n/g, '\\n')}",
        "stream": false,
        "options": {
          "temperature": ${LLM_CONFIG.temperature}
        }
      }'`;
    
    const { stdout } = await execAsync(curlCmd);
    const response = JSON.parse(stdout);
    
    return response.response || '{}';
  } catch (error) {
    throw new Error(`Local LLM call failed: ${error.message}`);
  }
}

/**
 * 解析 LLM 响应
 */
function parseLlmResponse(llmResponse) {
  try {
    // 尝试直接解析 JSON
    const parsed = JSON.parse(llmResponse);
    return {
      use_cases: parsed.use_cases || [],
      architecture_insights: parsed.architecture_insights || [],
      security_considerations: parsed.security_considerations || [],
      integration_points: parsed.integration_points || [],
      recommendations: parsed.recommendations || [],
      confidence_score: parsed.confidence_score || 0.8
    };
  } catch (parseError) {
    // 如果 JSON 解析失败，尝试提取信息
    console.warn('[business-analyzer] Failed to parse LLM response as JSON, attempting text extraction');
    
    const responseText = llmResponse.toLowerCase();
    const result = {
      use_cases: [],
      architecture_insights: [],
      security_considerations: [],
      integration_points: [],
      recommendations: [],
      confidence_score: 0.7
    };
    
    // 简单文本提取逻辑
    const sections = responseText.split(/\d+\./);
    
    if (sections.length > 1) {
      // 尝试从第一个部分提取用例
      const useCasesSection = sections[1] || '';
      const useCases = useCasesSection.split('\n').filter(line => 
        line.trim() && !line.includes(':') && line.length > 10
      ).slice(0, 5);
      result.use_cases = useCases.map(uc => uc.trim());
    }
    
    return result;
  }
}

/**
 * 计算置信度分数
 */
function calculateConfidenceScore(businessAnalysis, technicalAnalysis) {
  let score = 0.7; // 基础分数
  
  // 基于分析完整性加分
  if (businessAnalysis.potential_use_cases.length > 0) score += 0.05;
  if (businessAnalysis.architecture_insights.length > 0) score += 0.05;
  if (businessAnalysis.security_considerations.length > 0) score += 0.05;
  if (businessAnalysis.integration_points.length > 0) score += 0.05;
  
  // 基于 LLM 使用加分
  if (businessAnalysis.llm_used) score += 0.1;
  
  // 基于技术分析深度调整
  const techDepth = assessTechnicalAnalysisDepth(technicalAnalysis);
  score += techDepth * 0.05;
  
  // 限制在 0.5-1.0 范围内
  return Math.min(Math.max(score, 0.5), 1.0);
}

/**
 * 评估技术分析深度
 */
function assessTechnicalAnalysisDepth(technicalAnalysis) {
  let depth = 0;
  
  if (technicalAnalysis.files && technicalAnalysis.files.length > 0) depth++;
  if (technicalAnalysis.properties && Object.keys(technicalAnalysis.properties).length > 0) depth++;
  if (technicalAnalysis.extracted_texts && technicalAnalysis.extracted_texts.length > 0) depth++;
  if (technicalAnalysis.components && technicalAnalysis.components.length > 0) depth++;
  
  return depth;
}

/**
 * 批量分析业务逻辑
 */
async function analyzeBusinessLogicBatch(technicalAnalyses) {
  const results = [];
  
  for (const analysis of technicalAnalyses) {
    const result = await analyzeBusinessLogic(analysis);
    results.push(result);
  }
  
  return results;
}

module.exports = {
  analyzeBusinessLogic,
  analyzeBusinessLogicBatch,
  LLM_CONFIG
};
